import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { Router } from 'express';
import { createApp } from '../../src/app.js';
import { BadRequestError } from '../../src/common/errors.js';
import { createLogger } from '../../src/common/logger.js';
import { parseConfig } from '../../src/config/env.js';
import type { DatabaseManager } from '../../src/database/types.js';

function startTestServer(app: http.RequestListener): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      resolve({ server, baseUrl: `http://127.0.0.1:${address.port}` });
    });
  });
}

describe('Backend application foundation', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const testModule = Router();
    testModule.get('/bad-request', (_req, _res, next) => {
      next(new BadRequestError('Invalid test parameter', [{ field: 'id', message: 'Required' }]));
    });
    testModule.get('/boom', () => {
      throw new Error('Sensitive stack detail should not leak');
    });
    testModule.post('/echo', (req, res) => {
      res.status(200).json({ received: req.body });
    });

    const config = parseConfig({
      NODE_ENV: 'test',
      API_PREFIX: '/api/v1',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000',
    });

    const { app } = createApp({
      config,
      modules: [{ basePath: '/_test', router: testModule }],
    });

    const started = await startTestServer(app);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('serves GET /api/v1/health with standard success envelope and request id', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`, {
      headers: {
        Origin: 'http://localhost:3000',
        'X-Request-Id': 'req-foundation-1',
      },
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-request-id'), 'req-foundation-1');
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:3000');

    const body = (await res.json()) as {
      success: boolean;
      data: { status: string; database: { status: string } };
      meta: { requestId: string; timestamp: string };
    };

    assert.equal(body.success, true);
    assert.equal(body.data.status, 'ok');
    assert.equal(body.data.database.status, 'not_configured');
    assert.equal(body.meta.requestId, 'req-foundation-1');
    assert.ok(typeof body.meta.timestamp === 'string');
  });

  it('returns 503 on GET /api/v1/health/ready when database is not configured', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health/ready`);
    assert.equal(res.status, 503);
    const body = (await res.json()) as {
      success: boolean;
      data: { status: string; database: { status: string } };
    };
    assert.equal(body.success, true);
    assert.equal(body.data.status, 'not_ready');
    assert.equal(body.data.database.status, 'not_configured');
  });

  it('returns 200 on GET /api/v1/health/ready when database ping succeeds', async () => {
    const connectedDb: DatabaseManager = {
      initialize: async () => ({ engine: 'postgresql', status: 'connected', latencyMs: 1 }),
      ping: async () => ({ engine: 'postgresql', status: 'connected', latencyMs: 1 }),
      getStatus: () => ({ engine: 'postgresql', status: 'connected', latencyMs: 1 }),
      getPool: () => {
        throw new Error('Not used in test');
      },
      withClient: async () => {
        throw new Error('Not used in test');
      },
      close: async () => undefined,
    };

    const { app } = createApp({
      config: parseConfig({ NODE_ENV: 'test', API_PREFIX: '/api/v1' }),
      database: connectedDb,
    });
    const started = await startTestServer(app);
    try {
      const res = await fetch(`${started.baseUrl}/api/v1/health/ready`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { data: { status: string } };
      assert.equal(body.data.status, 'ready');
    } finally {
      await new Promise<void>((resolve) => started.server.close(() => resolve()));
    }
  });

  it('returns consistent 404 error envelope for unknown routes', async () => {
    const res = await fetch(`${baseUrl}/api/v1/does-not-exist`, {
      headers: { Origin: 'https://evil.example' },
    });

    assert.equal(res.status, 404);
    assert.equal(res.headers.get('access-control-allow-origin'), null);

    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string };
      meta: { requestId?: string };
    };
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'NOT_FOUND');
    assert.match(body.error.message, /does-not-exist/);
    assert.ok(body.meta.requestId);
  });

  it('handles AppError and unexpected errors centrally without leaking internals', async () => {
    const badRes = await fetch(`${baseUrl}/api/v1/_test/bad-request`);
    assert.equal(badRes.status, 400);
    const badBody = (await badRes.json()) as {
      success: boolean;
      error: { code: string; details?: Array<{ field?: string; message: string }> };
    };
    assert.equal(badBody.success, false);
    assert.equal(badBody.error.code, 'BAD_REQUEST');
    assert.equal(badBody.error.details?.[0]?.field, 'id');

    const boomRes = await fetch(`${baseUrl}/api/v1/_test/boom`);
    assert.equal(boomRes.status, 500);
    const boomBody = (await boomRes.json()) as {
      success: boolean;
      error: { code: string; message: string };
    };
    assert.equal(boomBody.success, false);
    assert.equal(boomBody.error.code, 'INTERNAL_SERVER_ERROR');
    assert.doesNotMatch(boomBody.error.message, /Sensitive stack detail/);
  });

  it('returns 400 INVALID_JSON for malformed JSON payloads', async () => {
    const res = await fetch(`${baseUrl}/api/v1/_test/echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"broken":',
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'INVALID_JSON');
  });

  it('filters log entries according to configured level', () => {
    const lines: string[] = [];
    const logger = createLogger({
      level: 'warn',
      service: 'civicmitra-test',
      writer: (_level, line) => lines.push(line),
    });

    logger.debug('debug message');
    logger.info('info message');
    logger.warn('warn message', { step: 1 });
    logger.error('error message');

    assert.equal(lines.length, 2);
    const parsedWarn = JSON.parse(lines[0]) as { level: string; message: string; context: { step: number } };
    assert.equal(parsedWarn.level, 'warn');
    assert.equal(parsedWarn.message, 'warn message');
    assert.equal(parsedWarn.context.step, 1);
  });
});
