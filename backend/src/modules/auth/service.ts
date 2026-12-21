import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { AppConfig } from '../../config/env.js';
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from './crypto.js';
import type { AuthRepository } from './repository.js';
import {
  toPublicUser,
  type AccountStatus,
  type AuthAuditLogRecord,
  type PublicUser,
  type RequestMetadata,
  type SessionRecord,
} from './types.js';
import {
  normalizeEmail,
  normalizeIndianMobile,
  type AdminLoginInput,
  type CitizenLoginInput,
  type CitizenRegisterInput,
} from './validators.js';

export interface AuthSessionResult {
  user: PublicUser;
  sessionToken: string;
  expiresAt: Date;
}

export interface AuthService {
  registerCitizen(input: CitizenRegisterInput, meta: RequestMetadata): Promise<PublicUser>;
  loginAdmin(input: AdminLoginInput, meta: RequestMetadata): Promise<AuthSessionResult>;
  loginCitizen(input: CitizenLoginInput, meta: RequestMetadata): Promise<AuthSessionResult>;
  authenticateToken(
    rawToken: string
  ): Promise<{ user: PublicUser; session: SessionRecord } | null>;
  logout(rawToken: string | null, actorUserId: string | null, meta: RequestMetadata): Promise<void>;
  requestPasswordReset(
    email: string,
    meta: RequestMetadata
  ): Promise<{ accepted: true; resetTokenPreview?: string }>;
  resetPassword(
    token: string,
    newPassword: string,
    meta: RequestMetadata
  ): Promise<void>;
  updateCitizenProfile(
    userId: string,
    patch: { fullName?: string; mobileNumber?: string },
    meta: RequestMetadata
  ): Promise<PublicUser>;
  listCitizens(params: {
    search?: string;
    status?: AccountStatus;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: PublicUser[]; total: number; page: number; pageSize: number }>;
  updateCitizenStatus(
    adminUserId: string,
    citizenId: string,
    accountStatus: AccountStatus,
    meta: RequestMetadata
  ): Promise<PublicUser>;
  listAuditLogs(limit?: number): Promise<AuthAuditLogRecord[]>;
}

// Dummy scrypt hash generated lazily so unknown-user lookups execute similar timing
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(generateOpaqueToken(24));
  }
  return dummyHashPromise;
}

