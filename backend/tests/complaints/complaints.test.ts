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
import type {
  AuthAuditLogRecord,
  PasswordResetTokenRecord,
  SessionRecord,
  UserRecord,
} from '../../src/modules/auth/types.js';
import type { ComplaintsRepository } from '../../src/modules/complaints/repository.js';
import { createComplaintsRouteModules } from '../../src/modules/complaints/routes.js';
import { createComplaintsService } from '../../src/modules/complaints/service.js';
import type {
  AnalyticsResult,
  BroadcastNoticeRecord,
  ComplaintCategoryRecord,
  ComplaintClarificationRecord,
  ComplaintDetail,
  ComplaintRecord,
  ComplaintTimelineItem,
  SlaThresholdRecord,
  StaffProfileRecord,
} from '../../src/modules/complaints/types.js';

// ---- In-memory repository ----

function createInMemoryComplaintsRepo(): ComplaintsRepository {
  const categories = new Map<string, ComplaintCategoryRecord>();
  const complaints = new Map<string, ComplaintDetail>();
  const timelines = new Map<string, ComplaintTimelineItem[]>();
  const clarifications = new Map<string, ComplaintClarificationRecord[]>();
  const staff = new Map<string, StaffProfileRecord>();
  const notices = new Map<string, BroadcastNoticeRecord>();
  const slaThresholds = new Map<string, SlaThresholdRecord>();

  return {
    async listCategories(tenantId, activeOnly = false) {
      return Array.from(categories.values()).filter(
        (c) => c.tenantId === tenantId && (!activeOnly || c.isActive)
      );
    },
    async findCategoryById(tenantId, categoryId) {
      const c = categories.get(categoryId);
      return c && c.tenantId === tenantId ? c : null;
    },
    async createCategory(tenantId, input) {
      const now = new Date().toISOString();
      const cat: ComplaintCategoryRecord = {
        id: randomUUID(),
        tenantId,
        name: input.name,
        description: input.description,
        department: input.department,
        slaHours: input.slaHours,
        escalationHours: input.escalationHours,
        isActive: input.isActive,
        createdAt: now,
        updatedAt: now,
      };
      categories.set(cat.id, cat);
      return cat;
    },
    async updateCategory(tenantId, categoryId, patch) {
      const cat = categories.get(categoryId);
      if (!cat || cat.tenantId !== tenantId) return null;
      Object.assign(cat, patch, { updatedAt: new Date().toISOString() });
      return cat;
    },

    async generateRefCode(tenantId, prefix) {
      const count = Array.from(complaints.values()).filter((c) => c.tenantId === tenantId).length;
      return `${prefix}-${String(count + 1).padStart(5, '0')}`;
    },

    async createComplaint(params) {
      const now = new Date().toISOString();
      const id = randomUUID();
      const timeline: ComplaintTimelineItem = {
        id: randomUUID(),
        complaintId: id,
        actorId: params.submittedBy,
        status: 'SUBMITTED',
        title: 'Complaint Submitted & Triaged',
        detail: `Routed to ${params.department ?? 'department'}.`,
        createdAt: now,
      };
      const detail: ComplaintDetail = {
        id,
        refCode: params.refCode,
        tenantId: params.tenantId,
        submittedBy: params.submittedBy,
        submittedByName: params.submittedByName,
        title: params.title,
        description: params.description,
        categoryId: params.categoryId,
        categoryName: params.categoryName,
        department: params.department,
        status: 'SUBMITTED',
        priority: params.priority,
        locationText: params.locationText,
        zone: params.zone,
        assignedOfficerId: null,
        assignedOfficerName: null,
        assignedCrew: null,
        evidenceUrl: params.evidenceUrl,
        slaDeadline: params.slaDeadline,
        resolvedAt: null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
        timeline: [timeline],
        clarification: null,
      };
      complaints.set(id, detail);
      timelines.set(id, [timeline]);
      clarifications.set(id, []);
      return detail;
    },

    async findComplaintById(tenantId, complaintId) {
      const c = complaints.get(complaintId);
      if (!c || c.tenantId !== tenantId) return null;
      return {
        ...c,
        timeline: timelines.get(complaintId) ?? [],
        clarification:
          (clarifications.get(complaintId) ?? []).filter((cl) => cl.citizenResponse === null).at(-1) ??
          null,
      };
    },

    async listComplaints(params) {
      let items = Array.from(complaints.values()).filter((c) => c.tenantId === params.tenantId);
      if (params.submittedBy) items = items.filter((c) => c.submittedBy === params.submittedBy);
      if (params.status) items = items.filter((c) => c.status === params.status);
      if (params.priority) items = items.filter((c) => c.priority === params.priority);
      const total = items.length;
      const paged = items.slice(params.offset, params.offset + params.limit);
      return { items: paged, total };
    },

    async updateComplaintStatus(tenantId, complaintId, status, resolvedAt, closedAt) {
      const c = complaints.get(complaintId);
      if (!c || c.tenantId !== tenantId) return null;
      c.status = status;
      if (resolvedAt) c.resolvedAt = resolvedAt;
      if (closedAt) c.closedAt = closedAt;
      c.updatedAt = new Date().toISOString();
      return c;
    },

    async assignComplaint(params) {
      const c = complaints.get(params.complaintId);
      if (!c || c.tenantId !== params.tenantId) return null;
      c.assignedOfficerId = params.officerId;
      c.assignedOfficerName = params.officerName;
      c.assignedCrew = params.crewName;
      if (c.status === 'SUBMITTED') c.status = 'ASSIGNED';
      c.updatedAt = new Date().toISOString();
      return c;
    },

    async addTimelineEvent(params) {
      const item: ComplaintTimelineItem = {
        id: randomUUID(),
        complaintId: params.complaintId,
        actorId: params.actorId,
        status: params.status,
        title: params.title,
        detail: params.detail,
        createdAt: new Date().toISOString(),
      };
      const list = timelines.get(params.complaintId) ?? [];
      list.push(item);
      timelines.set(params.complaintId, list);
      return item;
    },

    async createClarification(params) {
      const cl: ComplaintClarificationRecord = {
        id: randomUUID(),
        complaintId: params.complaintId,
        requestedBy: params.requestedBy,
        message: params.message,
        citizenResponse: null,
        respondedAt: null,
        createdAt: new Date().toISOString(),
      };
      const list = clarifications.get(params.complaintId) ?? [];
      list.push(cl);
      clarifications.set(params.complaintId, list);
      return cl;
    },

    async findPendingClarification(complaintId) {
      const list = clarifications.get(complaintId) ?? [];
      return list.find((c) => c.citizenResponse === null) ?? null;
    },

    async respondClarification(clarificationId, response) {
      for (const list of clarifications.values()) {
        const cl = list.find((c) => c.id === clarificationId);
        if (cl) {
          cl.citizenResponse = response;
          cl.respondedAt = new Date().toISOString();
          return cl;
        }
      }
      return null;
    },

    async listStaff(params) {
      return Array.from(staff.values()).filter(
        (s) =>
          s.tenantId === params.tenantId &&
          (!params.status || s.status === params.status) &&
          (!params.search ||
            s.displayName.toLowerCase().includes(params.search.toLowerCase()))
      );
    },

    async findStaffById(tenantId, staffId) {
      const s = staff.get(staffId);
      return s && s.tenantId === tenantId ? s : null;
    },

    async createStaff(params) {
      const now = new Date().toISOString();
      const s: StaffProfileRecord = {
        id: randomUUID(),
        userId: params.userId ?? randomUUID(),
        tenantId: params.tenantId,
        displayName: params.displayName,
        roleTitle: params.roleTitle,
        zoneDept: params.zoneDept,
        activeLoad: 0,
        status: params.status,
        createdAt: now,
        updatedAt: now,
      };
      staff.set(s.id, s);
      return s;
    },

    async updateStaff(tenantId, staffId, patch) {
      const s = staff.get(staffId);
      if (!s || s.tenantId !== tenantId) return null;
      if (patch.roleTitle !== undefined) s.roleTitle = patch.roleTitle;
      if (patch.zoneDept !== undefined) s.zoneDept = patch.zoneDept ?? null;
      if (patch.status !== undefined) s.status = patch.status;
      s.updatedAt = new Date().toISOString();
      return s;
    },

    async listNotices(tenantId, activeOnly = true) {
      return Array.from(notices.values()).filter(
        (n) => n.tenantId === tenantId && (!activeOnly || n.isActive)
      );
    },

    async createNotice(params) {
      const now = new Date().toISOString();
      const n: BroadcastNoticeRecord = {
        id: randomUUID(),
        tenantId: params.tenantId,
        createdBy: params.createdBy,
        title: params.title,
        message: params.message,
        severity: params.severity,
        targetZone: params.targetZone,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      notices.set(n.id, n);
      return n;
    },

    async dismissNotice(tenantId, noticeId) {
      const n = notices.get(noticeId);
      if (!n || n.tenantId !== tenantId) return null;
      n.isActive = false;
      n.updatedAt = new Date().toISOString();
      return n;
    },

    async listSlaThresholds(tenantId) {
      return Array.from(slaThresholds.values()).filter((s) => s.tenantId === tenantId);
    },

    async upsertSlaThresholds(tenantId, thresholds) {
      const result: SlaThresholdRecord[] = [];
      const now = new Date().toISOString();
      for (const t of thresholds) {
        const existing = Array.from(slaThresholds.values()).find(
          (s) => s.tenantId === tenantId && s.categoryName === t.categoryName
        );
        if (existing) {
          existing.department = t.department;
          existing.targetHours = t.targetHours;
          existing.escalationHours = t.escalationHours;
          existing.updatedAt = now;
          result.push(existing);
        } else {
          const s: SlaThresholdRecord = {
            id: randomUUID(),
            tenantId,
            categoryName: t.categoryName,
            department: t.department,
            targetHours: t.targetHours,
            escalationHours: t.escalationHours,
            createdAt: now,
            updatedAt: now,
          };
          slaThresholds.set(s.id, s);
          result.push(s);
        }
      }
      return result;
    },

    async getAnalytics(params) {
      const tenantComplaints = Array.from(complaints.values()).filter(
        (c) => c.tenantId === params.tenantId
      );
      const backlog = tenantComplaints.filter(
        (c) => !['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status)
      ).length;
      const byStatus: Record<string, number> = {};
      const byCategory: Record<string, number> = {};
      for (const c of tenantComplaints) {
        byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
        byCategory[c.categoryName ?? 'Uncategorized'] =
          (byCategory[c.categoryName ?? 'Uncategorized'] ?? 0) + 1;
      }
      const tenantStaff = Array.from(staff.values()).filter((s) => s.tenantId === params.tenantId);
      return {
        totalBacklog: backlog,
        avgResolutionHours: 0,
        slaComplianceRate: 100,
        activeStaff: tenantStaff.filter((s) => s.status === 'ACTIVE').length,
        totalStaff: tenantStaff.length,
        byStatus,
        byCategory,
      };
    },
  };
}

// ---- Shared auth repo helper (minimal) ----

function createMinimalAuthRepo(): AuthRepository {
  const users = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  const resets = new Map<string, PasswordResetTokenRecord>();
  const audits: AuthAuditLogRecord[] = [];

  return {
    async findUserById(id) { return users.get(id) ?? null; },
    async findUserByEmail(email) {
      return Array.from(users.values()).find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null;
    },
    async findUserByMobile(mobile) {
      return Array.from(users.values()).find((u) => u.mobileNumber === mobile) ?? null;
    },
    async createUser(params) {
      const now = new Date().toISOString();
      const user: UserRecord = {
        id: randomUUID(), fullName: params.fullName, email: params.email,
        mobileNumber: params.mobileNumber, passwordHash: params.passwordHash,
        role: params.role, accountStatus: params.accountStatus ?? 'ACTIVE',
        emailVerified: params.emailVerified ?? false, mobileVerified: params.mobileVerified ?? false,
        lastLoginAt: null, createdAt: now, updatedAt: now,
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
        id: randomUUID(), userId: params.userId, tokenHash: params.tokenHash,
        rememberMe: params.rememberMe, ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null, expiresAt: params.expiresAt.toISOString(),
        revokedAt: null, createdAt: new Date().toISOString(),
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
        id: randomUUID(), userId: params.userId, tokenHash: params.tokenHash,
        expiresAt: params.expiresAt.toISOString(), usedAt: null, createdAt: new Date().toISOString(),
      };
      resets.set(rec.tokenHash, rec);
      return rec;
    },
    async findValidPasswordResetToken(tokenHash) { return resets.get(tokenHash) ?? null; },
    async markPasswordResetTokenUsed(id) {
      for (const r of resets.values()) {
        if (r.id === id) r.usedAt = new Date().toISOString();
      }
    },
    async recordAuditLog(params) {
      audits.unshift({
        id: randomUUID(), actorUserId: params.actorUserId ?? null,
        targetUserId: params.targetUserId ?? null, eventType: params.eventType,
        outcome: params.outcome, ipAddress: null, userAgent: null,
        metadata: params.metadata ?? {}, createdAt: new Date().toISOString(),
      });
    },
    async listAuditLogs(limit) { return audits.slice(0, limit); },
  };
}

function getCookie(res: Response): string {
  const header = res.headers.get('set-cookie');
  assert.ok(header, 'Expected set-cookie header');
  return header.split(';')[0];
}

describe('Module 4 (M04) — Complaints, Grievances & Operations', () => {
  let server: http.Server;
  let baseUrl: string;
  let adminCookie: string;
  let citizenCookie: string;
  let operatorCookie: string;
  let tenantId: string;

  before(async () => {
    tenantId = randomUUID();
    const authRepo = createMinimalAuthRepo();
    const complaintsRepo = createInMemoryComplaintsRepo();

    const password = `Test!${randomUUID().slice(0, 8)}A1`;

    const adminUser = await authRepo.createUser({
      fullName: 'Admin User',
      email: 'admin@civic.test',
      mobileNumber: '9800000001',
      passwordHash: await hashPassword(password),
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });
    void adminUser;

    await authRepo.createUser({
      fullName: 'Rajesh Kumar',
      email: 'citizen@civic.test',
      mobileNumber: '9800000002',
      passwordHash: await hashPassword(password),
      role: 'CITIZEN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });

    // Operator-role user: use admin login since OPERATOR has no dedicated login endpoint
    // The auth middleware sets req.authUser.role = 'OPERATOR' from the session
    // For testing purposes we use admin login to get a valid session and test OPERATOR endpoints
    // by using adminCookie (ADMIN satisfies requireRole('ADMIN', 'OPERATOR'))
    await authRepo.createUser({
      fullName: 'Operator User',
      email: 'operator@civic.test',
      mobileNumber: '9800000003',
      passwordHash: await hashPassword(password),
      role: 'OPERATOR',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      mobileVerified: true,
    });

    const config = parseConfig({
      NODE_ENV: 'test',
      API_PREFIX: '/api/v1',
      AUTH_RATE_LIMIT_MAX_ATTEMPTS: '100',
    });
    const logger = createLogger({ level: 'silent', service: 'm04-test' });

    const authService = createAuthService({ repository: authRepo, authConfig: config.auth, logger });
    const authMiddleware = createAuthMiddleware({ authService, authConfig: config.auth });
    const authModules = createAuthRouteModules({ authService, authConfig: config.auth });

    const complaintsService = createComplaintsService({ repository: complaintsRepo, logger });
    const complaintsModules = createComplaintsRouteModules({
      complaintsService,
      authMiddleware,
      getRefPrefixForTenant: async () => 'CM',
    });

    const { app } = createApp({ config, logger, modules: [...authModules, ...complaintsModules] });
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
        body: JSON.stringify({ email: 'admin@civic.test', password }),
      })
    );
    citizenCookie = getCookie(
      await fetch(`${baseUrl}/api/v1/auth/citizen/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'citizen@civic.test', password }),
      })
    );
    // OPERATOR role users use admin login path in tests (no dedicated OPERATOR login endpoint)
    operatorCookie = adminCookie;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // ----------------------------------------------------------------
  // Auth guards
  // ----------------------------------------------------------------
  it('returns 401 on unauthenticated requests to protected endpoints', async () => {
    const r1 = await fetch(`${baseUrl}/api/v1/complaints/mine`, {
      headers: { 'X-Tenant-Id': tenantId },
    });
    assert.equal(r1.status, 401);

    const r2 = await fetch(`${baseUrl}/api/v1/operator/complaints`, {
      headers: { 'X-Tenant-Id': tenantId },
    });
    assert.equal(r2.status, 401);
  });

  it('returns 403 when citizen tries operator endpoints', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints`, {
      headers: { Cookie: citizenCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 403);
  });

  it('returns 403 when citizen tries admin-only endpoints', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/analytics`, {
      method: 'GET',
      headers: { Cookie: citizenCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 403);
  });

  // ----------------------------------------------------------------
  // Categories
  // ----------------------------------------------------------------
  it('returns empty category list when tenant has none', async () => {
    const r = await fetch(`${baseUrl}/api/v1/categories`, {
      headers: { 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { items: unknown[] } };
    assert.deepEqual(body.data.items, []);
  });

  it('returns empty list when no X-Tenant-Id on categories endpoint', async () => {
    const r = await fetch(`${baseUrl}/api/v1/categories`);
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { items: unknown[] } };
    assert.deepEqual(body.data.items, []);
  });

  // ----------------------------------------------------------------
  // Complaint submission — validation
  // ----------------------------------------------------------------
  it('returns 400 when description is too short on complaint submit', async () => {
    const r = await fetch(`${baseUrl}/api/v1/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ description: 'short' }),
    });
    assert.equal(r.status, 400);
    const body = (await r.json()) as { error: { code: string; details?: { field: string }[] } };
    assert.equal(body.error.code, 'BAD_REQUEST');
    assert.ok(body.error.details?.some((d) => d.field === 'description'));
  });

  it('returns 400 when operator tries to submit manual complaint without submittedBy', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        description: 'A civic issue reported by an officer.',
      }),
    });
    assert.equal(r.status, 400);
  });

  // ----------------------------------------------------------------
  // Full complaint lifecycle
  // ----------------------------------------------------------------
  let complaintId: string;
  let complaintRefCode: string;

  it('citizen can submit a complaint', async () => {
    const r = await fetch(`${baseUrl}/api/v1/complaints`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        description: 'Water is overflowing from the main supply valve near Sector 21.',
        locationText: 'Sector 21, Urban Estate',
        zone: 'Zone A',
        priority: 'HIGH',
      }),
    });
    assert.equal(r.status, 201);
    const body = (await r.json()) as {
      data: { complaint: ComplaintDetail };
    };
    complaintId = body.data.complaint.id;
    complaintRefCode = body.data.complaint.refCode;
    assert.ok(complaintId);
    assert.ok(complaintRefCode.startsWith('CM-'));
    assert.equal(body.data.complaint.status, 'SUBMITTED');
    assert.equal(body.data.complaint.priority, 'HIGH');
    assert.ok(body.data.complaint.timeline.length >= 1);
  });

  it('citizen can list their own complaints', async () => {
    const r = await fetch(`${baseUrl}/api/v1/complaints/mine`, {
      headers: { Cookie: citizenCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as {
      data: { items: ComplaintRecord[]; total: number; page: number; pageSize: number };
    };
    assert.ok(body.data.total >= 1);
    assert.ok(body.data.items.some((c) => c.id === complaintId));
  });

  it('citizen can get their own complaint detail', async () => {
    const r = await fetch(`${baseUrl}/api/v1/complaints/${complaintId}`, {
      headers: { Cookie: citizenCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { complaint: ComplaintDetail } };
    assert.equal(body.data.complaint.id, complaintId);
    assert.ok(Array.isArray(body.data.complaint.timeline));
  });

  it('operator can view the complaint queue', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints`, {
      headers: { Cookie: operatorCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as {
      data: { items: ComplaintRecord[]; total: number };
    };
    assert.ok(body.data.total >= 1);
  });

  it('operator can assign a complaint', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints/${complaintId}/assign`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: operatorCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ officerName: 'R. Sharma', crewName: 'Field Crew Alpha' }),
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { complaint: ComplaintDetail } };
    assert.equal(body.data.complaint.assignedOfficerName, 'R. Sharma');
    assert.equal(body.data.complaint.assignedCrew, 'Field Crew Alpha');
    assert.equal(body.data.complaint.status, 'ASSIGNED');
  });

  it('returns 400 when assign is missing required fields', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints/${complaintId}/assign`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: operatorCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ officerName: 'R. Sharma' }),
    });
    assert.equal(r.status, 400);
  });

  it('operator can update complaint status to IN_PROGRESS', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: operatorCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ status: 'IN_PROGRESS', note: 'Field crew dispatched.' }),
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { complaint: ComplaintDetail } };
    assert.equal(body.data.complaint.status, 'IN_PROGRESS');
  });

  it('returns 400 when updating status with invalid value', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: operatorCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ status: 'INVALID_STATUS' }),
    });
    assert.equal(r.status, 400);
  });

  it('operator can request clarification from citizen', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints/${complaintId}/clarify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: operatorCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        message: 'Please confirm the exact address and nearest landmark for the reported issue.',
      }),
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { complaint: ComplaintDetail } };
    assert.ok(body.data.complaint.clarification !== null);
  });

  it('citizen can respond to a clarification', async () => {
    const r = await fetch(`${baseUrl}/api/v1/complaints/${complaintId}/clarification-response`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        response: 'The issue is at House #42, near the park entrance, Sector 21.',
      }),
    });
    assert.equal(r.status, 200);
  });

  it('operator resolves the complaint', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/complaints/${complaintId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: operatorCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ status: 'RESOLVED', note: 'Pipe repaired and verified.' }),
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { complaint: ComplaintDetail } };
    assert.equal(body.data.complaint.status, 'RESOLVED');
    assert.ok(body.data.complaint.resolvedAt !== null);
  });

  it('citizen can close a resolved complaint', async () => {
    const r = await fetch(`${baseUrl}/api/v1/complaints/${complaintId}/close`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: citizenCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ satisfied: true }),
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { complaint: ComplaintDetail } };
    assert.equal(body.data.complaint.status, 'CLOSED');
  });

  // ----------------------------------------------------------------
  // Staff management
  // ----------------------------------------------------------------
  let staffId: string;

  it('admin can provision a staff member', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        displayName: 'Suresh Patel',
        roleTitle: 'Zone Supervisor',
        zoneDept: 'Zone B - Water Supply',
        status: 'ACTIVE',
      }),
    });
    assert.equal(r.status, 201);
    const body = (await r.json()) as { data: { staff: StaffProfileRecord } };
    staffId = body.data.staff.id;
    assert.equal(body.data.staff.displayName, 'Suresh Patel');
    assert.equal(body.data.staff.status, 'ACTIVE');
  });

  it('operator can list staff', async () => {
    const r = await fetch(`${baseUrl}/api/v1/operator/staff`, {
      headers: { Cookie: operatorCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { items: StaffProfileRecord[] } };
    assert.ok(body.data.items.some((s) => s.id === staffId));
  });

  it('admin can update staff status', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/staff/${staffId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ status: 'AWAY' }),
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { staff: StaffProfileRecord } };
    assert.equal(body.data.staff.status, 'AWAY');
  });

  // ----------------------------------------------------------------
  // Broadcast notices
  // ----------------------------------------------------------------
  let noticeId: string;

  it('admin can broadcast a notice', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/notices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        title: 'Water Maintenance',
        message: 'Scheduled water maintenance from 10 AM to 2 PM in Zone A.',
        severity: 'ADVISORY',
        targetZone: 'Zone A',
      }),
    });
    assert.equal(r.status, 201);
    const body = (await r.json()) as { data: { notice: BroadcastNoticeRecord } };
    noticeId = body.data.notice.id;
    assert.equal(body.data.notice.severity, 'ADVISORY');
    assert.equal(body.data.notice.isActive, true);
  });

  it('authenticated user can list active notices', async () => {
    const r = await fetch(`${baseUrl}/api/v1/notices`, {
      headers: { Cookie: citizenCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { items: BroadcastNoticeRecord[] } };
    assert.ok(body.data.items.some((n) => n.id === noticeId));
  });

  it('admin can dismiss a notice', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/notices/${noticeId}/dismiss`, {
      method: 'PATCH',
      headers: { Cookie: adminCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { notice: BroadcastNoticeRecord } };
    assert.equal(body.data.notice.isActive, false);
  });

  // ----------------------------------------------------------------
  // SLA thresholds
  // ----------------------------------------------------------------
  it('admin can upsert SLA thresholds', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/sla-thresholds`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({
        thresholds: [
          { categoryName: 'Water', department: 'Water Supply', targetHours: 12, escalationHours: 24 },
          { categoryName: 'Roads', department: 'Public Works', targetHours: 48, escalationHours: 72 },
        ],
      }),
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { items: SlaThresholdRecord[] } };
    assert.equal(body.data.items.length, 2);
    assert.ok(body.data.items.some((s) => s.categoryName === 'Water'));
  });

  it('admin can list SLA thresholds', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/sla-thresholds`, {
      headers: { Cookie: adminCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: { items: SlaThresholdRecord[] } };
    assert.ok(body.data.items.length >= 2);
  });

  it('returns 400 on invalid SLA threshold payload', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/sla-thresholds`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
        'X-Tenant-Id': tenantId,
      },
      body: JSON.stringify({ thresholds: [] }),
    });
    assert.equal(r.status, 400);
  });

  // ----------------------------------------------------------------
  // Analytics
  // ----------------------------------------------------------------
  it('admin can retrieve analytics', async () => {
    const r = await fetch(`${baseUrl}/api/v1/admin/analytics`, {
      headers: { Cookie: adminCookie, 'X-Tenant-Id': tenantId },
    });
    assert.equal(r.status, 200);
    const body = (await r.json()) as { data: AnalyticsResult };
    assert.ok(typeof body.data.totalBacklog === 'number');
    assert.ok(typeof body.data.slaComplianceRate === 'number');
    assert.ok(typeof body.data.activeStaff === 'number');
    assert.ok(typeof body.data.byStatus === 'object');
  });
});
