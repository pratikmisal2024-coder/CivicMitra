import http from 'node:http';
import { createApp } from './app.js';
import { createLogger } from './common/logger.js';
import { ConfigValidationError, getConfig } from './config/env.js';
import { createDatabaseManager } from './database/index.js';
import {
  createAuthRouteModules,
  createAuthService,
  createPostgresAuthRepository,
} from './modules/auth/index.js';

async function startServer(): Promise<void> {
  const config = getConfig();
  const logger = createLogger({
    level: config.logLevel,
    service: config.appName,
    pretty: config.nodeEnv === 'development',
  });

  const database = createDatabaseManager({
    config: config.database,
    logger,
  });

  const authRepository = createPostgresAuthRepository(database);
  const authService = createAuthService({
    repository: authRepository,
    authConfig: config.auth,
    logger,
  });
  const authModules = createAuthRouteModules({
    authService,
    authConfig: config.auth,
  });

  const { app } = createApp({
    config,
    logger,
    database,
    modules: authModules,
  });

  // Attempt database initialization (reports status without faking connectivity)
  const dbStatus = await database.initialize();
  if (dbStatus.status === 'not_configured') {
    logger.warn('Starting server without a configured database connection', {
      engine: dbStatus.engine,
      hint: 'Set DATABASE_URL in backend/.env to enable database connectivity.',
    });
  } else if (dbStatus.status !== 'connected') {
    logger.warn('Starting server with unverified database connection', {
      status: dbStatus.status,
      reason: dbStatus.message,
    });
  }

  const server = http.createServer(app);
  let shuttingDown = false;

  const shutdown = async (signal: string, exitCode = 0): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info('Graceful shutdown initiated', { signal });

    const forceExitTimer = setTimeout(() => {
      logger.error('Shutdown timed out; forcing process exit', {
        timeoutMs: config.shutdownTimeoutMs,
      });
      process.exit(1);
    }, config.shutdownTimeoutMs);
    forceExitTimer.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
      logger.info('HTTP server closed');
    } catch (error) {
      logger.error('Error while closing HTTP server', { error });
      exitCode = 1;
    }

    await database.close();
    clearTimeout(forceExitTimer);
    logger.info('Shutdown complete', { exitCode });
    process.exitCode = exitCode;
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.once('unhandledRejection', (reason) => {
    logger.error('Unhandled promise rejection', { error: reason });
    void shutdown('unhandledRejection', 1);
  });
  process.once('uncaughtException', (error) => {
    logger.error('Uncaught exception', { error });
    void shutdown('uncaughtException', 1);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const resolvedPort =
    address && typeof address === 'object' ? address.port : config.port;

  logger.info('Backend server started', {
    environment: config.nodeEnv,
    url: `http://${config.host}:${resolvedPort}`,
    healthEndpoint: `http://${config.host}:${resolvedPort}${config.apiPrefix}/health`,
    readinessEndpoint: `http://${config.host}:${resolvedPort}${config.apiPrefix}/health/ready`,
    databaseStatus: dbStatus.status,
  });
}

void startServer().catch((error: unknown) => {
  if (error instanceof ConfigValidationError) {
    console.error(error.message);
  } else {
    console.error('Failed to start backend server:', error);
  }
  process.exit(1);
});
