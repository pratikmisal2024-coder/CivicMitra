import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/common/logger.js';
import { parseConfig } from '../../src/config/env.js';
import { hashPassword } from '../../src/modules/auth/crypto.js';
import { createAuthMiddleware } from '../../src/modules/auth/middleware.js';
import type { AuthRepository } from '../../src/modules/auth/repository.js';
import { createAuthRouteModules } from '../../src/modules/auth/routes.js';
import { createAuthService } from '../../src/modules/auth/service.js';
import type { SessionRecord, UserRecord } from '../../src/modules/auth/types.js';
import { PERMISSION_CATALOG, SYSTEM_ROLE_DEFINITIONS } from '../../src/modules/rbac/catalog.js';
import {
  canAssignComplaint,
  canReadComplaint,
  canUpdateComplaintStatus,
} from '../../src/modules/rbac/policies.js';
import type { RbacRepository } from '../../src/modules/rbac/repository.js';
import { createRbacRouteModules } from '../../src/modules/rbac/routes.js';
import { createRbacService } from '../../src/modules/rbac/service.js';
import type {
  EffectiveAccess,
  RbacAuditLogRecord,
  RoleWithPermissions,
  TenantInvitationRecord,
  TenantUserStatus,
} from '../../src/modules/rbac/types.js';
import { createTenantMiddleware } from '../../src/modules/tenants/middleware.js';
import type { TenantRepository } from '../../src/modules/tenants/repository.js';
import { createTenantService } from '../../src/modules/tenants/service.js';
import type { TenantMembershipRecord, TenantRecord } from '../../src/modules/tenants/types.js';

