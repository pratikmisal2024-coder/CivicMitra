import { withTenantTransaction } from '../../database/tenantContext.js';
import type { DatabaseManager } from '../../database/types.js';
import type {
  AnalyticsResult,
  BroadcastNoticeRecord,
  ComplaintCategoryRecord,
  ComplaintClarificationRecord,
  ComplaintDetail,
  ComplaintPriority,
  ComplaintRecord,
  ComplaintStatus,
  ComplaintTimelineItem,
  NoticeSeverity,
  SlaThresholdRecord,
  StaffProfileRecord,
  StaffStatus,
} from './types.js';
import type { CategoryInput, SlaThresholdInput, UpdateStaffInput } from './validators.js';

export interface ListComplaintsParams {
  tenantId: string;
  submittedBy?: string;
  status?: ComplaintStatus;
  priority?: ComplaintPriority;
  categoryId?: string;
  search?: string;
  breachOnly?: boolean;
  zone?: string;
  limit: number;
  offset: number;
}

export interface ComplaintsRepository {
  // Categories
  listCategories(tenantId: string, activeOnly?: boolean): Promise<ComplaintCategoryRecord[]>;
  findCategoryById(tenantId: string, categoryId: string): Promise<ComplaintCategoryRecord | null>;
  createCategory(tenantId: string, input: CategoryInput): Promise<ComplaintCategoryRecord>;
  updateCategory(
    tenantId: string,
    categoryId: string,
    patch: Partial<CategoryInput>
  ): Promise<ComplaintCategoryRecord | null>;

  // Complaints
  generateRefCode(tenantId: string, prefix: string): Promise<string>;
  createComplaint(params: {
    tenantId: string;
    submittedBy: string;
    submittedByName: string;
    refCode: string;
    title: string;
    description: string;
    categoryId: string | null;
    categoryName: string | null;
    department: string | null;
    priority: ComplaintPriority;
    locationText: string | null;
    zone: string | null;
    evidenceUrl: string | null;
    slaDeadline: string | null;
  }): Promise<ComplaintDetail>;
  findComplaintById(tenantId: string, complaintId: string): Promise<ComplaintDetail | null>;
  listComplaints(
    params: ListComplaintsParams
  ): Promise<{ items: ComplaintRecord[]; total: number }>;
  updateComplaintStatus(
    tenantId: string,
    complaintId: string,
    status: ComplaintStatus,
    resolvedAt?: string | null,
    closedAt?: string | null
  ): Promise<ComplaintRecord | null>;
  assignComplaint(params: {
    tenantId: string;
    complaintId: string;
    officerName: string;
    crewName: string;
    officerId: string | null;
  }): Promise<ComplaintRecord | null>;

  // Timeline
  addTimelineEvent(params: {
    complaintId: string;
    actorId: string | null;
    status: string | null;
    title: string;
    detail: string | null;
  }): Promise<ComplaintTimelineItem>;

  // Clarifications
  createClarification(params: {
    complaintId: string;
    requestedBy: string;
    message: string;
  }): Promise<ComplaintClarificationRecord>;
  findPendingClarification(complaintId: string): Promise<ComplaintClarificationRecord | null>;
  respondClarification(
    clarificationId: string,
    response: string
  ): Promise<ComplaintClarificationRecord | null>;

  // Staff
  listStaff(params: {
    tenantId: string;
    search?: string;
    status?: StaffStatus;
  }): Promise<StaffProfileRecord[]>;
  findStaffById(tenantId: string, staffId: string): Promise<StaffProfileRecord | null>;
  createStaff(params: {
    tenantId: string;
    userId: string | null;
    displayName: string;
    roleTitle: string;
    zoneDept: string | null;
    status: StaffStatus;
  }): Promise<StaffProfileRecord>;
  updateStaff(
    tenantId: string,
    staffId: string,
    patch: UpdateStaffInput
  ): Promise<StaffProfileRecord | null>;

  // Notices
  listNotices(tenantId: string, activeOnly?: boolean): Promise<BroadcastNoticeRecord[]>;
  createNotice(params: {
    tenantId: string;
    createdBy: string;
    title: string;
    message: string;
    severity: NoticeSeverity;
    targetZone: string;
  }): Promise<BroadcastNoticeRecord>;
  dismissNotice(
    tenantId: string,
    noticeId: string
  ): Promise<BroadcastNoticeRecord | null>;

