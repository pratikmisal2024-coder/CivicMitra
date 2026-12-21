import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { DatabaseError } from '../../src/common/errors.js';
import { createLogger } from '../../src/common/logger.js';
import { createDatabaseManager } from '../../src/database/connection.js';
import { runMigrations } from '../../src/database/migrations.js';
import type { DatabaseClient, PgModuleLike, QueryResult } from '../../src/database/types.js';

const silentLogger = createLogger({ level: 'silent', service: 'test' });

describe('Database foundation', () => {
  it('reports not_configured when DATABASE_URL is absent and guards getPool()', async () => {
    const db = createDatabaseManager({
      config: { url: null, poolMax: 5, connectionTimeoutMs: 1000, ssl: false },
      logger: silentLogger,
    });

    const status = await db.initialize();
    assert.equal(status.status, 'not_configured');
    assert.equal(db.getStatus().status, 'not_configured');
    assert.throws(() => db.getPool(), DatabaseError);
  });

  it('initializes, pings, and closes using the PostgreSQL pool contract', async () => {
    let closed = false;
    const queries: string[] = [];

    const mockPg: PgModuleLike = {
      Pool: class {
        async query<TRow = Record<string, unknown>>(text: string): Promise<QueryResult<TRow>> {
          queries.push(text);
          return { rows: [{ ok: 1 } as TRow], rowCount: 1 };
        }
        async connect(): Promise<DatabaseClient> {
          return {
            query: (text) => this.query(text),
            release: () => undefined,
          };
        }
        async end(): Promise<void> {
          closed = true;
        }
      },
    };

    const db = createDatabaseManager({
      config: {
        url: 'postgresql://postgres:postgres@localhost:5432/civicmitra_test',
        poolMax: 4,
        connectionTimeoutMs: 1000,
        ssl: false,
      },
      logger: silentLogger,
      loadPgModule: async () => mockPg,
    });

    const initStatus = await db.initialize();
    assert.equal(initStatus.status, 'connected');
    assert.equal(typeof initStatus.latencyMs, 'number');
    assert.deepEqual(queries, ['SELECT 1 AS ok']);

    await db.close();
    assert.equal(closed, true);
    assert.equal(db.getStatus().status, 'disconnected');
  });

  it('reports error status when database driver fails to load', async () => {
    const db = createDatabaseManager({
      config: {
        url: 'postgresql://postgres:postgres@localhost:5432/civicmitra_test',
        poolMax: 4,
        connectionTimeoutMs: 1000,
        ssl: false,
      },
      logger: silentLogger,
      loadPgModule: async () => {
        throw new Error('Cannot find package pg');
      },
    });

    const status = await db.initialize();
    assert.equal(status.status, 'error');
    assert.match(status.message ?? '', /pg/);
  });

  it('applies pending SQL migrations and skips already applied ones', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'civicmitra-mig-'));
    try {
      await fs.writeFile(path.join(tempDir, '001_first.sql'), 'SELECT 1;', 'utf8');
      await fs.writeFile(path.join(tempDir, '002_second.sql'), 'SELECT 2;', 'utf8');

      const appliedRows = new Set<string>(['001_first.sql']);
      const executedSql: string[] = [];

      const mockClient: DatabaseClient = {
        async query<TRow = Record<string, unknown>>(
          text: string,
          params?: unknown[]
        ): Promise<QueryResult<TRow>> {
          executedSql.push(text.trim());
          if (text.includes('SELECT filename FROM schema_migrations')) {
            return {
              rows: Array.from(appliedRows).map((filename) => ({ filename }) as TRow),
              rowCount: appliedRows.size,
            };
          }
          if (text.includes('INSERT INTO schema_migrations') && typeof params?.[0] === 'string') {
            appliedRows.add(params[0]);
          }
          return { rows: [], rowCount: 0 };
        },
        release: () => undefined,
      };

      const db = createDatabaseManager({
        config: {
          url: 'postgresql://postgres:postgres@localhost:5432/civicmitra_test',
          poolMax: 2,
          connectionTimeoutMs: 1000,
          ssl: false,
        },
        logger: silentLogger,
        loadPgModule: async () => ({
          Pool: class {
            async query<TRow = Record<string, unknown>>(): Promise<QueryResult<TRow>> {
              return { rows: [{ ok: 1 } as TRow], rowCount: 1 };
            }
            async connect(): Promise<DatabaseClient> {
              return mockClient;
            }
            async end(): Promise<void> {
              return undefined;
            }
          },
        }),
      });

      await db.initialize();
      const result = await runMigrations({
        database: db,
        migrationsDir: tempDir,
        logger: silentLogger,
      });

      assert.deepEqual(result.skipped, ['001_first.sql']);
      assert.deepEqual(result.applied, ['002_second.sql']);
      assert.ok(executedSql.includes('BEGIN'));
      assert.ok(executedSql.includes('SELECT 2;'));
      assert.ok(executedSql.includes('COMMIT'));
      await db.close();
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