function createInMemoryStack() {
  const users = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  const tenants = new Map<string, TenantRecord>();
  const memberships = new Map<string, TenantMembershipRecord>();
  const roles = new Map<string, RoleWithPermissions>();
  const membershipRoles = new Map<string, Set<string>>();
  const membershipScopes = new Map<string, string[]>();
  const invitations = new Map<string, TenantInvitationRecord>();
  const rbacAudits: RbacAuditLogRecord[] = [];
  const platformOperators = new Set<string>();

  // Seed 4 system roles matching migration 003
  for (const def of SYSTEM_ROLE_DEFINITIONS) {
    const id = randomUUID();
    const now = new Date().toISOString();
    roles.set(id, {
      id,
      tenantId: null,
      key: def.key,
      name: def.name,
      description: def.description,
      isSystem: true,
      status: 'ACTIVE',
      createdBy: null,
      createdAt: now,
      updatedAt: now,
      permissions: [...def.permissions],
    });
  }

  const getSystemRoleId = (key: string): string => {
    const found = Array.from(roles.values()).find((r) => r.isSystem && r.key === key);
    if (!found) throw new Error(`Missing system role ${key}`);
    return found.id;
  };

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
    async updateLastLogin() {},
    async updateUserProfile() {
      return null;
    },
    async updateUserStatus() {
      return null;
    },
    async updateUserPassword() {},
    async listCitizens() {
      return { items: [], total: 0 };
    },
    async createSession(params) {
      const rec: SessionRecord = {
        id: randomUUID(),
        userId: params.userId,
        tokenHash: params.tokenHash,
        rememberMe: params.rememberMe,
        ipAddress: null,
        userAgent: null,
        expiresAt: params.expiresAt.toISOString(),
        revokedAt: null,
        createdAt: new Date().toISOString(),
      };
      sessions.set(rec.tokenHash, rec);
      return rec;
    },
    async findActiveSessionWithUser(tokenHash) {
      const s = sessions.get(tokenHash);
      if (!s || s.revokedAt) return null;
      const u = users.get(s.userId);
      return u ? { session: s, user: u } : null;
    },
    async revokeSessionByTokenHash(hash) {
      const s = sessions.get(hash);
      if (s) s.revokedAt = new Date().toISOString();
    },
    async revokeAllUserSessions() {},
    async createPasswordResetToken() {
      throw new Error('unused');
    },
    async findValidPasswordResetToken() {
      return null;
    },
    async markPasswordResetTokenUsed() {},
    async recordAuditLog() {},
    async listAuditLogs() {
      return [];
    },
  };

  const tenantRepository = {
    async listPublicActiveTenants() {
      return [];
    },
    async listUserMemberships(userId: string) {
      return Array.from(memberships.values())
        .filter((m) => m.userId === userId)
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
    async findTenantById(id: string) {
      return tenants.get(id) ?? null;
    },
    async findMembership(tenantId: string, userId: string) {
      return (
        Array.from(memberships.values()).find(
          (m) => m.tenantId === tenantId && m.userId === userId
        ) ?? null
      );
    },
  } as unknown as TenantRepository;

  const rbacRepository: RbacRepository = {
    async isPlatformOperator(userId) {
      return platformOperators.has(userId);
    },
    async listPermissions() {
      return [...PERMISSION_CATALOG];
    },
    async listRoles(tenantId) {
      return Array.from(roles.values()).filter((r) => r.tenantId === null || r.tenantId === tenantId);
    },
    async findRoleById(tenantId, roleId) {
      const r = roles.get(roleId);
      if (!r || (r.tenantId !== null && r.tenantId !== tenantId)) return null;
      return { ...r, permissions: [...r.permissions] };
    },
    async findTenantRoleByKey(tenantId, key) {
      return (
        Array.from(roles.values()).find(
          (r) => r.key === key && (r.tenantId === null || r.tenantId === tenantId)
        ) ?? null
      );
    },
    async createRole(params) {
      const now = new Date().toISOString();
      const role: RoleWithPermissions = {
        id: randomUUID(),
        tenantId: params.tenantId,
        key: params.key,
        name: params.name,
        description: params.description,
        isSystem: false,
        status: 'ACTIVE',
        createdBy: params.createdBy,
        createdAt: now,
        updatedAt: now,
        permissions: [...params.permissions].sort(),
      };
      roles.set(role.id, role);
      return role;
    },
    async updateRole(params) {
      const r = roles.get(params.roleId);
      if (!r || r.tenantId !== params.tenantId || r.isSystem) return null;
      if (params.name !== undefined) r.name = params.name;
      if (params.description !== undefined) r.description = params.description;
      if (params.status !== undefined) r.status = params.status;
      if (params.permissions !== undefined) r.permissions = [...params.permissions].sort();
      r.updatedAt = new Date().toISOString();
      return { ...r, permissions: [...r.permissions] };
    },
    async getMembershipRoles(tenantId, membershipId) {
      const set = membershipRoles.get(`${tenantId}:${membershipId}`);
      if (!set) return [];
      return Array.from(set)
        .map((id) => roles.get(id))
        .filter((r): r is RoleWithPermissions => Boolean(r && r.status === 'ACTIVE'));
    },
    async getMembershipDepartmentScopes(tenantId, membershipId) {
      return membershipScopes.get(`${tenantId}:${membershipId}`) ?? [];
    },
    async replaceMembershipRolesAndScopes(params) {
      membershipRoles.set(`${params.tenantId}:${params.membershipId}`, new Set(params.roleIds));
      if (params.departmentScopeIds !== undefined) {
        membershipScopes.set(`${params.tenantId}:${params.membershipId}`, [...params.departmentScopeIds]);
      }
    },
    async countActiveTenantAdmins(tenantId) {
      let count = 0;
      for (const m of memberships.values()) {
        if (m.tenantId !== tenantId || m.status !== 'ACTIVE') continue;
        const set = membershipRoles.get(`${tenantId}:${m.id}`);
        if (!set) continue;
        for (const rId of set) {
          if (roles.get(rId)?.key === 'TENANT_ADMIN' && roles.get(rId)?.status === 'ACTIVE') {
            count += 1;
            break;
          }
        }
      }
      return count;
    },
    async findMembershipAccess(tenantId, membershipId) {
      const m = memberships.get(membershipId);
      if (!m || m.tenantId !== tenantId) return null;
      const u = users.get(m.userId)!;
      const assigned = await this.getMembershipRoles(tenantId, membershipId);
      return {
        membershipId: m.id,
        tenantId: m.tenantId,
        userId: u.id,
        fullName: u.fullName,
        email: u.email,
        mobileNumber: u.mobileNumber,
        accountStatus: u.accountStatus,
        membershipStatus: m.status,
        roles: assigned.map((r) => ({ id: r.id, key: r.key, name: r.name, isSystem: r.isSystem })),
        departmentScopeIds: membershipScopes.get(`${tenantId}:${membershipId}`) ?? [],
        joinedAt: m.joinedAt,
        createdAt: m.createdAt,
      };
    },
    async listTenantUsers(params) {
      const items = [];
      for (const m of memberships.values()) {
        if (m.tenantId !== params.tenantId) continue;
        if (params.status && m.status !== params.status) continue;
        const access = await this.findMembershipAccess(params.tenantId, m.id);
        if (access) items.push(access);
      }
      return { items: items.slice(params.offset, params.offset + params.limit), total: items.length };
    },
    async updateTenantUserStatus(tenantId, membershipId, status: TenantUserStatus) {
      const m = memberships.get(membershipId);
      if (!m || m.tenantId !== tenantId) return null;
      m.status = status;
      return this.findMembershipAccess(tenantId, membershipId);
    },
    async findPendingInvitationByEmail(tenantId, email) {
      return (
        Array.from(invitations.values()).find(
          (i) => i.tenantId === tenantId && i.email.toLowerCase() === email.toLowerCase() && i.status === 'PENDING'
        ) ?? null
      );
    },
    async findInvitationByTokenHash(tokenHash) {
      return Array.from(invitations.values()).find((i) => i.tokenHash === tokenHash) ?? null;
    },
    async findInvitationById(tenantId, id) {
      const i = invitations.get(id);
      return i && i.tenantId === tenantId ? i : null;
    },
    async listInvitations(params) {
      return Array.from(invitations.values()).filter(
        (i) => i.tenantId === params.tenantId && (!params.status || i.status === params.status)
      );
    },
    async createInvitation(params) {
      const now = new Date().toISOString();
      const rec: TenantInvitationRecord = {
        id: randomUUID(),
        tenantId: params.tenantId,
        email: params.email,
        tokenHash: params.tokenHash,
        roleIds: params.roleIds,
        departmentIds: params.departmentIds,
        status: 'PENDING',
        invitedBy: params.invitedBy,
        acceptedBy: null,
        expiresAt: params.expiresAt.toISOString(),
        acceptedAt: null,
        revokedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      invitations.set(rec.id, rec);
      return rec;
    },
    async revokeInvitation(tenantId, id) {
      const rec = invitations.get(id);
      if (!rec || rec.tenantId !== tenantId || rec.status !== 'PENDING') return null;
      rec.status = 'REVOKED';
      rec.revokedAt = new Date().toISOString();
      return rec;
    },
    async acceptInvitationAtomic(params) {
      const inv = invitations.get(params.invitation.id);
      if (!inv || inv.status !== 'PENDING') throw new Error('INVITATION_RACE_CONFLICT');
      inv.status = 'ACCEPTED';
      inv.acceptedAt = new Date().toISOString();
      let userId = params.existingUserId;
      if (!userId && params.newUser) {
        const u = await authRepository.createUser({
          fullName: params.newUser.fullName,
          email: inv.email,
          mobileNumber: params.newUser.mobileNumber,
          passwordHash: params.newUser.passwordHash,
          role: 'OPERATOR',
          accountStatus: 'ACTIVE',
          emailVerified: true,
        });
        userId = u.id;
      }
      inv.acceptedBy = userId!;
      const now = new Date().toISOString();
      const m: TenantMembershipRecord = {
        id: randomUUID(),
        tenantId: inv.tenantId,
        userId: userId!,
        roleCode: 'STAFF',
        status: 'ACTIVE',
        invitedBy: inv.invitedBy,
        joinedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      memberships.set(m.id, m);
      membershipRoles.set(`${inv.tenantId}:${m.id}`, new Set(inv.roleIds));
      membershipScopes.set(`${inv.tenantId}:${m.id}`, [...inv.departmentIds]);
      return { userId: userId!, membershipId: m.id };
    },
    async findUserByEmail(email) {
      const u = await authRepository.findUserByEmail(email);
      return u ? { id: u.id, email: u.email } : null;
    },
    async findUserByMobile(mobile) {
      const u = await authRepository.findUserByMobile(mobile);
      return u ? { id: u.id } : null;
    },
    async recordAuditLog(params) {
      rbacAudits.unshift({
        id: randomUUID(),
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        targetUserId: params.targetUserId ?? null,
        action: params.action,
        outcome: params.outcome,
        beforeJson: params.beforeJson ?? null,
        afterJson: params.afterJson ?? null,
        correlationId: params.correlationId ?? null,
        createdAt: new Date().toISOString(),
      });
    },
    async listAuditLogs(tenantId, limit) {
      return rbacAudits.filter((a) => a.tenantId === tenantId).slice(0, limit);
    },
  };

  return {
    users,
    tenants,
    memberships,
    membershipRoles,
    platformOperators,
    getSystemRoleId,
    authRepository,
    tenantRepository,
    rbacRepository,
  };
}

function getCookie(res: Response): string {
  const h = res.headers.get('set-cookie');
  assert.ok(h);
  return h.split(';')[0];
}

describe('Module 3 (M03) — User, Role & Permission Management', () => {
  let server: http.Server;
  let baseUrl: string;
  let tenantId: string;
  let tenantAdminCookie: string;
  let tenantAdminMembershipId: string;
  let supervisorCookie: string;
  let platformCookie: string;
  let staffRoleId: string;
  let tenantAdminRoleId: string;
  let deptRoadsId: string;

  before(async () => {
    const stack = createInMemoryStack();
    const now = new Date().toISOString();
    tenantId = randomUUID();
    deptRoadsId = randomUUID();
    staffRoleId = stack.getSystemRoleId('STAFF');
    tenantAdminRoleId = stack.getSystemRoleId('TENANT_ADMIN');
    const supervisorRoleId = stack.getSystemRoleId('SUPERVISOR');

    stack.tenants.set(tenantId, {
      id: tenantId,
      slug: 'pune-m03',
      code: 'PM03',
      name: 'Pune M03 Test Org',
      organizationType: 'MUNICIPAL_CORP',
      status: 'ACTIVE',
      contactEmail: 'admin@pune.test',
      contactPhone: null,
      address: null,
      city: 'Pune',
      state: 'Maharashtra',
      suspensionReason: null,
      activatedAt: now,
      suspendedAt: null,
      createdBy: null,
      createdAt: now,
      updatedAt: now,
    });

    const pw = `Pass!${randomUUID().slice(0, 8)}A1`;
    const platformAdmin = await stack.authRepository.createUser({
      fullName: 'Platform Op',
      email: 'plat@civic.test',
      mobileNumber: '9800001001',
      passwordHash: await hashPassword(pw),
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
    });
    stack.platformOperators.add(platformAdmin.id);

    const tenantAdmin = await stack.authRepository.createUser({
      fullName: 'Tenant Admin',
      email: 'ta@pune.test',
      mobileNumber: '9800001002',
      passwordHash: await hashPassword(pw),
      role: 'CITIZEN',
      accountStatus: 'ACTIVE',
    });
    tenantAdminMembershipId = randomUUID();
    stack.memberships.set(tenantAdminMembershipId, {
      id: tenantAdminMembershipId,
      tenantId,
      userId: tenantAdmin.id,
      roleCode: 'TENANT_ADMIN',
      status: 'ACTIVE',
      invitedBy: null,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    stack.membershipRoles.set(`${tenantId}:${tenantAdminMembershipId}`, new Set([tenantAdminRoleId]));

    const supervisor = await stack.authRepository.createUser({
      fullName: 'Dept Supervisor',
      email: 'sup@pune.test',
      mobileNumber: '9800001003',
      passwordHash: await hashPassword(pw),
      role: 'CITIZEN',
      accountStatus: 'ACTIVE',
    });
    const supMid = randomUUID();
    stack.memberships.set(supMid, {
      id: supMid,
      tenantId,
      userId: supervisor.id,
      roleCode: 'SUPERVISOR',
      status: 'ACTIVE',
      invitedBy: null,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    stack.membershipRoles.set(`${tenantId}:${supMid}`, new Set([supervisorRoleId]));

    const config = parseConfig({
      NODE_ENV: 'test',
      API_PREFIX: '/api/v1',
      AUTH_RATE_LIMIT_MAX_ATTEMPTS: '100',
    });
    const logger = createLogger({ level: 'silent', service: 'm03-test' });
    const authService = createAuthService({
      repository: stack.authRepository,
      authConfig: config.auth,
      logger,
    });
    const authMiddleware = createAuthMiddleware({ authService, authConfig: config.auth });
    const authModules = createAuthRouteModules({ authService, authConfig: config.auth });

    const tenantService = createTenantService({ repository: stack.tenantRepository, logger });
    const tenantMiddleware = createTenantMiddleware(tenantService);

    const rbacService = createRbacService({
      repository: stack.rbacRepository,
      logger,
      exposeInviteTokenInDev: true,
    });
    const rbacModules = createRbacRouteModules({
      rbacService,
      authMiddleware,
      tenantMiddleware,
    });

    const { app } = createApp({ config, logger, modules: [...authModules, ...rbacModules] });
    server = http.createServer(app);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    platformCookie = getCookie(
      await fetch(`${baseUrl}/api/v1/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'plat@civic.test', password: pw }),
      })
    );
    tenantAdminCookie = getCookie(
      await fetch(`${baseUrl}/api/v1/auth/citizen/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ta@pune.test', password: pw }),
      })
    );
    supervisorCookie = getCookie(
      await fetch(`${baseUrl}/api/v1/auth/citizen/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'sup@pune.test', password: pw }),
      })
    );
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('lists platform permission catalog for platform operator and rejects tenant users', async () => {
    const ok = await fetch(`${baseUrl}/api/v1/platform/permissions`, {
      headers: { Cookie: platformCookie },
    });
    assert.equal(ok.status, 200);
    const body = (await ok.json()) as { data: { items: Array<{ key: string }> } };
    assert.equal(body.data.items.length, 15);

    const denied = await fetch(`${baseUrl}/api/v1/platform/permissions`, {
      headers: { Cookie: tenantAdminCookie },
    });
    assert.equal(denied.status, 403);
  });

  it('creates custom roles, protects system roles, and rejects platform:* keys', async () => {
    // Reject platform permission key inside tenant role
    const badKey = await fetch(`${baseUrl}/api/v1/tenants/current/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: tenantAdminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        key: 'BAD_ROLE',
        name: 'Bad Role',
        permissions: ['platform:tenants:manage'],
      }),
    });
    assert.equal(badKey.status, 400);

    // Create custom role WARD_AUDITOR
    const created = await fetch(`${baseUrl}/api/v1/tenants/current/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: tenantAdminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        key: 'WARD_AUDITOR',
        name: 'Ward Auditor',
        permissions: ['complaints:read', 'reports:read', 'audit:read'],
      }),
    });
    assert.equal(created.status, 201);

    // System role is immutable
    const editSystem = await fetch(`${baseUrl}/api/v1/tenants/current/roles/${staffRoleId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: tenantAdminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ name: 'Hacked Staff' }),
    });
    assert.equal(editSystem.status, 403);
  });

  it('blocks privilege escalation and protects last active TENANT_ADMIN', async () => {
    // Supervisor lacks roles:manage and cannot escalate by inviting TENANT_ADMIN
    const escalate = await fetch(`${baseUrl}/api/v1/tenants/current/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: supervisorCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        email: 'escalate@pune.test',
        roleIds: [tenantAdminRoleId],
      }),
    });
    assert.equal(escalate.status, 403);

    // Last active TENANT_ADMIN cannot remove own admin role
    const selfDemote = await fetch(
      `${baseUrl}/api/v1/tenants/current/users/${tenantAdminMembershipId}/roles`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: tenantAdminCookie,
          'X-Tenant-Id': tenantId,
        },
        body: JSON.stringify({ roleIds: [staffRoleId] }),
      }
    );
    assert.equal(selfDemote.status, 409);
  });

  it('supports single-use invitation create, duplicate rejection, accept, and replay rejection', async () => {
    const inviteRes = await fetch(`${baseUrl}/api/v1/tenants/current/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: tenantAdminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        email: 'inspector@pune.test',
        roleIds: [staffRoleId],
        departmentIds: [deptRoadsId],
      }),
    });
    assert.equal(inviteRes.status, 201);
    const inviteBody = (await inviteRes.json()) as {
      data: { invitation: { id: string }; inviteTokenPreview?: string };
    };
    assert.ok(inviteBody.data.inviteTokenPreview);

    // Duplicate pending email -> 409
    const dup = await fetch(`${baseUrl}/api/v1/tenants/current/invitations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: tenantAdminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ email: 'inspector@pune.test', roleIds: [staffRoleId] }),
    });
    assert.equal(dup.status, 409);

    // Accept invite as new user
    const acceptRes = await fetch(`${baseUrl}/api/v1/invitations/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: inviteBody.data.inviteTokenPreview,
        fullName: 'Roads Inspector',
        mobileNumber: '9876541230',
        password: 'StrongPassword@99',
        confirmPassword: 'StrongPassword@99',
      }),
    });
    assert.equal(acceptRes.status, 200);

    // Replay rejected -> 400
    const replay = await fetch(`${baseUrl}/api/v1/invitations/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: inviteBody.data.inviteTokenPreview,
        fullName: 'Roads Inspector',
        mobileNumber: '9876541231',
        password: 'StrongPassword@99',
        confirmPassword: 'StrongPassword@99',
      }),
    });
    assert.equal(replay.status, 400);

    // Audit trail records RBAC events
    const auditRes = await fetch(`${baseUrl}/api/v1/tenants/current/rbac/audit-logs`, {
      headers: { Cookie: tenantAdminCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(auditRes.status, 200);
    const auditBody = (await auditRes.json()) as { data: { items: Array<{ action: string }> } };
    assert.ok(auditBody.data.items.some((a) => a.action === 'INVITATION_ACCEPTED'));
  });

  it('enforces department-scoped resource policies accurately', () => {
    const otherDeptId = randomUUID();
    const staffAccess: EffectiveAccess = {
      tenantId,
      userId: 'u-staff',
      membershipId: 'm-staff',
      isPlatformOperator: false,
      roleKeys: ['STAFF'],
      permissions: ['complaints:read', 'complaints:update_status'],
      departmentScopeIds: [deptRoadsId],
      hasPermission: (k) => k === 'complaints:read' || k === 'complaints:update_status',
    };

    assert.equal(
      canReadComplaint(staffAccess, { tenantId, submittedBy: 'u-citizen', departmentId: deptRoadsId }),
      true
    );
    assert.equal(
      canReadComplaint(staffAccess, { tenantId, submittedBy: 'u-citizen', departmentId: otherDeptId }),
      false
    );
    assert.equal(
      canUpdateComplaintStatus(staffAccess, {
        tenantId,
        submittedBy: 'u-citizen',
        departmentId: deptRoadsId,
      }),
      true
    );
    assert.equal(
      canAssignComplaint(staffAccess, {
        tenantId,
        submittedBy: 'u-citizen',
        departmentId: deptRoadsId,
      }),
      false
    );
    assert.equal(
      canReadComplaint(staffAccess, {
        tenantId: 'other-tenant',
        submittedBy: 'u-citizen',
        departmentId: deptRoadsId,
      }),
      false
    );
  });
});
