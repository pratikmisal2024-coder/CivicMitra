import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '../../common/errors.js';
import type { AppConfig } from '../../config/env.js';
import { extractSessionToken } from './cookies.js';
import type { AuthService } from './service.js';
import type { PublicUser, SessionRecord, UserRole } from './types.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: PublicUser;
      authSession?: SessionRecord;
      sessionToken?: string;
    }
  }
}

export interface AuthMiddleware {
  requireAuth: RequestHandler;
  requireRole: (...roles: UserRole[]) => RequestHandler;
}

export function createAuthMiddleware(options: {
  authService: AuthService;
  authConfig: AppConfig['auth'];
}): AuthMiddleware {
  const { authService, authConfig } = options;

  const requireAuth: RequestHandler = async (req, _res, next) => {
    try {
      const token = extractSessionToken(req, authConfig.sessionCookieName);
      if (!token) {
        next(new UnauthorizedError('Authentication required. Please sign in.'));
        return;
      }

      const authenticated = await authService.authenticateToken(token);
      if (!authenticated) {
        next(new UnauthorizedError('Your session has expired or is invalid. Please sign in again.', 'SESSION_INVALID'));
        return;
      }

      req.authUser = authenticated.user;
      req.authSession = authenticated.session;
      req.sessionToken = token;
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireRole = (...allowedRoles: UserRole[]): RequestHandler => {
    return (req, _res, next) => {
      if (!req.authUser) {
        next(new UnauthorizedError('Authentication required. Please sign in.'));
        return;
      }

      if (!allowedRoles.includes(req.authUser.role)) {
        next(
          new ForbiddenError(
            'You do not have permission to access this resource.',
            'INSUFFICIENT_ROLE'
          )
        );
        return;
      }

      next();
    };
  };

  return { requireAuth, requireRole };
}
