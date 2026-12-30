import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../common/errors.js';
import type { ResolvedTenantContext, TenantService } from './service.js';
import type { MembershipRoleCode } from './types.js';
import { assertTenantUuid } from './validators.js';

declare global {
  namespace Express {
    interface Request {
      tenantContext?: ResolvedTenantContext;
    }
  }
}

export interface TenantMiddleware {
  requirePlatformAdmin: RequestHandler;
  resolveTenantContext: RequestHandler;
  requireTenantRole: (...roles: MembershipRoleCode[]) => RequestHandler;
}

/**
 * M02 multi-tenant authorization & status guard middleware.
 *
 * Platform-level compatibility bridge: existing M01 `users.role === 'ADMIN'`
 * accounts act as Platform Admins on `/api/v1/platform/tenants/*` until M03
 * introduces a dedicated `PLATFORM_SUPER_ADMIN` role table.
 */
export function createTenantMiddleware(tenantService: TenantService): TenantMiddleware {
  const requirePlatformAdmin: RequestHandler = (req, _res, next) => {
    if (!req.authUser) {
      next(new UnauthorizedError('Authentication required. Please sign in.'));
      return;
    }
    if (req.authUser.role !== 'ADMIN') {
      next(
        new ForbiddenError(
          'Platform administrator access is required for this operation.',
          'PLATFORM_ADMIN_REQUIRED'
        )
      );
      return;
    }
    next();
  };

  const resolveTenantContext: RequestHandler = async (req, _res, next) => {
    try {
      if (!req.authUser) {
        next(new UnauthorizedError('Authentication required. Please sign in.'));
        return;
      }

      // Resolve requested tenant strictly from header or route param — never body
      const headerTenantId = req.header('x-tenant-id')?.trim();
      const paramTenantId =
        typeof req.params.tenantId === 'string' ? req.params.tenantId.trim() : undefined;
      const requestedRaw = paramTenantId || headerTenantId || undefined;
      const requestedTenantId = requestedRaw
        ? assertTenantUuid(requestedRaw, 'tenant ID')
        : undefined;

      const context = await tenantService.resolveActiveTenantContext({
        userId: req.authUser.id,
        isPlatformAdmin: req.authUser.role === 'ADMIN',
        requestedTenantId,
      });

      req.tenantContext = context;
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireTenantRole = (...allowedRoles: MembershipRoleCode[]): RequestHandler => {
    return (req, _res, next) => {
      if (!req.tenantContext) {
        next(new ForbiddenError('Active organization context is required.', 'TENANT_ACCESS_DENIED'));
        return;
      }

      const role = req.tenantContext.effectiveRole;
      if (role === 'PLATFORM_ADMIN' || allowedRoles.includes(role)) {
        next();
        return;
      }

      next(
        new ForbiddenError(
          'You do not have sufficient organization permissions for this action.',
          'TENANT_ROLE_REQUIRED'
        )
      );
    };
  };

  return {
    requirePlatformAdmin,
    resolveTenantContext,
    requireTenantRole,
  };
}
