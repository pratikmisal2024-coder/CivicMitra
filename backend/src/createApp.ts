import express, { type Express } from 'express';
import { createLogger, type Logger } from './common/logger.js';
import type { AppConfig } from './config/env.js';
import { createDatabaseManager, type DatabaseManager } from './database/index.js';
import {
  createCorsMiddleware,
  createErrorHandler,
  createRequestLogger,
  notFoundHandler,
  requestIdMiddleware,
} from './middleware/index.js';
import { registerRoutes, type RouteModule } from './routes/index.js';

export interface CreateAppOptions {
  config: AppConfig;
  logger?: Logger;
  database?: DatabaseManager;
  modules?: readonly RouteModule[];
}

export interface ApplicationContext {
  app: Express;
  config: AppConfig;
  logger: Logger;
  database: DatabaseManager;
}

export function createApp(options: CreateAppOptions): ApplicationContext {
  const { config } = options;
  const logger =
    options.logger ??
    createLogger({
      level: config.logLevel,
      service: config.appName,
      pretty: config.nodeEnv === 'development',
    });

  const database =
    options.database ??
    createDatabaseManager({
      config: config.database,
      logger,
    });

  const app = express();
  app.disable('x-powered-by');
  if (config.nodeEnv === 'production') {
    app.set('trust proxy', 1);
  }

  // Shared infrastructure middleware
  app.use(requestIdMiddleware);
  app.use(createRequestLogger(logger));
  app.use(createCorsMiddleware(config.corsAllowedOrigins));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Foundation and future module routes
  registerRoutes(app, { config, database, modules: options.modules });

  // Centralized error handling
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return { app, config, logger, database };
}
