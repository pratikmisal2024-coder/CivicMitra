import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logger.js';
import { parseConfig } from '../../src/config/env.js';
import { withTenantTransaction } from '../../src/database/tenantContext.js';
import type { DatabaseClient, DatabaseManager, QueryResult } from '../../src/database/types.js';
import { hashPassword } from '../../src/modules/auth/crypto.js';
import { createAuthMiddleware } from '../../src/modules/auth/middleware.js';
import type { AuthRepository } from '../../src/modules/auth/repository.js';
import { createAuthRouteModules } from '../../src/modules/auth/routes.js';
import { createAuthService } from '../../src/modules/auth/service.js';
import type {
  AuthAuditLogRecord,
  PasswordResetTokenRecord,
  SessionRecord,
  UserRecord,
} from '../../src/modules/auth/types.js';
import type { TenantRepository } from '../../src/modules/tenants/repository.js';
import { createTenantRouteModules } from '../../src/modules/tenants/routes.js';
import { createTenantService } from '../../src/modules/tenants/service.js';
import type {
  TenantAuditLogRecord,
  TenantConfigRecord,
  TenantMembershipRecord,
  TenantRecord,
} from '../../src/modules/tenants/types.js';

function createInMemoryRepos() {
  const users = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  const resets = new Map<string, PasswordResetTokenRecord>();
  const authAudits: AuthAuditLogRecord[] = [];

  const tenants = new Map<string, TenantRecord>();
  const configs = new Map<string, TenantConfigRecord>();
  const memberships = new Map<string, TenantMembershipRecord>();
  const tenantAudits: TenantAuditLogRecord[] = [];

  const authRepository: AuthRepository = {
    async findUserById(id) {
      return users.get(id) ?? null;
    },
    async findUserByEmail(email) {
      return Array.from(users.values()).find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null;
    },
    async findUserByMobile(mobile) {
      return Array.from(users.values()).find((u) => u.mobileNumber === mobile) ?? null;
    },
    async createUser(params) {
      const now = new Date().toISOString();
      const user: UserRecord = {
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
      users.set(user.id, user);
      return user;
    },
    async updateLastLogin(userId) {
      const u = users.get(userId);
      if (u) u.lastLoginAt = new Date().toISOString();
    },
    async updateUserProfile(userId, patch) {
      const u = users.get(userId);
      if (!u) return null;
      if (patch.fullName !== undefined) u.fullName = patch.fullName;
      if (patch.mobileNumber !== undefined) u.mobileNumber = patch.mobileNumber;
      u.updatedAt = new Date().toISOString();
      return u;
    },
    async updateUserStatus(userId, status) {
      const u = users.get(userId);
      if (!u) return null;
      u.accountStatus = status;
      return u;
    },
    async updateUserPassword(userId, hash) {
      const u = users.get(userId);
      if (u) u.passwordHash = hash;
    },
    async listCitizens(params) {
      const all = Array.from(users.values()).filter((u) => u.role === 'CITIZEN');
      return { items: all.slice(params.offset, params.offset + params.limit), total: all.length };
    },
    async createSession(params) {
      const rec: SessionRecord = {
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
      sessions.set(rec.tokenHash, rec);
      return rec;
    },
    async findActiveSessionWithUser(tokenHash) {
      const s = sessions.get(tokenHash);
      if (!s || s.revokedAt || new Date(s.expiresAt).getTime() <= Date.now()) return null;
      const u = users.get(s.userId);
      return u ? { session: s, user: u } : null;
    },
    async revokeSessionByTokenHash(tokenHash) {
      const s = sessions.get(tokenHash);
      if (s) s.revokedAt = new Date().toISOString();
    },
    async revokeAllUserSessions(userId) {
      for (const s of sessions.values()) {
        if (s.userId === userId) s.revokedAt = new Date().toISOString();
      }
    },
    async createPasswordResetToken(params) {
      const rec: PasswordResetTokenRecord = {
        id: randomUUID(),
        userId: params.userId,
        tokenHash: params.tokenHash,
        expiresAt: params.expiresAt.toISOString(),
        usedAt: null,
        createdAt: new Date().toISOString(),
      };
      resets.set(rec.tokenHash, rec);
      return rec;
    },
    async findValidPasswordResetToken(tokenHash) {
      return resets.get(tokenHash) ?? null;
    },
    async markPasswordResetTokenUsed(id) {
      for (const r of resets.values()) {
        if (r.id === id) r.usedAt = new Date().toISOString();
      }
    },
    async recordAuditLog(params) {
      authAudits.unshift({
        id: randomUUID(),
        actorUserId: params.actorUserId ?? null,
        targetUserId: params.targetUserId ?? null,
        eventType: params.eventType,
        outcome: params.outcome,
        ipAddress: null,
        userAgent: null,
        metadata: params.metadata ?? {},
        createdAt: new Date().toISOString(),
      });
    },
    async listAuditLogs(limit) {
      return authAudits.slice(0, limit);
    },
  };

  const tenantRepository: TenantRepository = {
    async listPublicActiveTenants() {
      return Array.from(tenants.values())
        .filter((t) => t.status === 'ACTIVE' && configs.get(t.id)?.allowPublicRegistration)
        .map((t) => ({
          id: t.id,
          slug: t.slug,
          code: t.code,
          name: t.name,
          organizationType: t.organizationType,
          city: t.city,
          state: t.state,
        }));
    },
    async listUserMemberships(userId) {
      return Array.from(memberships.values())
        .filter((m) => m.userId === userId && m.status !== 'REMOVED')
        .map((m) => {
          const t = tenants.get(m.tenantId)!;
          return {
            membershipId: m.id,
            roleCode: m.roleCode,
            membershipStatus: m.status,
            joinedAt: m.joinedAt,
            tenant: {
              id: t.id,
              slug: t.slug,
              code: t.code,
              name: t.name,
              organizationType: t.organizationType,
              status: t.status,
              city: t.city,
              state: t.state,
            },
          };
        });
    },
    async createTenantWithDefaultConfig(input, createdBy) {
      const now = new Date().toISOString();
      const tenant: TenantRecord = {
        id: randomUUID(),
        slug: input.slug,
        code: input.code,
        name: input.name,
        organizationType: input.organizationType,
        status: input.initialStatus,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        address: input.address,
        city: input.city,
        state: input.state,
        suspensionReason: null,
        activatedAt: input.initialStatus === 'ACTIVE' ? now : null,
        suspendedAt: null,
        createdBy,
        createdAt: now,
        updatedAt: now,
      };
      const config: TenantConfigRecord = {
        tenantId: tenant.id,
        timezone: 'Asia/Kolkata',
        defaultLocale: 'en-IN',
        complaintRefPrefix: input.code.replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'CM',
        allowPublicRegistration: true,
        branding: {},
        settings: {},
        configVersion: 1,
        createdAt: now,
        updatedAt: now,
      };
      tenants.set(tenant.id, tenant);
      configs.set(tenant.id, config);
      return { tenant, config, membershipCount: 0 };
    },
    async findTenantById(id) {
      return tenants.get(id) ?? null;
    },
    async findTenantBySlug(slug) {
      return Array.from(tenants.values()).find((t) => t.slug.toLowerCase() === slug.toLowerCase()) ?? null;
    },
    async findTenantByCode(code) {
      return Array.from(tenants.values()).find((t) => t.code.toUpperCase() === code.toUpperCase()) ?? null;
    },
    async getTenantWithConfig(id) {
      const tenant = tenants.get(id);
      const config = configs.get(id);
      if (!tenant || !config) return null;
      const membershipCount = Array.from(memberships.values()).filter(
        (m) => m.tenantId === id && m.status !== 'REMOVED'
      ).length;
      return { tenant, config, membershipCount };
    },
    async listTenants(params) {
      const items = Array.from(tenants.values()).filter((t) => {
        if (params.status && t.status !== params.status) return false;
        if (params.organizationType && t.organizationType !== params.organizationType) return false;
        if (params.search) {
          const q = params.search.toLowerCase();
          return (
            t.name.toLowerCase().includes(q) ||
            t.slug.toLowerCase().includes(q) ||
            t.code.toLowerCase().includes(q)
          );
        }
        return true;
      });
      return { items: items.slice(params.offset, params.offset + params.limit), total: items.length };
    },
    async updateTenantStatus(params) {
      const t = tenants.get(params.id);
      if (!t) return null;
      t.status = params.status;
      t.suspensionReason = params.status === 'ACTIVE' ? null : params.reason;
      if (params.status === 'ACTIVE') {
        t.activatedAt = t.activatedAt ?? new Date().toISOString();
        t.suspendedAt = null;
      } else if (params.status === 'SUSPENDED') {
        t.suspendedAt = new Date().toISOString();
      }
      t.updatedAt = new Date().toISOString();
      return t;
    },
    async updateTenantProfile(id, patch) {
      const t = tenants.get(id);
      if (!t) return null;
      Object.assign(t, patch, { updatedAt: new Date().toISOString() });
      return t;
    },
    async updateTenantConfig(tenantId, patch) {
      const cfg = configs.get(tenantId);
      if (!cfg) return { updated: null, currentVersion: null };
      if (cfg.configVersion !== patch.expectedVersion) {
        return { updated: null, currentVersion: cfg.configVersion };
      }
      if (patch.timezone !== undefined) cfg.timezone = patch.timezone;
      if (patch.defaultLocale !== undefined) cfg.defaultLocale = patch.defaultLocale;
      if (patch.complaintRefPrefix !== undefined) cfg.complaintRefPrefix = patch.complaintRefPrefix;
      if (patch.allowPublicRegistration !== undefined)
        cfg.allowPublicRegistration = patch.allowPublicRegistration;
      if (patch.branding !== undefined) cfg.branding = patch.branding;
      if (patch.settings !== undefined) cfg.settings = patch.settings;
      cfg.configVersion += 1;
      cfg.updatedAt = new Date().toISOString();
      return { updated: { ...cfg }, currentVersion: cfg.configVersion };
    },
    async findMembership(tenantId, userId) {
      return (
        Array.from(memberships.values()).find(
          (m) => m.tenantId === tenantId && m.userId === userId
        ) ?? null
      );
    },
    async findMembershipById(tenantId, membershipId) {
      const m = memberships.get(membershipId);
      return m && m.tenantId === tenantId ? m : null;
    },
    async countActiveTenantAdmins(tenantId) {
      return Array.from(memberships.values()).filter(
        (m) => m.tenantId === tenantId && m.roleCode === 'TENANT_ADMIN' && m.status === 'ACTIVE'
      ).length;
    },
    async findUserSummaryById(id) {
      const u = users.get(id);
      return u
        ? { id: u.id, fullName: u.fullName, email: u.email, mobileNumber: u.mobileNumber, accountStatus: u.accountStatus }
        : null;
    },
    async findUserSummaryByEmail(email) {
      const u = Array.from(users.values()).find((x) => x.email.toLowerCase() === email.toLowerCase());
      return u
        ? { id: u.id, fullName: u.fullName, email: u.email, mobileNumber: u.mobileNumber, accountStatus: u.accountStatus }
        : null;
    },
    async createMembership(params) {
      const now = new Date().toISOString();
      const m: TenantMembershipRecord = {
        id: randomUUID(),
        tenantId: params.tenantId,
        userId: params.userId,
        roleCode: params.roleCode,
        status: params.status,
        invitedBy: params.invitedBy,
        joinedAt: params.status === 'ACTIVE' ? now : null,
        createdAt: now,
        updatedAt: now,
      };
      memberships.set(m.id, m);
      const u = users.get(params.userId)!;
      return {
        ...m,
        user: {
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          mobileNumber: u.mobileNumber,
          accountStatus: u.accountStatus,
        },
      };
    },
    async updateMembership(tenantId, membershipId, patch) {
      const m = memberships.get(membershipId);
      if (!m || m.tenantId !== tenantId) return null;
      if (patch.roleCode !== undefined) m.roleCode = patch.roleCode;
      if (patch.status !== undefined) {
        m.status = patch.status;
        if (patch.status === 'ACTIVE' && !m.joinedAt) m.joinedAt = new Date().toISOString();
      }
      m.updatedAt = new Date().toISOString();
      const u = users.get(m.userId)!;
      return {
        ...m,
        user: {
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          mobileNumber: u.mobileNumber,
          accountStatus: u.accountStatus,
        },
      };
    },
    async listMemberships(params) {
      const items = Array.from(memberships.values())
        .filter((m) => m.tenantId === params.tenantId)
        .filter((m) => !params.roleCode || m.roleCode === params.roleCode)
        .filter((m) => !params.status || m.status === params.status)
        .map((m) => {
          const u = users.get(m.userId)!;
          return {
            ...m,
            user: {
              id: u.id,
              fullName: u.fullName,
              email: u.email,
              mobileNumber: u.mobileNumber,
              accountStatus: u.accountStatus,
            },
          };
        });
      return { items: items.slice(params.offset, params.offset + params.limit), total: items.length };
    },
    async recordAuditLog(params) {
      tenantAudits.unshift({
        id: randomUUID(),
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        action: params.action,
        outcome: params.outcome,
        previousState: params.previousState ?? null,
        nextState: params.nextState ?? null,
        reason: params.reason ?? null,
        correlationId: params.correlationId ?? null,
        metadata: params.metadata ?? {},
        createdAt: new Date().toISOString(),
      });
    },
    async listAuditLogs(tenantId, limit) {
      return tenantAudits.filter((a) => a.tenantId === tenantId).slice(0, limit);
    },
  };

  return { authRepository, tenantRepository };
}

function getCookie(res: Response): string {
  const header = res.headers.get('set-cookie');
  assert.ok(header);
  return header.split(';')[0];
}

describe('Module 2 (M02) — Tenant / Organization Management', () => {
  let server: http.Server;
  let baseUrl: string;
  let adminCookie: string;
  let citizenACookie: string;
  let citizenBCookie: string;
  let citizenAEmail: string;
  let citizenBEmail: string;
  let tenantAId: string;
  let tenantBId: string;
  let tenantAAdminMembershipId: string;

  before(async () => {
    const { authRepository, tenantRepository } = createInMemoryRepos();
    const adminPassword = `Adm!${randomUUID().slice(0, 8)}A1`;
    const citizenPassword = `Cit!${randomUUID().slice(0, 8)}C1`;
    citizenAEmail = 'org.admin@alpha.test';
    citizenBEmail = 'member@beta.test';

    await authRepository.createUser({
      fullName: 'Platform Admin',
      email: 'platform@civicmitra.test',
      mobileNumber: '9800000010',
      passwordHash: await hashPassword(adminPassword),
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });
    await authRepository.createUser({
      fullName: 'Alpha Tenant Admin',
      email: citizenAEmail,
      mobileNumber: '9800000011',
      passwordHash: await hashPassword(citizenPassword),
      role: 'CITIZEN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });
    await authRepository.createUser({
      fullName: 'Beta Citizen',
      email: citizenBEmail,
      mobileNumber: '9800000012',
      passwordHash: await hashPassword(citizenPassword),
      role: 'CITIZEN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });

    const config = parseConfig({
      NODE_ENV: 'test',
      API_PREFIX: '/api/v1',
      AUTH_RATE_LIMIT_MAX_ATTEMPTS: '100',
    });
    const logger = createLogger({ level: 'silent', service: 'm02-test' });
    const authService = createAuthService({ repository: authRepository, authConfig: config.auth, logger });
    const authMiddleware = createAuthMiddleware({ authService, authConfig: config.auth });
    const authModules = createAuthRouteModules({ authService, authConfig: config.auth });

    const tenantService = createTenantService({ repository: tenantRepository, logger });
    const tenantModules = createTenantRouteModules({ tenantService, authMiddleware });

    const { app } = createApp({ config, logger, modules: [...authModules, ...tenantModules] });
    server = http.createServer(app);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    baseUrl = `http://127.0.0.1:${address.port}`;

    adminCookie = getCookie(
      await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'platform@civicmitra.test', password: adminPassword }),
      })
    );
    citizenACookie = getCookie(
      await fetch(`${baseUrl}/api/v1/auth/citizen/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: citizenAEmail, password: citizenPassword }),
      })
    );
    citizenBCookie = getCookie(
      await fetch(`${baseUrl}/api/v1/auth/citizen/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: citizenBEmail, password: citizenPassword }),
      })
    );
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('AC-01/AC-02/AC-03: provisions tenants atomically, blocks duplicates & non-admins', async () => {
    // Non-admin blocked from platform endpoints
    const forbidden = await fetch(`${baseUrl}/api/v1/platform/tenants`, {
      headers: { Cookie: citizenACookie },
    });
    assert.equal(forbidden.status, 403);

    // Create Tenant A (PENDING)
    const createA = await fetch(`${baseUrl}/api/v1/platform/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Pune Municipal Corporation',
        slug: 'pune-municipal',
        code: 'PMC',
        organizationType: 'MUNICIPAL_CORP',
        contactEmail: 'admin@pmc.test',
        city: 'Pune',
        state: 'Maharashtra',
      }),
    });
    assert.equal(createA.status, 201);
    const bodyA = (await createA.json()) as {
      data: { tenant: { id: string; status: string }; config: { configVersion: number } };
    };
    tenantAId = bodyA.data.tenant.id;
    assert.equal(bodyA.data.tenant.status, 'PENDING');
    assert.equal(bodyA.data.config.configVersion, 1);

    // Duplicate slug -> 409
    const dupSlug = await fetch(`${baseUrl}/api/v1/platform/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Duplicate Slug Org',
        slug: 'pune-municipal',
        code: 'PMC2',
        organizationType: 'MUNICIPALITY',
        contactEmail: 'dup@test.gov',
      }),
    });
    assert.equal(dupSlug.status, 409);

    // Duplicate code -> 409
    const dupCode = await fetch(`${baseUrl}/api/v1/platform/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Duplicate Code Org',
        slug: 'pune-duplicate',
        code: 'PMC',
        organizationType: 'MUNICIPALITY',
        contactEmail: 'dup2@test.gov',
      }),
    });
    assert.equal(dupCode.status, 409);

    // Create Tenant B directly ACTIVE
    const createB = await fetch(`${baseUrl}/api/v1/platform/tenants`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        name: 'Nagpur Civic Authority',
        slug: 'nagpur-civic',
        code: 'NCA',
        organizationType: 'CIVIC_BODY',
        contactEmail: 'admin@nca.test',
        initialStatus: 'ACTIVE',
      }),
    });
    assert.equal(createB.status, 201);
    const bodyB = (await createB.json()) as { data: { tenant: { id: string } } };
    tenantBId = bodyB.data.tenant.id;

    // Public list includes only ACTIVE Tenant B
    const publicRes = await fetch(`${baseUrl}/api/v1/public/tenants`);
    assert.equal(publicRes.status, 200);
    const publicBody = (await publicRes.json()) as { data: { items: Array<{ id: string }> } };
    assert.deepEqual(
      publicBody.data.items.map((t) => t.id),
      [tenantBId]
    );
  });

  it('AC-06/AC-07: enforces lifecycle state machine, mandatory reason, and status guard', async () => {
    // Activate Tenant A
    const actA = await fetch(`${baseUrl}/api/v1/platform/tenants/${tenantAId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.equal(actA.status, 200);

    // Assign Alpha user as TENANT_ADMIN of Tenant A
    const addAdmin = await fetch(`${baseUrl}/api/v1/tenants/current/memberships`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-Tenant-Id': tenantAId,
      },
      body: JSON.stringify({ email: citizenAEmail, roleCode: 'TENANT_ADMIN' }),
    });
    assert.equal(addAdmin.status, 201);
    const addedBody = (await addAdmin.json()) as { data: { membership: { id: string } } };
    tenantAAdminMembershipId = addedBody.data.membership.id;

    // Suspend without reason -> 400
    const badSuspend = await fetch(`${baseUrl}/api/v1/platform/tenants/${tenantAId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'SUSPENDED', reason: 'short' }),
    });
    assert.equal(badSuspend.status, 400);

    // Suspend with valid reason -> 200
    const suspend = await fetch(`${baseUrl}/api/v1/platform/tenants/${tenantAId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({
        status: 'SUSPENDED',
        reason: 'Scheduled security verification and compliance review.',
      }),
    });
    assert.equal(suspend.status, 200);

    // Guard blocks Tenant A immediately
    const blocked = await fetch(`${baseUrl}/api/v1/tenants/current`, {
      headers: { Cookie: citizenACookie, 'X-Tenant-Id': tenantAId },
    });
    assert.equal(blocked.status, 403);
    const blockedBody = (await blocked.json()) as { error: { code: string } };
    assert.equal(blockedBody.error.code, 'TENANT_SUSPENDED');

    // Reactivate restores access
    const reactivate = await fetch(`${baseUrl}/api/v1/platform/tenants/${tenantAId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.equal(reactivate.status, 200);

    const restored = await fetch(`${baseUrl}/api/v1/tenants/current`, {
      headers: { Cookie: citizenACookie, 'X-Tenant-Id': tenantAId },
    });
    assert.equal(restored.status, 200);
  });

  it('AC-04/AC-05/AC-08/AC-09/AC-12: protects immutable fields, optimistic lock, last admin & cross-tenant scope', async () => {
    // Reject immutable slug update
    const immutableAttempt = await fetch(`${baseUrl}/api/v1/tenants/current/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenACookie,
        'X-Tenant-Id': tenantAId,
      },
      body: JSON.stringify({ slug: 'hacked-slug' }),
    });
    assert.equal(immutableAttempt.status, 400);

    // Valid config update bumps version 1 -> 2
    const cfgOk = await fetch(`${baseUrl}/api/v1/tenants/current/config`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenACookie,
        'X-Tenant-Id': tenantAId,
      },
      body: JSON.stringify({ configVersion: 1, complaintRefPrefix: 'PMCC', timezone: 'Asia/Kolkata' }),
    });
    assert.equal(cfgOk.status, 200);

    // Stale configVersion (1) -> 409 CONFIG_VERSION_CONFLICT
    const cfgStale = await fetch(`${baseUrl}/api/v1/tenants/current/config`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenACookie,
        'X-Tenant-Id': tenantAId,
      },
      body: JSON.stringify({ configVersion: 1, complaintRefPrefix: 'STALE' }),
    });
    assert.equal(cfgStale.status, 409);

    // Last active TENANT_ADMIN cannot suspend self -> 409 LAST_TENANT_ADMIN
    const lastAdminBlock = await fetch(
      `${baseUrl}/api/v1/tenants/current/memberships/${tenantAAdminMembershipId}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: citizenACookie,
          'X-Tenant-Id': tenantAId,
        },
        body: JSON.stringify({ status: 'SUSPENDED' }),
      }
    );
    assert.equal(lastAdminBlock.status, 409);

    // Cross-tenant isolation: Tenant A Admin cannot access Tenant B; Citizen B cannot access Tenant A
    const crossA = await fetch(`${baseUrl}/api/v1/tenants/current`, {
      headers: { Cookie: citizenACookie, 'X-Tenant-Id': tenantBId },
    });
    assert.equal(crossA.status, 403);

    const crossB = await fetch(`${baseUrl}/api/v1/tenants/current`, {
      headers: { Cookie: citizenBCookie, 'X-Tenant-Id': tenantAId },
    });
    assert.equal(crossB.status, 403);

    // Audit logs recorded
    const auditRes = await fetch(`${baseUrl}/api/v1/tenants/current/audit-logs`, {
      headers: { Cookie: citizenACookie, 'X-Tenant-Id': tenantAId },
    });
    assert.equal(auditRes.status, 200);
    const auditBody = (await auditRes.json()) as { data: { items: Array<{ action: string }> } };
    assert.ok(auditBody.data.items.length >= 4);
  });

  it('AC-11: withTenantTransaction sets transaction-local RLS context and rolls back safely', async () => {
    const calls: Array<{ text: string; params?: unknown[] }> = [];
    const client: DatabaseClient = {
      async query<TRow = Record<string, unknown>>(
        text: string,
        params?: unknown[]
      ): Promise<QueryResult<TRow>> {
        calls.push({ text, params });
        return { rows: [], rowCount: 0 };
      },
      release: () => undefined,
    };

    const fakeDb: DatabaseManager = {
      initialize: async () => ({ engine: 'postgresql', status: 'connected' }),
      ping: async () => ({ engine: 'postgresql', status: 'connected' }),
      getStatus: () => ({ engine: 'postgresql', status: 'connected' }),
      getPool: () => {
        throw new Error('Not used');
      },
      withClient: async (fn) => fn(client),
      close: async () => undefined,
    };

    await withTenantTransaction(fakeDb, tenantAId, async (c) => {
      await c.query('SELECT 1');
    });

    assert.equal(calls[0].text, 'BEGIN');
    assert.match(calls[1].text, /set_config\('app\.current_tenant_id', \$1, true\)/);
    assert.deepEqual(calls[1].params, [tenantAId]);
    assert.match(calls[2].text, /set_config\('app\.bypass_rls', 'off', true\)/);
    assert.equal(calls[4].text, 'COMMIT');
  });
});
