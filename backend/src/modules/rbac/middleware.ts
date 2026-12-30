import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../common/errors.js';
import type { RbacService } from './service.js';
import type { EffectiveAccess } from './types.js';

declare global {
  namespace Express {
    interface Request {
      rbac?: EffectiveAccess;
    }
  }
}

export interface RbacMiddleware {
  attachEffectiveAccess: RequestHandler;
  requirePermission: (...requiredKeys: string[]) => RequestHandler;
  requireAnyPermission: (...keys: string[]) => RequestHandler;
  requirePlatformOperator: RequestHandler;
}

export function createRbacMiddleware(rbacService: RbacService): RbacMiddleware {
  const attachEffectiveAccess: RequestHandler = async (req, _res, next) => {
    try {
      if (!req.authUser || !req.tenantContext) {
        next(new UnauthorizedError('Authentication and organization context are required.'));
        return;
      }

      const isPlatformOperator = await rbacService.isPlatformOperator(
        req.authUser.id,
        req.authUser.role === 'ADMIN'
      );

      req.rbac = await rbacService.resolveEffectiveAccess({
        tenantId: req.tenantContext.tenant.id,
        userId: req.authUser.id,
        membershipId: req.tenantContext.membership?.id ?? null,
        isPlatformOperator,
      });
      next();
    } catch (error) {
      next(error);
    }
  };

  const requirePermission = (...requiredKeys: string[]): RequestHandler => {
    return async (req, _res, next) => {
      try {
        if (!req.rbac) {
          await new Promise<void>((resolve, reject) => {
            attachEffectiveAccess(req, _res, (err?: unknown) => {
              if (err) reject(err);
              else resolve();
            });
          });
        }

        const missing = requiredKeys.filter((k) => !req.rbac!.hasPermission(k));
        if (missing.length > 0) {
          await rbacService.auditAccessDenied({
            tenantId: req.tenantContext!.tenant.id,
            actorUserId: req.authUser?.id ?? null,
            requiredPermissions: requiredKeys,
            correlationId: req.requestId,
          });
          next(
            new ForbiddenError(
              'You do not have the required permissions for this action.',
              'PERMISSION_DENIED'
            )
          );
          return;
        }
        next();
      } catch (error) {
        next(error);
      }
    };
  };

  const requireAnyPermission = (...keys: string[]): RequestHandler => {
    return async (req, _res, next) => {
      try {
        if (!req.rbac) {
          await new Promise<void>((resolve, reject) => {
            attachEffectiveAccess(req, _res, (err?: unknown) => {
              if (err) reject(err);
              else resolve();
            });
          });
        }

        const allowed = keys.some((k) => req.rbac!.hasPermission(k));
        if (!allowed) {
          await rbacService.auditAccessDenied({
            tenantId: req.tenantContext!.tenant.id,
            actorUserId: req.authUser?.id ?? null,
            requiredPermissions: keys,
            correlationId: req.requestId,
          });
          next(
            new ForbiddenError(
              'You do not have the required permissions for this action.',
              'PERMISSION_DENIED'
            )
          );
          return;
        }
        next();
      } catch (error) {
        next(error);
      }
    };
  };

  const requirePlatformOperator: RequestHandler = async (req, _res, next) => {
    try {
      if (!req.authUser) {
        next(new UnauthorizedError('Authentication required. Please sign in.'));
        return;
      }
      const allowed = await rbacService.isPlatformOperator(
        req.authUser.id,
        req.authUser.role === 'ADMIN'
      );
      if (!allowed) {
        next(
          new ForbiddenError(
            'Platform operator access is required.',
            'PLATFORM_OPERATOR_REQUIRED'
          )
        );
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };

  return {
    attachEffectiveAccess,
    requirePermission,
    requireAnyPermission,
    requirePlatformOperator,
  };
}