export function createAuthService(options: {
  repository: AuthRepository;
  authConfig: AppConfig['auth'];
  logger: Logger;
}): AuthService {
  const { repository, authConfig, logger } = options;

  const safeAudit = async (entry: Parameters<AuthRepository['recordAuditLog']>[0]) => {
    try {
      await repository.recordAuditLog(entry);
    } catch (error) {
      logger.warn('Failed to persist auth audit log', {
        eventType: entry.eventType,
        error,
      });
    }
  };

  const createSessionForUser = async (
    userId: string,
    rememberMe: boolean,
    meta: RequestMetadata
  ): Promise<{ sessionToken: string; expiresAt: Date }> => {
    const ttlMs = rememberMe
      ? authConfig.rememberMeTtlDays * 24 * 60 * 60 * 1000
      : authConfig.sessionTtlHours * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + ttlMs);
    const sessionToken = generateOpaqueToken(32);

    await repository.createSession({
      userId,
      tokenHash: hashToken(sessionToken),
      rememberMe,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt,
    });
    await repository.updateLastLogin(userId);
    return { sessionToken, expiresAt };
  };

  const assertActiveStatus = (status: AccountStatus) => {
    if (status === 'SUSPENDED') {
      throw new ForbiddenError(
        'Your account has been suspended. Please contact municipal support.',
        'ACCOUNT_SUSPENDED'
      );
    }
    if (status === 'INACTIVE') {
      throw new ForbiddenError(
        'Your account is currently inactive. Please contact municipal support.',
        'ACCOUNT_INACTIVE'
      );
    }
  };

  return {
    async registerCitizen(input, meta) {
      const existingEmail = await repository.findUserByEmail(input.email);
      if (existingEmail) {
        await safeAudit({
          eventType: 'CITIZEN_REGISTER',
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'duplicate_email' },
        });
        throw new ConflictError(
          'An account with this email address already exists.',
          [{ field: 'email', message: 'This email address is already registered.' }],
          'DUPLICATE_EMAIL'
        );
      }

      const existingMobile = await repository.findUserByMobile(input.mobileNumber);
      if (existingMobile) {
        await safeAudit({
          eventType: 'CITIZEN_REGISTER',
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'duplicate_mobile' },
        });
        throw new ConflictError(
          'An account with this mobile number already exists.',
          [{ field: 'mobileNumber', message: 'This mobile number is already registered.' }],
          'DUPLICATE_MOBILE'
        );
      }

      const passwordHash = await hashPassword(input.password);
      // Role is ALWAYS assigned server-side to CITIZEN regardless of request payload
      const created = await repository.createUser({
        fullName: input.fullName,
        email: input.email,
        mobileNumber: input.mobileNumber,
        passwordHash,
        role: 'CITIZEN',
        accountStatus: 'ACTIVE',
        emailVerified: false,
        mobileVerified: false,
      });

      await safeAudit({
        actorUserId: created.id,
        targetUserId: created.id,
        eventType: 'CITIZEN_REGISTER',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return toPublicUser(created);
    },

    async loginAdmin(input, meta) {
      const user = await repository.findUserByEmail(input.email);
      const hashToVerify = user?.passwordHash ?? (await getDummyHash());
      const passwordMatches = await verifyPassword(input.password, hashToVerify);

      if (!user || !passwordMatches) {
        await safeAudit({
          targetUserId: user?.id ?? null,
          eventType: 'ADMIN_LOGIN',
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'invalid_credentials' },
        });
        throw new UnauthorizedError('Invalid administrator email or password.', 'INVALID_CREDENTIALS');
      }

      if (user.role !== 'ADMIN') {
        await safeAudit({
          actorUserId: user.id,
          targetUserId: user.id,
          eventType: 'ADMIN_LOGIN',
          outcome: 'DENIED',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'non_admin_role', role: user.role },
        });
        throw new ForbiddenError(
          'Access denied. This portal is restricted to authorized administrators.',
          'ADMIN_ACCESS_REQUIRED'
        );
      }

      assertActiveStatus(user.accountStatus);

      const { sessionToken, expiresAt } = await createSessionForUser(user.id, input.rememberMe, meta);

      await safeAudit({
        actorUserId: user.id,
        targetUserId: user.id,
        eventType: 'ADMIN_LOGIN',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { rememberMe: input.rememberMe },
      });

      return { user: toPublicUser(user), sessionToken, expiresAt };
    },

    async loginCitizen(input, meta) {
      const normalizedMobile = normalizeIndianMobile(input.identifier);
      const user = normalizedMobile
        ? await repository.findUserByMobile(normalizedMobile)
        : await repository.findUserByEmail(normalizeEmail(input.identifier));

      const hashToVerify = user?.passwordHash ?? (await getDummyHash());
      const passwordMatches = await verifyPassword(input.password, hashToVerify);

      if (!user || !passwordMatches) {
        await safeAudit({
          targetUserId: user?.id ?? null,
          eventType: 'CITIZEN_LOGIN',
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'invalid_credentials' },
        });
        throw new UnauthorizedError('Invalid email/mobile number or password.', 'INVALID_CREDENTIALS');
      }

      if (user.role !== 'CITIZEN') {
        await safeAudit({
          actorUserId: user.id,
          targetUserId: user.id,
          eventType: 'CITIZEN_LOGIN',
          outcome: 'DENIED',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'non_citizen_role', role: user.role },
        });
        throw new ForbiddenError(
          'Please sign in through the Administrator portal for official accounts.',
          'CITIZEN_PORTAL_ONLY'
        );
      }

      assertActiveStatus(user.accountStatus);

      const { sessionToken, expiresAt } = await createSessionForUser(user.id, input.rememberMe, meta);

      await safeAudit({
        actorUserId: user.id,
        targetUserId: user.id,
        eventType: 'CITIZEN_LOGIN',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { rememberMe: input.rememberMe },
      });

      return { user: toPublicUser(user), sessionToken, expiresAt };
    },

    async authenticateToken(rawToken) {
      const result = await repository.findActiveSessionWithUser(hashToken(rawToken));
      if (!result) {
        return null;
      }
      if (result.user.accountStatus !== 'ACTIVE') {
        return null;
      }
      return {
        user: toPublicUser(result.user),
        session: result.session,
      };
    },

    async logout(rawToken, actorUserId, meta) {
      if (rawToken) {
        await repository.revokeSessionByTokenHash(hashToken(rawToken));
      }
      await safeAudit({
        actorUserId,
        targetUserId: actorUserId,
        eventType: 'LOGOUT',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    },

    async requestPasswordReset(email, meta) {
      const user = await repository.findUserByEmail(email);
      if (!user || user.accountStatus !== 'ACTIVE') {
        await safeAudit({
          eventType: 'PASSWORD_RESET_REQUEST',
          outcome: 'SUCCESS',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { accountMatched: false },
        });
        return { accepted: true };
      }

      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + authConfig.passwordResetTtlMinutes * 60 * 1000);
      await repository.createPasswordResetToken({
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt,
      });

      await safeAudit({
        actorUserId: user.id,
        targetUserId: user.id,
        eventType: 'PASSWORD_RESET_REQUEST',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      if (authConfig.exposeResetTokenInDev) {
        return { accepted: true, resetTokenPreview: rawToken };
      }

      return { accepted: true };
    },

    async resetPassword(token, newPassword, meta) {
      const record = await repository.findValidPasswordResetToken(hashToken(token));
      if (!record) {
        await safeAudit({
          eventType: 'PASSWORD_RESET_COMPLETE',
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'invalid_or_expired_token' },
        });
        throw new BadRequestError('Password reset token is invalid or has expired.');
      }

      const passwordHash = await hashPassword(newPassword);
      await repository.updateUserPassword(record.userId, passwordHash);
      await repository.markPasswordResetTokenUsed(record.id);
      await repository.revokeAllUserSessions(record.userId);

      await safeAudit({
        actorUserId: record.userId,
        targetUserId: record.userId,
        eventType: 'PASSWORD_RESET_COMPLETE',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    },

    async updateCitizenProfile(userId, patch, meta) {
      if (patch.mobileNumber) {
        const existing = await repository.findUserByMobile(patch.mobileNumber);
        if (existing && existing.id !== userId) {
          throw new ConflictError(
            'This mobile number is already registered to another account.',
            [{ field: 'mobileNumber', message: 'Mobile number already in use.' }],
            'DUPLICATE_MOBILE'
          );
        }
      }

      const updated = await repository.updateUserProfile(userId, patch);
      if (!updated) {
        throw new NotFoundError('Account not found.');
      }

      await safeAudit({
        actorUserId: userId,
        targetUserId: userId,
        eventType: 'CITIZEN_PROFILE_UPDATED',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { fields: Object.keys(patch) },
      });

      return toPublicUser(updated);
    },

    async listCitizens(params) {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
      const offset = (page - 1) * pageSize;

      const { items, total } = await repository.listCitizens({
        search: params.search,
        status: params.status,
        limit: pageSize,
        offset,
      });

      return {
        items: items.map(toPublicUser),
        total,
        page,
        pageSize,
      };
    },

    async updateCitizenStatus(adminUserId, citizenId, accountStatus, meta) {
      const target = await repository.findUserById(citizenId);
      if (!target || target.role !== 'CITIZEN') {
        throw new NotFoundError('Citizen account not found.');
      }

      const updated = await repository.updateUserStatus(citizenId, accountStatus);
      if (!updated) {
        throw new NotFoundError('Citizen account not found.');
      }

      if (accountStatus !== 'ACTIVE') {
        await repository.revokeAllUserSessions(citizenId);
      }

      await safeAudit({
        actorUserId: adminUserId,
        targetUserId: citizenId,
        eventType: 'ADMIN_CITIZEN_STATUS_UPDATED',
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { previousStatus: target.accountStatus, nextStatus: accountStatus },
      });

      return toPublicUser(updated);
    },

    async listAuditLogs(limit = 50) {
      const safeLimit = Math.min(200, Math.max(1, limit));
      return repository.listAuditLogs(safeLimit);
    },
  };
}
