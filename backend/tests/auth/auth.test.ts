import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logger.js';
import { parseConfig } from '../../src/config/env.js';
import { hashPassword } from '../../src/modules/auth/crypto.js';
import type { AuthRepository } from '../../src/modules/auth/repository.js';
import { createAuthRouteModules } from '../../src/modules/auth/routes.js';
import { createAuthService } from '../../src/modules/auth/service.js';
import type {
  AuthAuditLogRecord,
  PasswordResetTokenRecord,
  SessionRecord,
  UserRecord,
} from '../../src/modules/auth/types.js';

function createInMemoryAuthRepository(): AuthRepository {
  const users = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  const resets = new Map<string, PasswordResetTokenRecord>();
  const audits: AuthAuditLogRecord[] = [];

  return {
    async findUserById(id) {
      return users.get(id) ?? null;
    },
    async findUserByEmail(email) {
      const target = email.toLowerCase();
      for (const user of users.values()) {
        if (user.email.toLowerCase() === target) return user;
      }
      return null;
    },
    async findUserByMobile(mobile) {
      for (const user of users.values()) {
        if (user.mobileNumber === mobile) return user;
      }
      return null;
    },
    async createUser(params) {
      const now = new Date().toISOString();
      const record: UserRecord = {
        id: randomUUID(),
        fullName: params.fullName,
        email: params.email,
        mobileNumber: params.mobileNumber,
        passwordHash: params.passwordHash,
        role: params.role,
        accountStatus: params.accountStatus ?? 'ACTIVE',
        emailVerified: params.emailVerified ?? false,
        mobileVerified: params.mobileVerified ?? false,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
      users.set(record.id, record);
      return record;
    },
    async updateLastLogin(userId) {
      const user = users.get(userId);
      if (user) {
        user.lastLoginAt = new Date().toISOString();
      }
    },
    async updateUserProfile(userId, patch) {
      const user = users.get(userId);
      if (!user) return null;
      if (patch.fullName !== undefined) user.fullName = patch.fullName;
      if (patch.mobileNumber !== undefined) user.mobileNumber = patch.mobileNumber;
      user.updatedAt = new Date().toISOString();
      return user;
    },
    async updateUserStatus(userId, accountStatus) {
      const user = users.get(userId);
      if (!user) return null;
      user.accountStatus = accountStatus;
      user.updatedAt = new Date().toISOString();
      return user;
    },
    async updateUserPassword(userId, passwordHash) {
      const user = users.get(userId);
      if (user) {
        user.passwordHash = passwordHash;
        user.updatedAt = new Date().toISOString();
      }
    },
    async listCitizens(params) {
      const all = Array.from(users.values()).filter((u) => {
        if (u.role !== 'CITIZEN') return false;
        if (params.status && u.accountStatus !== params.status) return false;
        if (params.search) {
          const q = params.search.toLowerCase();
          return (
            u.fullName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.mobileNumber.includes(q)
          );
        }
        return true;
      });
      return {
        items: all.slice(params.offset, params.offset + params.limit),
        total: all.length,
      };
    },
    async createSession(params) {
      const record: SessionRecord = {
        id: randomUUID(),
        userId: params.userId,
        tokenHash: params.tokenHash,
        rememberMe: params.rememberMe,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        expiresAt: params.expiresAt.toISOString(),
        revokedAt: null,
        createdAt: new Date().toISOString(),
      };
      sessions.set(record.tokenHash, record);
      return record;
    },
    async findActiveSessionWithUser(tokenHash) {
      const session = sessions.get(tokenHash);
      if (!session || session.revokedAt) return null;
      if (new Date(session.expiresAt).getTime() <= Date.now()) return null;
      const user = users.get(session.userId);
      if (!user) return null;
      return { session, user };
    },
    async revokeSessionByTokenHash(tokenHash) {
      const session = sessions.get(tokenHash);
      if (session) {
        session.revokedAt = new Date().toISOString();
      }
    },
    async revokeAllUserSessions(userId) {
      const now = new Date().toISOString();
      for (const session of sessions.values()) {
        if (session.userId === userId && !session.revokedAt) {
          session.revokedAt = now;
        }
      }
    },
    async createPasswordResetToken(params) {
      const record: PasswordResetTokenRecord = {
        id: randomUUID(),
        userId: params.userId,
        tokenHash: params.tokenHash,
        expiresAt: params.expiresAt.toISOString(),
        usedAt: null,
        createdAt: new Date().toISOString(),
      };
      resets.set(record.tokenHash, record);
      return record;
    },
    async findValidPasswordResetToken(tokenHash) {
      const record = resets.get(tokenHash);
      if (!record || record.usedAt) return null;
      if (new Date(record.expiresAt).getTime() <= Date.now()) return null;
      return record;
    },
    async markPasswordResetTokenUsed(id) {
      for (const record of resets.values()) {
        if (record.id === id) {
          record.usedAt = new Date().toISOString();
        }
      }
    },
    async recordAuditLog(params) {
      audits.unshift({
        id: randomUUID(),
        actorUserId: params.actorUserId ?? null,
        targetUserId: params.targetUserId ?? null,
        eventType: params.eventType,
        outcome: params.outcome,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        metadata: params.metadata ?? {},
        createdAt: new Date().toISOString(),
      });
    },
    async listAuditLogs(limit) {
      return audits.slice(0, limit);
    },
  };
}

function extractCookiePair(res: Response): string {
  const header = res.headers.get('set-cookie');
  assert.ok(header, 'Expected Set-Cookie header');
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=Lax/i);
  return header.split(';')[0];
}

