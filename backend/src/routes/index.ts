import { Router, type Express } from 'express';
import type { AppConfig } from '../config/env.js';
import type { DatabaseManager } from '../database/types.js';
import { createHealthRouter } from './health.routes.js';

export interface RouteModule {
  basePath: string;
  router: Router;
}

export interface RegisterRoutesDeps {
  config: AppConfig;
  database: DatabaseManager;
  modules?: readonly RouteModule[];
}

export function registerRoutes(app: Express, deps: RegisterRoutesDeps): void {
  const apiRouter = Router();

  // Foundation health endpoints
  apiRouter.use(createHealthRouter({ config: deps.config, database: deps.database }));

  // Future business modules register here via `modules`
  if (deps.modules) {
    for (const moduleRoute of deps.modules) {
      apiRouter.use(moduleRoute.basePath, moduleRoute.router);
    }
  }

  if (deps.config.apiPrefix) {
    app.use(deps.config.apiPrefix, apiRouter);
  } else {
    app.use(apiRouter);
  }
}
