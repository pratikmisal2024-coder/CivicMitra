import { DatabaseError } from '../common/errors.js';
import type { Logger } from '../common/logger.js';
import type { AppConfig } from '../config/env.js';
import type {
  DatabaseClient,
  DatabaseManager,
  DatabaseStatus,
  PgModuleLike,
  PgPoolLike,
} from './types.js';

export type PgModuleLoader = () => Promise<PgModuleLike>;

const defaultPgLoader: PgModuleLoader = async () => {
  const moduleName = 'pg';
  const loaded = (await import(moduleName)) as { default?: PgModuleLike } & Partial<PgModuleLike>;
  const Pool = loaded.Pool ?? loaded.default?.Pool;
  if (!Pool) {
    throw new Error('The installed "pg" package does not export a Pool constructor.');
  }
  return { Pool };
};

export interface CreateDatabaseManagerOptions {
  config: AppConfig['database'];
  logger: Logger;
  loadPgModule?: PgModuleLoader;
}

export function createDatabaseManager(options: CreateDatabaseManagerOptions): DatabaseManager {
  const { config, logger, loadPgModule = defaultPgLoader } = options;

  let pool: PgPoolLike | null = null;
  let currentStatus: DatabaseStatus = {
    engine: 'postgresql',
    status: config.url ? 'disconnected' : 'not_configured',
    message: config.url
      ? 'Database connection has not been initialized yet.'
      : 'DATABASE_URL is not configured.',
  };

  const setStatus = (next: DatabaseStatus): DatabaseStatus => {
    currentStatus = next;
    return currentStatus;
  };

  const getPool = (): PgPoolLike => {
    if (!pool) {
      throw new DatabaseError(
        config.url
          ? 'Database pool is not connected.'
          : 'Database is not configured. Set DATABASE_URL to enable database access.'
      );
    }
    return pool;
  };

  const ping = async (): Promise<DatabaseStatus> => {
    if (!config.url) {
      return setStatus({
        engine: 'postgresql',
        status: 'not_configured',
        message: 'DATABASE_URL is not configured.',
      });
    }

    if (!pool) {
      return setStatus({
        engine: 'postgresql',
        status: 'disconnected',
        message: 'Database pool is not initialized.',
      });
    }

    const startedAt = performance.now();
    try {
      await pool.query('SELECT 1 AS ok');
      return setStatus({
        engine: 'postgresql',
        status: 'connected',
        latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown database ping error';
      logger.error('Database ping failed', { error });
      return setStatus({
        engine: 'postgresql',
        status: 'error',
        latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
        message,
      });
    }
  };

  const initialize = async (): Promise<DatabaseStatus> => {
    if (!config.url) {
      logger.info('Database connection skipped because DATABASE_URL is not configured');
      return setStatus({
        engine: 'postgresql',
        status: 'not_configured',
        message: 'DATABASE_URL is not configured.',
      });
    }

    if (pool) {
      return ping();
    }

    try {
      const pg = await loadPgModule();
      pool = new pg.Pool({
        connectionString: config.url,
        max: config.poolMax,
        connectionTimeoutMillis: config.connectionTimeoutMs,
        ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
      });

      const status = await ping();
      if (status.status === 'connected') {
        logger.info('Database connection established', {
          engine: status.engine,
          latencyMs: status.latencyMs,
        });
      } else {
        await pool.end().catch(() => undefined);
        pool = null;
        logger.warn('Database connection could not be verified during startup', {
          engine: status.engine,
          reason: status.message,
        });
      }
      return status;
    } catch (error) {
      pool = null;
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to load PostgreSQL driver ("pg"). Install it with: npm install pg';
      logger.error('Database initialization failed', { error });
      return setStatus({
        engine: 'postgresql',
        status: 'error',
        message,
      });
    }
  };

  const withClient = async <T>(fn: (client: DatabaseClient) => Promise<T>): Promise<T> => {
    const client = await getPool().connect();
    try {
      return await fn(client);
    } finally {
      client.release();
    }
  };

  const close = async (): Promise<void> => {
    if (!pool) {
      return;
    }
    const activePool = pool;
    pool = null;
    try {
      await activePool.end();
      setStatus({
        engine: 'postgresql',
        status: 'disconnected',
        message: 'Database pool closed.',
      });
      logger.info('Database connection pool closed');
    } catch (error) {
      logger.error('Failed to close database connection pool', { error });
    }
  };

  return {
    initialize,
    ping,
    getStatus: () => ({ ...currentStatus }),
    getPool,
    withClient,
    close,
  };
}
