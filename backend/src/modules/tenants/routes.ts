import { Router, type Request, type RequestHandler } from 'express';
import { sendSuccess } from '../../common/response.js';
import type { RouteModule } from '../../routes/index.js';
import type { AuthMiddleware } from '../auth/middleware.js';
import { createTenantMiddleware } from './middleware.js';
import type { TenantService } from './service.js';
import type { TenantAuditContext } from './types.js';
import {
  assertTenantUuid,
  parseMembershipStatusFilter,
  parseOrgTypeFilter,
  parseRoleCodeFilter,
  parseTenantStatusFilter,
  validateAddMembership,
  validateCreateTenant,
  validateTenantStatusUpdate,
  validateUpdateMembership,
  validateUpdateTenantConfig,
  validateUpdateTenantProfile,
} from './validators.js';

function asyncHandler(fn: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function getAuditContext(req: Request): TenantAuditContext {
  return {
    actorUserId: req.authUser?.id ?? null,
    correlationId: req.requestId,
  };
}

export function createTenantRouteModules(options: {
  tenantService: TenantService;
  authMiddleware: AuthMiddleware;
}): RouteModule[] {
  const { tenantService, authMiddleware } = options;
  const { requireAuth } = authMiddleware;
  const { requirePlatformAdmin, resolveTenantContext, requireTenantRole } =
    createTenantMiddleware(tenantService);

  // --- /api/v1/public/tenants ---
  const publicRouter = Router();
  publicRouter.get(
    '/tenants',
    asyncHandler(async (req, res) => {
      const items = await tenantService.listPublicTenants();
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  // --- /api/v1/me/tenants ---
  const meRouter = Router();
  meRouter.use(requireAuth);
  meRouter.get(
    '/tenants',
    asyncHandler(async (req, res) => {
      const items = await tenantService.listUserMemberships(req.authUser!.id);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  // --- /api/v1/platform/tenants/* (Platform Admin only) ---
  const platformRouter = Router();
  platformRouter.use(requireAuth, requirePlatformAdmin);

  platformRouter.post(
    '/tenants',
    asyncHandler(async (req, res) => {
      const input = validateCreateTenant(req.body);
      const created = await tenantService.createTenant(input, getAuditContext(req));
      sendSuccess(res, created, 201, req.requestId);
    })
  );

  platformRouter.get(
    '/tenants',
    asyncHandler(async (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const status = parseTenantStatusFilter(req.query.status);
      const organizationType = parseOrgTypeFilter(req.query.type);
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 20;

      const result = await tenantService.listTenants({
        search,
        status,
        organizationType,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      sendSuccess(res, result, 200, req.requestId);
    })
  );

  platformRouter.get(
    '/tenants/:id',
    asyncHandler(async (req, res) => {
      const tenantId = assertTenantUuid(String(req.params.id ?? ''), 'tenant ID');
      const details = await tenantService.getPlatformTenantDetails(tenantId);
      sendSuccess(res, details, 200, req.requestId);
    })
  );

  platformRouter.patch(
    '/tenants/:id/status',
    asyncHandler(async (req, res) => {
      const tenantId = assertTenantUuid(String(req.params.id ?? ''), 'tenant ID');
      const { status, reason } = validateTenantStatusUpdate(req.body);
      const updated = await tenantService.updateTenantStatus(
        tenantId,
        status,
        reason,
        getAuditContext(req)
      );
      sendSuccess(res, { tenant: updated }, 200, req.requestId);
    })
  );

  // --- /api/v1/tenants/current/* (Active Tenant Context + RBAC) ---
  const tenantRouter = Router();
  tenantRouter.use(requireAuth, resolveTenantContext);

  tenantRouter.get(
    '/current',
    asyncHandler(async (req, res) => {
      const details = await tenantService.getCurrentTenantDetails(req.tenantContext!.tenant.id);
      sendSuccess(
        res,
        {
          ...details,
          effectiveRole: req.tenantContext!.effectiveRole,
        },
        200,
        req.requestId
      );
    })
  );

  tenantRouter.patch(
    '/current/profile',
    requireTenantRole('TENANT_ADMIN'),
    asyncHandler(async (req, res) => {
      const patch = validateUpdateTenantProfile(req.body);
      const updated = await tenantService.updateTenantProfile(
        req.tenantContext!.tenant.id,
        patch,
        getAuditContext(req)
      );
      sendSuccess(res, { tenant: updated }, 200, req.requestId);
    })
  );

  tenantRouter.patch(
    '/current/config',
    requireTenantRole('TENANT_ADMIN'),
    asyncHandler(async (req, res) => {
      const patch = validateUpdateTenantConfig(req.body);
      const updated = await tenantService.updateTenantConfig(
        req.tenantContext!.tenant.id,
        patch,
        getAuditContext(req)
      );
      sendSuccess(res, { config: updated }, 200, req.requestId);
    })
  );

  tenantRouter.get(
    '/current/memberships',
    requireTenantRole('TENANT_ADMIN', 'SUPERVISOR'),
    asyncHandler(async (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const roleCode = parseRoleCodeFilter(req.query.roleCode);
      const status = parseMembershipStatusFilter(req.query.status);
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 20;

      const result = await tenantService.listMemberships({
        tenantId: req.tenantContext!.tenant.id,
        search,
        roleCode,
        status,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      sendSuccess(res, result, 200, req.requestId);
    })
  );

  tenantRouter.post(
    '/current/memberships',
    requireTenantRole('TENANT_ADMIN'),
    asyncHandler(async (req, res) => {
      const input = validateAddMembership(req.body);
      const created = await tenantService.addMembership(
        req.tenantContext!.tenant.id,
        input,
        getAuditContext(req)
      );
      sendSuccess(res, { membership: created }, 201, req.requestId);
    })
  );

  tenantRouter.patch(
    '/current/memberships/:mid',
    requireTenantRole('TENANT_ADMIN'),
    asyncHandler(async (req, res) => {
      const membershipId = assertTenantUuid(String(req.params.mid ?? ''), 'membership ID');
      const patch = validateUpdateMembership(req.body);
      const updated = await tenantService.updateMembership(
        req.tenantContext!.tenant.id,
        membershipId,
        patch,
        getAuditContext(req)
      );
      sendSuccess(res, { membership: updated }, 200, req.requestId);
    })
  );

  tenantRouter.get(
    '/current/audit-logs',
    requireTenantRole('TENANT_ADMIN'),
    asyncHandler(async (req, res) => {
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const items = await tenantService.listAuditLogs(
        req.tenantContext!.tenant.id,
        Number.isFinite(limit) ? limit : 50
      );
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  return [
    { basePath: '/public', router: publicRouter },
    { basePath: '/me', router: meRouter },
    { basePath: '/platform', router: platformRouter },
    { basePath: '/tenants', router: tenantRouter },
  ];
}
