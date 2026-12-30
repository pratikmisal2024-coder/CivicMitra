import { createApp, type ApplicationContext } from './createApp.js';
import { createLogger } from './common/logger.js';
import { getConfig } from './config/env.js';
import { createDatabaseManager } from './database/index.js';
import {
  createAuthMiddleware,
  createAuthRouteModules,
  createAuthService,
  createPostgresAuthRepository,
} from './modules/auth/index.js';
import {
  createComplaintsRepository,
  createComplaintsRouteModules,
  createComplaintsService,
} from './modules/complaints/index.js';
import {
  createPostgresRbacRepository,
  createRbacRouteModules,
  createRbacService,
} from './modules/rbac/index.js';
import {
  createPostgresTenantRepository,
  createTenantMiddleware,
  createTenantRouteModules,
  createTenantService,
} from './modules/tenants/index.js';

export function createBackendRuntime(): ApplicationContext {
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
  const authMiddleware = createAuthMiddleware({
    authService,
    authConfig: config.auth,
  });
  const authModules = createAuthRouteModules({
    authService,
    authConfig: config.auth,
  });

  const tenantRepository = createPostgresTenantRepository(database);
  const tenantService = createTenantService({
    repository: tenantRepository,
    logger,
  });
  const tenantMiddleware = createTenantMiddleware(tenantService);
  const tenantModules = createTenantRouteModules({
    tenantService,
    authMiddleware,
  });

  const rbacRepository = createPostgresRbacRepository(database);
  const rbacService = createRbacService({
    repository: rbacRepository,
    logger,
    exposeInviteTokenInDev: config.auth.exposeResetTokenInDev,
  });
  const rbacModules = createRbacRouteModules({
    rbacService,
    authMiddleware,
    tenantMiddleware,
  });

  const complaintsRepository = createComplaintsRepository(database);
  const complaintsService = createComplaintsService({
    repository: complaintsRepository,
    logger,
  });
  const complaintsModules = createComplaintsRouteModules({
    complaintsService,
    authMiddleware,
    getRefPrefixForTenant: async (tenantId) => {
      try {
        const details = await tenantService.getPlatformTenantDetails(tenantId);
        return details.config.complaintRefPrefix || 'CM';
      } catch {
        return 'CM';
      }
    },
  });

  return createApp({
    config,
    logger,
    database,
    modules: [...authModules, ...tenantModules, ...rbacModules, ...complaintsModules],
  });
}