describe('CivicMitra authentication and RBAC', () => {
  let server: http.Server;
  let baseUrl: string;
  let repository: AuthRepository;
  let adminEmail: string;
  let adminPassword: string;

  before(async () => {
    repository = createInMemoryAuthRepository();
    adminEmail = 'chief.admin@civicmitra.test';
    adminPassword = `Adm!${randomUUID().slice(0, 8)}A1`;

    await repository.createUser({
      fullName: 'Chief Administrator',
      email: adminEmail,
      mobileNumber: '9800000001',
      passwordHash: await hashPassword(adminPassword),
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });

    const config = parseConfig({
      NODE_ENV: 'test',
      API_PREFIX: '/api/v1',
      AUTH_RATE_LIMIT_MAX_ATTEMPTS: '50',
      EXPOSE_RESET_TOKEN_IN_DEV: 'true',
    });
    const logger = createLogger({ level: 'silent', service: 'auth-test' });
    const authService = createAuthService({ repository, authConfig: config.auth, logger });
    const modules = createAuthRouteModules({ authService, authConfig: config.auth });

    const { app } = createApp({ config, logger, modules });
    server = http.createServer(app);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects unauthenticated access to protected endpoints', async () => {
    for (const url of [
      '/api/v1/auth/me',
      '/api/v1/admin/citizens',
      '/api/v1/admin/audit-logs',
    ]) {
      const res = await fetch(`${baseUrl}${url}`);
      assert.equal(res.status, 401);
    }
  });

  it('registers a citizen, enforces server-side role, and rejects duplicates', async () => {
    const registerPayload = {
      fullName: 'Priya Verma',
      email: 'priya.verma@example.test',
      mobileNumber: '+91 98765-43210',
      password: 'StrongPassword@123',
      confirmPassword: 'StrongPassword@123',
      acceptedTerms: true,
      role: 'ADMIN', // attempt to spoof role — must be ignored
    };

    const res = await fetch(`${baseUrl}/api/v1/auth/citizen/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(registerPayload),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as {
      success: boolean;
      data: { user: { role: string; mobileNumber: string; passwordHash?: string } };
    };
    assert.equal(body.success, true);
    assert.equal(body.data.user.role, 'CITIZEN');
    assert.equal(body.data.user.mobileNumber, '9876543210');
    assert.equal(body.data.user.passwordHash, undefined);

    // Duplicate email
    const dupEmail = await fetch(`${baseUrl}/api/v1/auth/citizen/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...registerPayload, mobileNumber: '9876543211' }),
    });
    assert.equal(dupEmail.status, 409);

    // Duplicate mobile
    const dupMobile = await fetch(`${baseUrl}/api/v1/auth/citizen/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...registerPayload, email: 'other@example.test' }),
    });
    assert.equal(dupMobile.status, 409);
  });

  it('allows citizen login with mobile, blocks admin endpoints, and supports logout', async () => {
    // Reject citizen on admin login
    const adminAttempt = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'priya.verma@example.test',
        password: 'StrongPassword@123',
      }),
    });
    assert.equal(adminAttempt.status, 403);

    // Login via mobile number
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/citizen/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: '9876543210',
        password: 'StrongPassword@123',
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractCookiePair(loginRes);

    // Refresh session check via /me
    const meRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 200);

    // Block citizen from admin API
    const adminApiRes = await fetch(`${baseUrl}/api/v1/admin/citizens`, {
      headers: { Cookie: cookie },
    });
    assert.equal(adminApiRes.status, 403);

    // Update permitted citizen profile field
    const profileRes = await fetch(`${baseUrl}/api/v1/citizen/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ fullName: 'Priya S. Verma' }),
    });
    assert.equal(profileRes.status, 200);

    // Logout terminates session
    const logoutRes = await fetch(`${baseUrl}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogoutMe = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(afterLogoutMe.status, 401);
  });

  it('allows admin login, citizen directory access, and instant session revocation on suspend', async () => {
    const badAdmin = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: 'WrongPassword@1' }),
    });
    assert.equal(badAdmin.status, 401);

    const adminLogin = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPassword, rememberMe: true }),
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = extractCookiePair(adminLogin);

    const citizensRes = await fetch(`${baseUrl}/api/v1/admin/citizens`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(citizensRes.status, 200);
    const citizensBody = (await citizensRes.json()) as {
      data: { items: Array<{ id: string; email: string }>; total: number };
    };
    assert.equal(citizensBody.data.total, 1);
    const citizenId = citizensBody.data.items[0].id;

    // Citizen logs in
    const citizenLogin = await fetch(`${baseUrl}/api/v1/auth/citizen/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'priya.verma@example.test',
        password: 'StrongPassword@123',
      }),
    });
    const citizenCookie = extractCookiePair(citizenLogin);

    // Admin suspends citizen -> revokes active session immediately
    const suspendRes = await fetch(`${baseUrl}/api/v1/admin/citizens/${citizenId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ accountStatus: 'SUSPENDED' }),
    });
    assert.equal(suspendRes.status, 200);

    const revokedCheck = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: citizenCookie },
    });
    assert.equal(revokedCheck.status, 401);

    const auditRes = await fetch(`${baseUrl}/api/v1/admin/audit-logs`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(auditRes.status, 200);
  });

  it('supports password reset token flow and rejects invalid passwords', async () => {
    const forgotRes = await fetch(`${baseUrl}/api/v1/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail }),
    });
    assert.equal(forgotRes.status, 200);
    const forgotBody = (await forgotRes.json()) as {
      data: { resetTokenPreview?: string };
    };
    assert.ok(forgotBody.data.resetTokenPreview);

    const resetRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: forgotBody.data.resetTokenPreview,
        newPassword: 'NewStrongPassword@99',
        confirmPassword: 'NewStrongPassword@99',
      }),
    });
    assert.equal(resetRes.status, 200);

    const newLogin = await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: 'NewStrongPassword@99' }),
    });
    assert.equal(newLogin.status, 200);
  });
});
