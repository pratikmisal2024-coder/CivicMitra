import { Router, type Request, type RequestHandler } from 'express';
import { sendSuccess } from '../../common/response.js';
import type { RouteModule } from '../../routes/index.js';
import type { AuthMiddleware } from '../auth/middleware.js';
import type { TenantMiddleware } from '../tenants/middleware.js';
import { createRbacMiddleware } from './middleware.js';
import type { RbacService } from './service.js';
import type { RbacAuditContext } from './types.js';
import {
  assertRbacUuid,
  parseInvitationStatusFilter,
  parseTenantUserStatusFilter,
  validateAcceptInvitation,
  validateAssignUserRoles,
  validateCreateInvitation,
  validateCreateRole,
  validateTenantUserStatus,
  validateUpdateRole,
} from './validators.js';

function asyncHandler(fn: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function getAuditContext(req: Request): RbacAuditContext {
  return {
    actorUserId: req.authUser?.id ?? null,
    correlationId: req.requestId,
  };
}

export function createRbacRouteModules(options: {
  rbacService: RbacService;
  authMiddleware: AuthMiddleware;
  tenantMiddleware: TenantMiddleware;
}): RouteModule[] {
  const { rbacService, authMiddleware, tenantMiddleware } = options;
  const { requireAuth } = authMiddleware;
  const { resolveTenantContext } = tenantMiddleware;
  const { attachEffectiveAccess, requirePermission, requirePlatformOperator } =
    createRbacMiddleware(rbacService);

  // --- /api/v1/invitations/accept (public, token-authenticated) ---
  const invitationsPublicRouter = Router();
  invitationsPublicRouter.post(
    '/accept',
    asyncHandler(async (req, res) => {
      const input = validateAcceptInvitation(req.body);
      const result = await rbacService.acceptInvitation({
        ...input,
        correlationId: req.requestId,
      });
      sendSuccess(
        res,
        {
          ...result,
          message: 'Invitation accepted. Your organization access is now active.',
        },
        200,
        req.requestId
      );
    })
  );

  // --- /api/v1/platform/permissions ---
  const platformRbacRouter = Router();
  platformRbacRouter.use(requireAuth, requirePlatformOperator);
  platformRbacRouter.get(
    '/permissions',
    asyncHandler(async (req, res) => {
      const items = await rbacService.listPermissions();
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  // --- /api/v1/tenants/current/* (RBAC routes) ---
  const tenantRbacRouter = Router();
  tenantRbacRouter.use(requireAuth, resolveTenantContext, attachEffectiveAccess);

  tenantRbacRouter.get(
    '/current/me/permissions',
    asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        {
          tenantId: req.rbac!.tenantId,
          membershipId: req.rbac!.membershipId,
          roles: req.rbac!.roleKeys,
          permissions: req.rbac!.permissions,
          departmentScopeIds: req.rbac!.departmentScopeIds,
          isPlatformOperator: req.rbac!.isPlatformOperator,
        },
        200,
        req.requestId
      );
    })
  );

  // Invitations
  tenantRbacRouter.get(
    '/current/invitations',
    requirePermission('users:invite'),
    asyncHandler(async (req, res) => {
      const status = parseInvitationStatusFilter(req.query.status);
      const items = await rbacService.listInvitations(req.tenantContext!.tenant.id, status);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  tenantRbacRouter.post(
    '/current/invitations',
    requirePermission('users:invite'),
    asyncHandler(async (req, res) => {
      const input = validateCreateInvitation(req.body);
      const created = await rbacService.createInvitation(
        req.tenantContext!.tenant.id,
        req.rbac!,
        input,
        getAuditContext(req)
      );
      sendSuccess(res, created, 201, req.requestId);
    })
  );

  tenantRbacRouter.delete(
    '/current/invitations/:id',
    requirePermission('users:invite'),
    asyncHandler(async (req, res) => {
      const invitationId = assertRbacUuid(String(req.params.id ?? ''), 'invitation ID');
      const revoked = await rbacService.revokeInvitation(
        req.tenantContext!.tenant.id,
        invitationId,
        getAuditContext(req)
      );
      sendSuccess(res, { invitation: revoked }, 200, req.requestId);
    })
  );

  // Tenant users & role assignments
  tenantRbacRouter.get(
    '/current/users',
    requirePermission('users:read'),
    asyncHandler(async (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const status = parseTenantUserStatusFilter(req.query.status);
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 20;

      const result = await rbacService.listTenantUsers({
        tenantId: req.tenantContext!.tenant.id,
        search,
        status,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      sendSuccess(res, result, 200, req.requestId);
    })
  );

  tenantRbacRouter.patch(
    '/current/users/:mid/status',
    requirePermission('users:status:manage'),
    asyncHandler(async (req, res) => {
      const membershipId = assertRbacUuid(String(req.params.mid ?? ''), 'membership ID');
      const status = validateTenantUserStatus(req.body);
      const updated = await rbacService.updateTenantUserStatus(
        req.tenantContext!.tenant.id,
        membershipId,
        status,
        getAuditContext(req)
      );
      sendSuccess(res, { user: updated }, 200, req.requestId);
    })
  );

  tenantRbacRouter.patch(
    '/current/users/:mid/roles',
    requirePermission('roles:assign'),
    asyncHandler(async (req, res) => {
      const membershipId = assertRbacUuid(String(req.params.mid ?? ''), 'membership ID');
      const input = validateAssignUserRoles(req.body);
      const updated = await rbacService.assignUserRoles(
        req.tenantContext!.tenant.id,
        membershipId,
        req.rbac!,
        input,
        getAuditContext(req)
      );
      sendSuccess(res, { user: updated }, 200, req.requestId);
    })
  );

  // Roles
  tenantRbacRouter.get(
    '/current/roles',
    requirePermission('roles:read'),
    asyncHandler(async (req, res) => {
      const items = await rbacService.listRoles(req.tenantContext!.tenant.id);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  tenantRbacRouter.post(
    '/current/roles',
    requirePermission('roles:manage'),
    asyncHandler(async (req, res) => {
      const input = validateCreateRole(req.body);
      const created = await rbacService.createRole(
        req.tenantContext!.tenant.id,
        req.rbac!,
        input,
        getAuditContext(req)
      );
      sendSuccess(res, { role: created }, 201, req.requestId);
    })
  );

  tenantRbacRouter.patch(
    '/current/roles/:roleId',
    requirePermission('roles:manage'),
    asyncHandler(async (req, res) => {
      const roleId = assertRbacUuid(String(req.params.roleId ?? ''), 'role ID');
      const patch = validateUpdateRole(req.body);
      const updated = await rbacService.updateRole(
        req.tenantContext!.tenant.id,
        roleId,
        req.rbac!,
        patch,
        getAuditContext(req)
      );
      sendSuccess(res, { role: updated }, 200, req.requestId);
    })
  );

  // RBAC Audit Logs
  tenantRbacRouter.get(
    '/current/rbac/audit-logs',
    requirePermission('audit:read'),
    asyncHandler(async (req, res) => {
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const items = await rbacService.listAuditLogs(
        req.tenantContext!.tenant.id,
        Number.isFinite(limit) ? limit : 50
      );
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  return [
    { basePath: '/invitations', router: invitationsPublicRouter },
    { basePath: '/platform', router: platformRbacRouter },
    { basePath: '/tenants', router: tenantRbacRouter },
  ];
}
