import { Router, type Request, type RequestHandler } from 'express';
import { sendSuccess } from '../../common/response.js';
import type { AppConfig } from '../../config/env.js';
import type { RouteModule } from '../../routes/index.js';
import { clearSessionCookie, extractSessionToken, setSessionCookie } from './cookies.js';
import { createAuthMiddleware } from './middleware.js';
import { createRateLimiter } from './rateLimiter.js';
import type { AuthService } from './service.js';
import type { AccountStatus, RequestMetadata } from './types.js';
import {
  assertUuid,
  validateAccountStatusUpdate,
  validateAdminLogin,
  validateCitizenLogin,
  validateCitizenRegistration,
  validateForgotPassword,
  validateProfileUpdate,
  validateResetPassword,
} from './validators.js';

function getRequestMetadata(req: Request): RequestMetadata {
  return {
    ipAddress: req.ip || req.socket.remoteAddress,
    userAgent: req.header('user-agent'),
  };
}

function asyncHandler(fn: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function createAuthRouteModules(options: {
  authService: AuthService;
  authConfig: AppConfig['auth'];
}): RouteModule[] {
  const { authService, authConfig } = options;
  const { requireAuth, requireRole } = createAuthMiddleware({ authService, authConfig });

  const loginLimiter = createRateLimiter({
    windowMs: authConfig.rateLimitWindowMs,
    maxAttempts: authConfig.rateLimitMaxAttempts,
    keyPrefix: 'login',
  });
  const registerLimiter = createRateLimiter({
    windowMs: authConfig.rateLimitWindowMs,
    maxAttempts: authConfig.rateLimitMaxAttempts,
    keyPrefix: 'register',
  });
  const resetLimiter = createRateLimiter({
    windowMs: authConfig.rateLimitWindowMs,
    maxAttempts: Math.max(5, Math.floor(authConfig.rateLimitMaxAttempts / 2)),
    keyPrefix: 'reset',
  });

  // --- /api/v1/auth/* ---
  const authRouter = Router();

  authRouter.post(
    '/admin/login',
    loginLimiter,
    asyncHandler(async (req, res) => {
      const input = validateAdminLogin(req.body);
      const result = await authService.loginAdmin(input, getRequestMetadata(req));

      setSessionCookie(res, {
        cookieName: authConfig.sessionCookieName,
        token: result.sessionToken,
        expiresAt: result.expiresAt,
        secure: authConfig.cookieSecure,
        sameSite: authConfig.cookieSameSite,
      });

      sendSuccess(
        res,
        {
          user: result.user,
          expiresAt: result.expiresAt.toISOString(),
        },
        200,
        req.requestId
      );
    })
  );

  authRouter.post(
    '/citizen/register',
    registerLimiter,
    asyncHandler(async (req, res) => {
      const input = validateCitizenRegistration(req.body);
      const user = await authService.registerCitizen(input, getRequestMetadata(req));

      sendSuccess(
        res,
        {
          user,
          message: 'Citizen account created successfully. You may now sign in.',
        },
        201,
        req.requestId
      );
    })
  );

  authRouter.post(
    '/citizen/login',
    loginLimiter,
    asyncHandler(async (req, res) => {
      const input = validateCitizenLogin(req.body);
      const result = await authService.loginCitizen(input, getRequestMetadata(req));

      setSessionCookie(res, {
        cookieName: authConfig.sessionCookieName,
        token: result.sessionToken,
        expiresAt: result.expiresAt,
        secure: authConfig.cookieSecure,
        sameSite: authConfig.cookieSameSite,
      });

      sendSuccess(
        res,
        {
          user: result.user,
          expiresAt: result.expiresAt.toISOString(),
        },
        200,
        req.requestId
      );
    })
  );

  authRouter.post(
    '/logout',
    asyncHandler(async (req, res) => {
      const token = extractSessionToken(req, authConfig.sessionCookieName);
      let actorId: string | null = null;
      if (token) {
        const authenticated = await authService.authenticateToken(token);
        actorId = authenticated?.user.id ?? null;
      }

      await authService.logout(token, actorId, getRequestMetadata(req));
      clearSessionCookie(res, {
        cookieName: authConfig.sessionCookieName,
        secure: authConfig.cookieSecure,
        sameSite: authConfig.cookieSameSite,
      });

      sendSuccess(res, { message: 'Signed out successfully.' }, 200, req.requestId);
    })
  );

  authRouter.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        {
          user: req.authUser,
          session: {
            id: req.authSession?.id,
            expiresAt: req.authSession?.expiresAt,
            rememberMe: req.authSession?.rememberMe,
          },
        },
        200,
        req.requestId
      );
    })
  );

  authRouter.post(
    '/forgot-password',
    resetLimiter,
    asyncHandler(async (req, res) => {
      const { email } = validateForgotPassword(req.body);
      const result = await authService.requestPasswordReset(email, getRequestMetadata(req));

      sendSuccess(
        res,
        {
          message:
            'If an active account matches that email address, password reset instructions have been prepared.',
          ...(result.resetTokenPreview ? { resetTokenPreview: result.resetTokenPreview } : {}),
        },
        200,
        req.requestId
      );
    })
  );

  authRouter.post(
    '/reset-password',
    resetLimiter,
    asyncHandler(async (req, res) => {
      const { token, newPassword } = validateResetPassword(req.body);
      await authService.resetPassword(token, newPassword, getRequestMetadata(req));
      clearSessionCookie(res, {
        cookieName: authConfig.sessionCookieName,
        secure: authConfig.cookieSecure,
        sameSite: authConfig.cookieSameSite,
      });

      sendSuccess(
        res,
        { message: 'Password updated successfully. Please sign in with your new password.' },
        200,
        req.requestId
      );
    })
  );

  // --- /api/v1/citizen/* (RBAC: CITIZEN only) ---
  const citizenRouter = Router();
  citizenRouter.use(requireAuth, requireRole('CITIZEN'));

  citizenRouter.patch(
    '/profile',
    asyncHandler(async (req, res) => {
      const patch = validateProfileUpdate(req.body);
      const updated = await authService.updateCitizenProfile(
        req.authUser!.id,
        patch,
        getRequestMetadata(req)
      );
      sendSuccess(res, { user: updated }, 200, req.requestId);
    })
  );

  // --- /api/v1/admin/* (RBAC: ADMIN only) ---
  const adminRouter = Router();
  adminRouter.use(requireAuth, requireRole('ADMIN'));

  adminRouter.get(
    '/citizens',
    asyncHandler(async (req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const statusRaw =
        typeof req.query.status === 'string' ? req.query.status.toUpperCase() : undefined;
      const status =
        statusRaw === 'ACTIVE' || statusRaw === 'INACTIVE' || statusRaw === 'SUSPENDED'
          ? (statusRaw as AccountStatus)
          : undefined;
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 20;

      const result = await authService.listCitizens({
        search,
        status,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });

      sendSuccess(res, result, 200, req.requestId);
    })
  );

  adminRouter.patch(
    '/citizens/:id/status',
    asyncHandler(async (req, res) => {
      const citizenId = assertUuid(String(req.params.id ?? ''), 'citizen ID');
      const accountStatus = validateAccountStatusUpdate(req.body);
      const updated = await authService.updateCitizenStatus(
        req.authUser!.id,
        citizenId,
        accountStatus,
        getRequestMetadata(req)
      );
      sendSuccess(res, { user: updated }, 200, req.requestId);
    })
  );

  adminRouter.get(
    '/audit-logs',
    asyncHandler(async (req, res) => {
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const items = await authService.listAuditLogs(Number.isFinite(limit) ? limit : 50);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  return [
    { basePath: '/auth', router: authRouter },
    { basePath: '/citizen', router: citizenRouter },
    { basePath: '/admin', router: adminRouter },
  ];
}