  // SLA thresholds
  listSlaThresholds(tenantId: string): Promise<SlaThresholdRecord[]>;
  upsertSlaThresholds(
    tenantId: string,
    thresholds: SlaThresholdInput[]
  ): Promise<SlaThresholdRecord[]>;

  // Analytics
  getAnalytics(params: {
    tenantId: string;
    zone?: string;
    days?: number;
  }): Promise<AnalyticsResult>;
}

function toIso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

interface RawCategoryRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  department: string;
  sla_hours: number;
  escalation_hours: number;
  is_active: boolean;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawComplaintRow {
  id: string;
  ref_code: string;
  tenant_id: string;
  submitted_by: string;
  submitted_by_name: string;
  title: string;
  description: string;
  category_id: string | null;
  category_name: string | null;
  department: string | null;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  location_text: string | null;
  zone: string | null;
  assigned_officer_id: string | null;
  assigned_officer_name: string | null;
  assigned_crew: string | null;
  evidence_url: string | null;
  sla_deadline: string | Date | null;
  resolved_at: string | Date | null;
  closed_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawTimelineRow {
  id: string;
  complaint_id: string;
  actor_id: string | null;
  status: string | null;
  title: string;
  detail: string | null;
  created_at: string | Date;
}

interface RawClarificationRow {
  id: string;
  complaint_id: string;
  requested_by: string;
  message: string;
  citizen_response: string | null;
  responded_at: string | Date | null;
  created_at: string | Date;
}

interface RawStaffRow {
  id: string;
  user_id: string;
  tenant_id: string;
  display_name: string;
  role_title: string;
  zone_dept: string | null;
  active_load: number;
  status: StaffStatus;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawNoticeRow {
  id: string;
  tenant_id: string;
  created_by: string;
  title: string;
  message: string;
  severity: NoticeSeverity;
  target_zone: string;
  is_active: boolean;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawSlaRow {
  id: string;
  tenant_id: string;
  category_name: string;
  department: string;
  target_hours: number;
  escalation_hours: number;
  created_at: string | Date;
  updated_at: string | Date;
}

function mapCategory(row: RawCategoryRow): ComplaintCategoryRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    description: row.description,
    department: row.department,
    slaHours: row.sla_hours,
    escalationHours: row.escalation_hours,
    isActive: row.is_active,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapComplaint(row: RawComplaintRow): ComplaintRecord {
  return {
    id: row.id,
    refCode: row.ref_code,
    tenantId: row.tenant_id,
    submittedBy: row.submitted_by,
    submittedByName: row.submitted_by_name,
    title: row.title,
    description: row.description,
    categoryId: row.category_id,
    categoryName: row.category_name,
    department: row.department,
    status: row.status,
    priority: row.priority,
    locationText: row.location_text,
    zone: row.zone,
    assignedOfficerId: row.assigned_officer_id,
    assignedOfficerName: row.assigned_officer_name,
    assignedCrew: row.assigned_crew,
    evidenceUrl: row.evidence_url,
    slaDeadline: toIso(row.sla_deadline),
    resolvedAt: toIso(row.resolved_at),
    closedAt: toIso(row.closed_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapTimeline(row: RawTimelineRow): ComplaintTimelineItem {
  return {
    id: row.id,
    complaintId: row.complaint_id,
    actorId: row.actor_id,
    status: row.status,
    title: row.title,
    detail: row.detail,
    createdAt: toIso(row.created_at)!,
  };
}

function mapClarification(row: RawClarificationRow): ComplaintClarificationRecord {
  return {
    id: row.id,
    complaintId: row.complaint_id,
    requestedBy: row.requested_by,
    message: row.message,
    citizenResponse: row.citizen_response,
    respondedAt: toIso(row.responded_at),
    createdAt: toIso(row.created_at)!,
  };
}

function mapStaff(row: RawStaffRow): StaffProfileRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tenantId: row.tenant_id,
    displayName: row.display_name,
    roleTitle: row.role_title,
    zoneDept: row.zone_dept,
    activeLoad: row.active_load,
    status: row.status,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapNotice(row: RawNoticeRow): BroadcastNoticeRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    createdBy: row.created_by,
    title: row.title,
    message: row.message,
    severity: row.severity,
    targetZone: row.target_zone,
    isActive: row.is_active,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapSla(row: RawSlaRow): SlaThresholdRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    categoryName: row.category_name,
    department: row.department,
    targetHours: row.target_hours,
    escalationHours: row.escalation_hours,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

const COMPLAINT_COLS = `
  c.id, c.ref_code, c.tenant_id, c.submitted_by,
  COALESCE(u.full_name, 'Unknown') AS submitted_by_name,
  c.title, c.description, c.category_id,
  cat.name AS category_name, cat.department,
  c.status, c.priority, c.location_text, c.zone,
  c.assigned_officer_id, c.assigned_officer_name, c.assigned_crew,
  c.evidence_url, c.sla_deadline, c.resolved_at, c.closed_at,
  c.created_at, c.updated_at
`;

export function createComplaintsRepository(database: DatabaseManager): ComplaintsRepository {
  async function fetchComplaintDetail(
    tenantId: string,
    complaintId: string
  ): Promise<ComplaintDetail | null> {
    return withTenantTransaction(database, tenantId, async (client) => {
      const cRes = await client.query<RawComplaintRow>(
        `SELECT ${COMPLAINT_COLS}
         FROM complaints c
         LEFT JOIN users u ON u.id = c.submitted_by
         LEFT JOIN complaint_categories cat ON cat.id = c.category_id
         WHERE c.id = $1 AND c.tenant_id = $2
         LIMIT 1`,
        [complaintId, tenantId]
      );
      if (!cRes.rows[0]) return null;

      const tRes = await client.query<RawTimelineRow>(
        `SELECT id, complaint_id, actor_id, status, title, detail, created_at
         FROM complaint_timeline
         WHERE complaint_id = $1
         ORDER BY created_at ASC`,
        [complaintId]
      );

      const clRes = await client.query<RawClarificationRow>(
        `SELECT id, complaint_id, requested_by, message, citizen_response, responded_at, created_at
         FROM complaint_clarifications
         WHERE complaint_id = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [complaintId]
      );

      return {
        ...mapComplaint(cRes.rows[0]),
        timeline: tRes.rows.map(mapTimeline),
        clarification: clRes.rows[0] ? mapClarification(clRes.rows[0]) : null,
      };
    });
  }

  return {
    async listCategories(tenantId, activeOnly = false) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const where = activeOnly ? `WHERE tenant_id = $1 AND is_active = TRUE` : `WHERE tenant_id = $1`;
        const res = await client.query<RawCategoryRow>(
          `SELECT id, tenant_id, name, description, department, sla_hours, escalation_hours, is_active, created_at, updated_at
           FROM complaint_categories
           ${where}
           ORDER BY name ASC`,
          [tenantId]
        );
        return res.rows.map(mapCategory);
      });
    },

    async findCategoryById(tenantId, categoryId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawCategoryRow>(
          `SELECT id, tenant_id, name, description, department, sla_hours, escalation_hours, is_active, created_at, updated_at
           FROM complaint_categories
           WHERE id = $1 AND tenant_id = $2
           LIMIT 1`,
          [categoryId, tenantId]
        );
        return res.rows[0] ? mapCategory(res.rows[0]) : null;
      });
    },

    async createCategory(tenantId, input) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawCategoryRow>(
          `INSERT INTO complaint_categories (tenant_id, name, description, department, sla_hours, escalation_hours, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, tenant_id, name, description, department, sla_hours, escalation_hours, is_active, created_at, updated_at`,
          [tenantId, input.name, input.description, input.department, input.slaHours, input.escalationHours, input.isActive]
        );
        return mapCategory(res.rows[0]);
      });
    },

    async updateCategory(tenantId, categoryId, patch) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const sets: string[] = [];
        const values: unknown[] = [];
        const add = (col: string, val: unknown) => {
          values.push(val);
          sets.push(`${col} = $${values.length}`);
        };
        if (patch.name !== undefined) add('name', patch.name);
        if (patch.description !== undefined) add('description', patch.description);
        if (patch.department !== undefined) add('department', patch.department);
        if (patch.slaHours !== undefined) add('sla_hours', patch.slaHours);
        if (patch.escalationHours !== undefined) add('escalation_hours', patch.escalationHours);
        if (patch.isActive !== undefined) add('is_active', patch.isActive);
        if (sets.length === 0) return null;

        values.push(categoryId, tenantId);
        const res = await client.query<RawCategoryRow>(
          `UPDATE complaint_categories
           SET ${sets.join(', ')}
           WHERE id = $${values.length - 1} AND tenant_id = $${values.length}
           RETURNING id, tenant_id, name, description, department, sla_hours, escalation_hours, is_active, created_at, updated_at`,
          values
        );
        return res.rows[0] ? mapCategory(res.rows[0]) : null;
      });
    },

    async generateRefCode(tenantId, prefix) {
      const res = await database.getPool().query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM complaints WHERE tenant_id = $1`,
        [tenantId]
      );
      const seq = Number(res.rows[0]?.total ?? 0) + 1;
      const safePrefix = prefix.replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'CM';
      return `${safePrefix}-${String(seq).padStart(5, '0')}`;
    },

    async createComplaint(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const cRes = await client.query<{ id: string }>(
          `INSERT INTO complaints (
             tenant_id, submitted_by, ref_code, title, description, category_id,
             priority, location_text, zone, evidence_url, sla_deadline, assigned_officer_name
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           RETURNING id`,
          [
            params.tenantId,
            params.submittedBy,
            params.refCode,
            params.title,
            params.description,
            params.categoryId,
            params.priority,
            params.locationText,
            params.zone,
            params.evidenceUrl,
            params.slaDeadline,
            null,
          ]
        );

        const complaintId = cRes.rows[0].id;

        await client.query(
          `INSERT INTO complaint_timeline (complaint_id, actor_id, status, title, detail)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            complaintId,
            params.submittedBy,
            'SUBMITTED',
            'Complaint Submitted & Triaged',
            `Complaint registered and routed to ${params.department ?? 'the relevant department'}.`,
          ]
        );

        const detailRes = await client.query<RawComplaintRow>(
          `SELECT ${COMPLAINT_COLS}
           FROM complaints c
           LEFT JOIN users u ON u.id = c.submitted_by
           LEFT JOIN complaint_categories cat ON cat.id = c.category_id
           WHERE c.id = $1
           LIMIT 1`,
          [complaintId]
        );

        const tRes = await client.query<RawTimelineRow>(
          `SELECT id, complaint_id, actor_id, status, title, detail, created_at
           FROM complaint_timeline WHERE complaint_id = $1 ORDER BY created_at ASC`,
          [complaintId]
        );

        return {
          ...mapComplaint(detailRes.rows[0]),
          timeline: tRes.rows.map(mapTimeline),
          clarification: null,
        };
      });
    },

    findComplaintById: fetchComplaintDetail,

    async listComplaints(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const clauses: string[] = [`c.tenant_id = $1`];
        const values: unknown[] = [params.tenantId];

        if (params.submittedBy) {
          values.push(params.submittedBy);
          clauses.push(`c.submitted_by = $${values.length}`);
        }
        if (params.status) {
          values.push(params.status);
          clauses.push(`c.status = $${values.length}`);
        }
        if (params.priority) {
          values.push(params.priority);
          clauses.push(`c.priority = $${values.length}`);
        }
        if (params.categoryId) {
          values.push(params.categoryId);
          clauses.push(`c.category_id = $${values.length}`);
        }
        if (params.zone) {
          values.push(params.zone);
          clauses.push(`c.zone = $${values.length}`);
        }
        if (params.search && params.search.trim().length > 0) {
          values.push(`%${params.search.trim()}%`);
          clauses.push(
            `(c.title ILIKE $${values.length} OR c.ref_code ILIKE $${values.length} OR c.location_text ILIKE $${values.length})`
          );
        }
        if (params.breachOnly) {
          clauses.push(`(c.sla_deadline IS NOT NULL AND c.sla_deadline < NOW() AND c.status NOT IN ('RESOLVED','CLOSED','REJECTED'))`);
        }

        const where = `WHERE ${clauses.join(' AND ')}`;
        const countRes = await client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM complaints c ${where}`,
          values
        );
        const total = Number(countRes.rows[0]?.total ?? 0);

        values.push(params.limit, params.offset);
        const rowsRes = await client.query<RawComplaintRow>(
          `SELECT ${COMPLAINT_COLS}
           FROM complaints c
           LEFT JOIN users u ON u.id = c.submitted_by
           LEFT JOIN complaint_categories cat ON cat.id = c.category_id
           ${where}
           ORDER BY c.created_at DESC
           LIMIT $${values.length - 1} OFFSET $${values.length}`,
          values
        );

        return { items: rowsRes.rows.map(mapComplaint), total };
      });
    },

    async updateComplaintStatus(tenantId, complaintId, status, resolvedAt, closedAt) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawComplaintRow>(
          `UPDATE complaints
           SET status = $1,
               resolved_at = COALESCE($2::timestamptz, resolved_at),
               closed_at = COALESCE($3::timestamptz, closed_at)
           WHERE id = $4 AND tenant_id = $5
           RETURNING ${COMPLAINT_COLS.replace(/c\./g, 'c.').split('FROM')[0]}`,
          [status, resolvedAt ?? null, closedAt ?? null, complaintId, tenantId]
        );
        if (!res.rows[0]) return null;

        // Re-fetch with joins
        const full = await client.query<RawComplaintRow>(
          `SELECT ${COMPLAINT_COLS}
           FROM complaints c
           LEFT JOIN users u ON u.id = c.submitted_by
           LEFT JOIN complaint_categories cat ON cat.id = c.category_id
           WHERE c.id = $1
           LIMIT 1`,
          [complaintId]
        );
        return full.rows[0] ? mapComplaint(full.rows[0]) : null;
      });
    },

    async assignComplaint(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const res = await client.query<{ id: string }>(
          `UPDATE complaints
           SET assigned_officer_id = $1,
               assigned_officer_name = $2,
               assigned_crew = $3,
               status = CASE WHEN status = 'SUBMITTED' THEN 'ASSIGNED' ELSE status END
           WHERE id = $4 AND tenant_id = $5
           RETURNING id`,
          [
            params.officerId,
            params.officerName,
            params.crewName,
            params.complaintId,
            params.tenantId,
          ]
        );
        if (!res.rows[0]) return null;

        const full = await client.query<RawComplaintRow>(
          `SELECT ${COMPLAINT_COLS}
           FROM complaints c
           LEFT JOIN users u ON u.id = c.submitted_by
           LEFT JOIN complaint_categories cat ON cat.id = c.category_id
           WHERE c.id = $1
           LIMIT 1`,
          [params.complaintId]
        );
        return full.rows[0] ? mapComplaint(full.rows[0]) : null;
      });
    },

    async addTimelineEvent(params) {
      const res = await database.getPool().query<RawTimelineRow>(
        `INSERT INTO complaint_timeline (complaint_id, actor_id, status, title, detail)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, complaint_id, actor_id, status, title, detail, created_at`,
        [params.complaintId, params.actorId, params.status, params.title, params.detail]
      );
      return mapTimeline(res.rows[0]);
    },

    async createClarification(params) {
      const res = await database.getPool().query<RawClarificationRow>(
        `INSERT INTO complaint_clarifications (complaint_id, requested_by, message)
         VALUES ($1, $2, $3)
         RETURNING id, complaint_id, requested_by, message, citizen_response, responded_at, created_at`,
        [params.complaintId, params.requestedBy, params.message]
      );
      return mapClarification(res.rows[0]);
    },

    async findPendingClarification(complaintId) {
      const res = await database.getPool().query<RawClarificationRow>(
        `SELECT id, complaint_id, requested_by, message, citizen_response, responded_at, created_at
         FROM complaint_clarifications
         WHERE complaint_id = $1 AND citizen_response IS NULL
         ORDER BY created_at DESC
         LIMIT 1`,
        [complaintId]
      );
      return res.rows[0] ? mapClarification(res.rows[0]) : null;
    },

    async respondClarification(clarificationId, response) {
      const res = await database.getPool().query<RawClarificationRow>(
        `UPDATE complaint_clarifications
         SET citizen_response = $1, responded_at = NOW()
         WHERE id = $2
         RETURNING id, complaint_id, requested_by, message, citizen_response, responded_at, created_at`,
        [response, clarificationId]
      );
      return res.rows[0] ? mapClarification(res.rows[0]) : null;
    },

    async listStaff(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const clauses: string[] = [`tenant_id = $1`];
        const values: unknown[] = [params.tenantId];

        if (params.status) {
          values.push(params.status);
          clauses.push(`status = $${values.length}`);
        }
        if (params.search && params.search.trim().length > 0) {
          values.push(`%${params.search.trim()}%`);
          clauses.push(
            `(display_name ILIKE $${values.length} OR role_title ILIKE $${values.length} OR COALESCE(zone_dept, '') ILIKE $${values.length})`
          );
        }

        const where = `WHERE ${clauses.join(' AND ')}`;
        const res = await client.query<RawStaffRow>(
          `SELECT id, user_id, tenant_id, display_name, role_title, zone_dept, active_load, status, created_at, updated_at
           FROM staff_profiles ${where} ORDER BY display_name ASC`,
          values
        );
        return res.rows.map(mapStaff);
      });
    },

    async findStaffById(tenantId, staffId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawStaffRow>(
          `SELECT id, user_id, tenant_id, display_name, role_title, zone_dept, active_load, status, created_at, updated_at
           FROM staff_profiles WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
          [staffId, tenantId]
        );
        return res.rows[0] ? mapStaff(res.rows[0]) : null;
      });
    },

    async createStaff(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        // Use gen_random_uuid() as user_id placeholder when not provided
        const userId = params.userId ?? (await client.query<{ id: string }>(`SELECT gen_random_uuid() AS id`)).rows[0].id;
        const res = await client.query<RawStaffRow>(
          `INSERT INTO staff_profiles (user_id, tenant_id, display_name, role_title, zone_dept, status)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, user_id, tenant_id, display_name, role_title, zone_dept, active_load, status, created_at, updated_at`,
          [userId, params.tenantId, params.displayName, params.roleTitle, params.zoneDept, params.status]
        );
        return mapStaff(res.rows[0]);
      });
    },

    async updateStaff(tenantId, staffId, patch) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const sets: string[] = [];
        const values: unknown[] = [];
        const add = (col: string, val: unknown) => {
          values.push(val);
          sets.push(`${col} = $${values.length}`);
        };
        if (patch.roleTitle !== undefined) add('role_title', patch.roleTitle);
        if (patch.zoneDept !== undefined) add('zone_dept', patch.zoneDept);
        if (patch.status !== undefined) add('status', patch.status);
        if (sets.length === 0) return null;

        values.push(staffId, tenantId);
        const res = await client.query<RawStaffRow>(
          `UPDATE staff_profiles SET ${sets.join(', ')}
           WHERE id = $${values.length - 1} AND tenant_id = $${values.length}
           RETURNING id, user_id, tenant_id, display_name, role_title, zone_dept, active_load, status, created_at, updated_at`,
          values
        );
        return res.rows[0] ? mapStaff(res.rows[0]) : null;
      });
    },

    async listNotices(tenantId, activeOnly = true) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const where = activeOnly
          ? `WHERE tenant_id = $1 AND is_active = TRUE`
          : `WHERE tenant_id = $1`;
        const res = await client.query<RawNoticeRow>(
          `SELECT id, tenant_id, created_by, title, message, severity, target_zone, is_active, created_at, updated_at
           FROM broadcast_notices ${where} ORDER BY created_at DESC`,
          [tenantId]
        );
        return res.rows.map(mapNotice);
      });
    },

    async createNotice(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const res = await client.query<RawNoticeRow>(
          `INSERT INTO broadcast_notices (tenant_id, created_by, title, message, severity, target_zone)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, tenant_id, created_by, title, message, severity, target_zone, is_active, created_at, updated_at`,
          [params.tenantId, params.createdBy, params.title, params.message, params.severity, params.targetZone]
        );
        return mapNotice(res.rows[0]);
      });
    },

    async dismissNotice(tenantId, noticeId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawNoticeRow>(
          `UPDATE broadcast_notices SET is_active = FALSE
           WHERE id = $1 AND tenant_id = $2
           RETURNING id, tenant_id, created_by, title, message, severity, target_zone, is_active, created_at, updated_at`,
          [noticeId, tenantId]
        );
        return res.rows[0] ? mapNotice(res.rows[0]) : null;
      });
    },

    async listSlaThresholds(tenantId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawSlaRow>(
          `SELECT id, tenant_id, category_name, department, target_hours, escalation_hours, created_at, updated_at
           FROM sla_thresholds WHERE tenant_id = $1 ORDER BY category_name ASC`,
          [tenantId]
        );
        return res.rows.map(mapSla);
      });
    },

    async upsertSlaThresholds(tenantId, thresholds) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const result: SlaThresholdRecord[] = [];
        for (const t of thresholds) {
          const res = await client.query<RawSlaRow>(
            `INSERT INTO sla_thresholds (tenant_id, category_name, department, target_hours, escalation_hours)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (tenant_id, category_name) DO UPDATE
               SET department = EXCLUDED.department,
                   target_hours = EXCLUDED.target_hours,
                   escalation_hours = EXCLUDED.escalation_hours
             RETURNING id, tenant_id, category_name, department, target_hours, escalation_hours, created_at, updated_at`,
            [tenantId, t.categoryName, t.department, t.targetHours, t.escalationHours]
          );
          if (res.rows[0]) result.push(mapSla(res.rows[0]));
        }
        return result;
      });
    },

    async getAnalytics(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const since = params.days
          ? `NOW() - INTERVAL '${Math.min(365, Math.max(1, params.days))} days'`
          : `'1970-01-01'::timestamptz`;

        const zoneClause = params.zone ? `AND c.zone = $2` : '';
        const qValues: unknown[] = [params.tenantId];
        if (params.zone) qValues.push(params.zone);

        // Backlog (open complaints)
        const backlogRes = await client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM complaints c
           WHERE c.tenant_id = $1 AND c.status NOT IN ('RESOLVED','CLOSED','REJECTED')
           ${zoneClause}`,
          qValues
        );

        // Average resolution hours
        const avgRes = await client.query<{ avg_hours: string | null }>(
          `SELECT EXTRACT(EPOCH FROM AVG(c.resolved_at - c.created_at)) / 3600 AS avg_hours
           FROM complaints c
           WHERE c.tenant_id = $1 AND c.resolved_at IS NOT NULL
           AND c.created_at >= ${since}
           ${zoneClause}`,
          qValues
        );

        // SLA compliance (resolved within deadline)
        const slaRes = await client.query<{ compliant: string; total: string }>(
          `SELECT
             COUNT(*) FILTER (WHERE c.resolved_at <= c.sla_deadline OR c.sla_deadline IS NULL)::text AS compliant,
             COUNT(*)::text AS total
           FROM complaints c
           WHERE c.tenant_id = $1 AND c.status IN ('RESOLVED','CLOSED')
           AND c.created_at >= ${since}
           ${zoneClause}`,
          qValues
        );

        // By status
        const statusRes = await client.query<{ status: string; total: string }>(
          `SELECT status, COUNT(*)::text AS total FROM complaints c
           WHERE c.tenant_id = $1 AND c.created_at >= ${since} ${zoneClause}
           GROUP BY status`,
          qValues
        );

        // By category
        const catRes = await client.query<{ category_name: string | null; total: string }>(
          `SELECT cat.name AS category_name, COUNT(*)::text AS total
           FROM complaints c
           LEFT JOIN complaint_categories cat ON cat.id = c.category_id
           WHERE c.tenant_id = $1 AND c.created_at >= ${since} ${zoneClause}
           GROUP BY cat.name`,
          qValues
        );

        // Staff
        const staffRes = await client.query<{ active: string; total: string }>(
          `SELECT
             COUNT(*) FILTER (WHERE status = 'ACTIVE')::text AS active,
             COUNT(*)::text AS total
           FROM staff_profiles WHERE tenant_id = $1`,
          [params.tenantId]
        );

        const totalSla = Number(slaRes.rows[0]?.total ?? 0);
        const compliantSla = Number(slaRes.rows[0]?.compliant ?? 0);
        const slaComplianceRate = totalSla > 0 ? Math.round((compliantSla / totalSla) * 100) : 100;

        const byStatus: Record<string, number> = {};
        for (const row of statusRes.rows) {
          byStatus[row.status] = Number(row.total);
        }

        const byCategory: Record<string, number> = {};
        for (const row of catRes.rows) {
          byCategory[row.category_name ?? 'Uncategorized'] = Number(row.total);
        }

        return {
          totalBacklog: Number(backlogRes.rows[0]?.total ?? 0),
          avgResolutionHours: Math.round(Number(avgRes.rows[0]?.avg_hours ?? 0) * 10) / 10,
          slaComplianceRate,
          activeStaff: Number(staffRes.rows[0]?.active ?? 0),
          totalStaff: Number(staffRes.rows[0]?.total ?? 0),
          byStatus,
          byCategory,
        };
      });
    },
  };
}
