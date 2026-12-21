import { Router } from 'express';
import { sendSuccess } from '../common/response.js';
import type { AppConfig } from '../config/env.js';
import type { DatabaseManager } from '../database/types.js';

export interface HealthRouterDeps {
  config: AppConfig;
  database: DatabaseManager;
}

export function createHealthRouter(deps: HealthRouterDeps): Router {
  const router = Router();
  const { config, database } = deps;

  // Liveness endpoint: confirms the HTTP process is running.
  router.get('/health', (req, res) => {
    const dbStatus = database.getStatus();
    sendSuccess(
      res,
      {
        status: 'ok',
        service: config.appName,
        environment: config.nodeEnv,
        uptimeSeconds: Math.round(process.uptime() * 100) / 100,
        database: dbStatus,
      },
      200,
      req.requestId
    );
  });

  // Readiness endpoint: requires an active verified database connection.
  router.get('/health/ready', async (req, res) => {
    const dbStatus = await database.ping();
    const ready = dbStatus.status === 'connected';
    sendSuccess(
      res,
      {
        status: ready ? 'ready' : 'not_ready',
        service: config.appName,
        database: dbStatus,
      },
      ready ? 200 : 503,
      req.requestId
    );
  });

  return router;
}
