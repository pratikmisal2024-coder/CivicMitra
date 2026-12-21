import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConfigValidationError, parseConfig } from '../../src/config/env.js';

describe('Runtime configuration', () => {
  it('loads sensible defaults when environment is empty', () => {
    const config = parseConfig({});
    assert.equal(config.nodeEnv, 'development');
    assert.equal(config.port, 4000);
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.apiPrefix, '/api/v1');
    assert.equal(config.logLevel, 'info');
    assert.equal(config.database.url, null);
    assert.equal(config.database.poolMax, 10);
    assert.equal(config.database.ssl, false);
  });

  it('normalizes API_PREFIX and defaults test log level to silent', () => {
    const config = parseConfig({
      NODE_ENV: 'test',
      API_PREFIX: '/api/v2///',
      TEST_DATABASE_URL: 'postgresql://user:pass@localhost:5432/civicmitra_test',
      CORS_ALLOWED_ORIGINS: 'http://localhost:3000, https://example.org ',
      DB_SSL: 'true',
      DB_POOL_MAX: '5',
    });

    assert.equal(config.logLevel, 'silent');
    assert.equal(config.apiPrefix, '/api/v2');
    assert.equal(
      config.database.url,
      'postgresql://user:pass@localhost:5432/civicmitra_test'
    );
    assert.deepEqual(config.corsAllowedOrigins, [
      'http://localhost:3000',
      'https://example.org',
    ]);
    assert.equal(config.database.ssl, true);
    assert.equal(config.database.poolMax, 5);
  });

  it('rejects invalid environment values with detailed issues', () => {
    assert.throws(
      () =>
        parseConfig({
          NODE_ENV: 'staging',
          PORT: '99999',
          LOG_LEVEL: 'verbose',
          API_PREFIX: 'api/v1',
          DATABASE_URL: 'mysql://localhost:3306/db',
          DB_SSL: 'maybe',
        }),
      (error: unknown) => {
        assert.ok(error instanceof ConfigValidationError);
        assert.ok(error.issues.length >= 5);
        return true;
      }
    );
  });
});
