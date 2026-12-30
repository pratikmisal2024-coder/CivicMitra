import type { DatabaseManager } from '../../database/types.js';
import {
  withPlatformTransaction,
  withTenantTransaction,
  withUserIdentityTransaction,
} from '../../database/tenantContext.js';
import type {
  MembershipRoleCode,
  MembershipStatus,
  OrganizationType,
  PublicTenantSummary,
  TenantAuditLogRecord,
  TenantConfigRecord,
  TenantMembershipRecord,
  TenantMembershipWithUser,
  TenantRecord,
  TenantStatus,
  TenantWithConfig,
  UserTenantMembershipSummary,
} from './types.js';
import type {
  CreateTenantInput,
  UpdateTenantConfigInput,
  UpdateTenantProfileInput,
} from './validators.js';

export interface ListTenantsParams {
  search?: string;
  status?: TenantStatus;
  organizationType?: OrganizationType;
  limit: number;
  offset: number;
}

export interface ListMembershipsParams {
  tenantId: string;
  search?: string;
  roleCode?: MembershipRoleCode;
  status?: MembershipStatus;
  limit: number;
  offset: number;
}

export interface CreateAuditParams {
  tenantId: string;
  actorUserId: string | null;
  action: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  previousState?: string | null;
  nextState?: string | null;
  reason?: string | null;
  correlationId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface TenantRepository {
  listPublicActiveTenants(): Promise<PublicTenantSummary[]>;
  listUserMemberships(userId: string): Promise<UserTenantMembershipSummary[]>;

  createTenantWithDefaultConfig(
    input: CreateTenantInput,
    createdBy: string | null
  ): Promise<TenantWithConfig>;
  findTenantById(id: string): Promise<TenantRecord | null>;
  findTenantBySlug(slug: string): Promise<TenantRecord | null>;
  findTenantByCode(code: string): Promise<TenantRecord | null>;
  getTenantWithConfig(id: string, usePlatformScope?: boolean): Promise<TenantWithConfig | null>;
  listTenants(params: ListTenantsParams): Promise<{ items: TenantRecord[]; total: number }>;
  updateTenantStatus(params: {
    id: string;
    status: TenantStatus;
    reason: string | null;
  }): Promise<TenantRecord | null>;
  updateTenantProfile(id: string, patch: UpdateTenantProfileInput): Promise<TenantRecord | null>;
  updateTenantConfig(
    tenantId: string,
    patch: UpdateTenantConfigInput
  ): Promise<{ updated: TenantConfigRecord | null; currentVersion: number | null }>;

  findMembership(tenantId: string, userId: string): Promise<TenantMembershipRecord | null>;
  findMembershipById(tenantId: string, membershipId: string): Promise<TenantMembershipRecord | null>;
  countActiveTenantAdmins(tenantId: string): Promise<number>;
  findUserSummaryById(userId: string): Promise<{
    id: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    accountStatus: string;
  } | null>;
  findUserSummaryByEmail(email: string): Promise<{
    id: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    accountStatus: string;
  } | null>;
  createMembership(params: {
    tenantId: string;
    userId: string;
    roleCode: MembershipRoleCode;
    status: MembershipStatus;
    invitedBy: string | null;
  }): Promise<TenantMembershipWithUser>;
  updateMembership(
    tenantId: string,
    membershipId: string,
    patch: { roleCode?: MembershipRoleCode; status?: MembershipStatus }
  ): Promise<TenantMembershipWithUser | null>;
  listMemberships(
    params: ListMembershipsParams
  ): Promise<{ items: TenantMembershipWithUser[]; total: number }>;

  recordAuditLog(params: CreateAuditParams, usePlatformScope?: boolean): Promise<void>;
  listAuditLogs(tenantId: string, limit: number): Promise<TenantAuditLogRecord[]>;
}

function toIso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

interface RawTenantRow {
  id: string;
  slug: string;
  code: string;
  name: string;
  organization_type: OrganizationType;
  status: TenantStatus;
  contact_email: string;
  contact_phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  suspension_reason: string | null;
  activated_at: string | Date | null;
  suspended_at: string | Date | null;
  created_by: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawConfigRow {
  tenant_id: string;
  timezone: string;
  default_locale: string;
  complaint_ref_prefix: string;
  allow_public_registration: boolean;
  branding_json: Record<string, unknown>;
  settings_json: Record<string, unknown>;
  config_version: number;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawMembershipRow {
  id: string;
  tenant_id: string;
  user_id: string;
  role_code: MembershipRoleCode;
  status: MembershipStatus;
  invited_by: string | null;
  joined_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawMembershipWithUserRow extends RawMembershipRow {
  user_full_name: string;
  user_email: string;
  user_mobile_number: string;
  user_account_status: string;
}

function mapTenant(row: RawTenantRow): TenantRecord {
  return {
    id: row.id,
    slug: row.slug,
    code: row.code,
    name: row.name,
    organizationType: row.organization_type,
    status: row.status,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    address: row.address,
    city: row.city,
    state: row.state,
    suspensionReason: row.suspension_reason,
    activatedAt: toIso(row.activated_at),
    suspendedAt: toIso(row.suspended_at),
    createdBy: row.created_by,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapConfig(row: RawConfigRow): TenantConfigRecord {
  return {
    tenantId: row.tenant_id,
    timezone: row.timezone,
    defaultLocale: row.default_locale,
    complaintRefPrefix: row.complaint_ref_prefix,
    allowPublicRegistration: row.allow_public_registration,
    branding: row.branding_json ?? {},
    settings: row.settings_json ?? {},
    configVersion: row.config_version,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapMembership(row: RawMembershipRow): TenantMembershipRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    userId: row.user_id,
    roleCode: row.role_code,
    status: row.status,
    invitedBy: row.invited_by,
    joinedAt: toIso(row.joined_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapMembershipWithUser(row: RawMembershipWithUserRow): TenantMembershipWithUser {
  return {
    ...mapMembership(row),
    user: {
      id: row.user_id,
      fullName: row.user_full_name,
      email: row.user_email,
      mobileNumber: row.user_mobile_number,
      accountStatus: row.user_account_status,
    },
  };
}

const TENANT_COLS = `
  id, slug, code, name, organization_type, status, contact_email, contact_phone,
  address, city, state, suspension_reason, activated_at, suspended_at, created_by,
  created_at, updated_at
`;

const CONFIG_COLS = `
  tenant_id, timezone, default_locale, complaint_ref_prefix, allow_public_registration,
  branding_json, settings_json, config_version, created_at, updated_at
`;

export function createPostgresTenantRepository(database: DatabaseManager): TenantRepository {
  return {
    async listPublicActiveTenants() {
      return withPlatformTransaction(database, async (client) => {
        const res = await client.query<{
          id: string;
          slug: string;
          code: string;
          name: string;
          organization_type: OrganizationType;
          city: string | null;
          state: string | null;
        }>(
          `SELECT t.id, t.slug, t.code, t.name, t.organization_type, t.city, t.state
           FROM tenants t
           INNER JOIN tenant_configurations c ON c.tenant_id = t.id
           WHERE t.status = 'ACTIVE' AND c.allow_public_registration = TRUE
           ORDER BY t.name ASC`
        );
        return res.rows.map((r) => ({
          id: r.id,
          slug: r.slug,
          code: r.code,
          name: r.name,
          organizationType: r.organization_type,
          city: r.city,
          state: r.state,
        }));
      });
    },

    async listUserMemberships(userId) {
      return withUserIdentityTransaction(database, userId, async (client) => {
        const res = await client.query<{
          membership_id: string;
          role_code: MembershipRoleCode;
          membership_status: MembershipStatus;
          joined_at: string | Date | null;
          tenant_id: string;
          tenant_slug: string;
          tenant_code: string;
          tenant_name: string;
          organization_type: OrganizationType;
          tenant_status: TenantStatus;
          city: string | null;
          state: string | null;
        }>(
          `SELECT
             m.id AS membership_id,
             m.role_code,
             m.status AS membership_status,
             m.joined_at,
             t.id AS tenant_id,
             t.slug AS tenant_slug,
             t.code AS tenant_code,
             t.name AS tenant_name,
             t.organization_type,
             t.status AS tenant_status,
             t.city,
             t.state
           FROM tenant_memberships m
           INNER JOIN tenants t ON t.id = m.tenant_id
           WHERE m.user_id = $1 AND m.status <> 'REMOVED'
           ORDER BY t.name ASC`,
          [userId]
        );
        return res.rows.map((r) => ({
          membershipId: r.membership_id,
          roleCode: r.role_code,
          membershipStatus: r.membership_status,
          joinedAt: toIso(r.joined_at),
          tenant: {
            id: r.tenant_id,
            slug: r.tenant_slug,
            code: r.tenant_code,
            name: r.tenant_name,
            organizationType: r.organization_type,
            status: r.tenant_status,
            city: r.city,
            state: r.state,
          },
        }));
      });
    },

    async createTenantWithDefaultConfig(input, createdBy) {
      return withPlatformTransaction(database, async (client) => {
        const tenantRes = await client.query<RawTenantRow>(
          `INSERT INTO tenants (
             slug, code, name, organization_type, status, contact_email, contact_phone,
             address, city, state, activated_at, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           RETURNING ${TENANT_COLS}`,
          [
            input.slug,
            input.code,
            input.name,
            input.organizationType,
            input.initialStatus,
            input.contactEmail,
            input.contactPhone,
            input.address,
            input.city,
            input.state,
            input.initialStatus === 'ACTIVE' ? new Date().toISOString() : null,
            createdBy,
          ]
        );
        const tenant = mapTenant(tenantRes.rows[0]);
        const safePrefix = input.code.replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'CM';
        const cfgRes = await client.query<RawConfigRow>(
          `INSERT INTO tenant_configurations (tenant_id, complaint_ref_prefix)
           VALUES ($1, $2)
           RETURNING ${CONFIG_COLS}`,
          [tenant.id, safePrefix.length >= 2 ? safePrefix : 'CM']
        );
        return { tenant, config: mapConfig(cfgRes.rows[0]), membershipCount: 0 };
      });
    },

    async findTenantById(id) {
      const res = await database.getPool().query<RawTenantRow>(
        `SELECT ${TENANT_COLS} FROM tenants WHERE id = $1 LIMIT 1`,
        [id]
      );
      return res.rows[0] ? mapTenant(res.rows[0]) : null;
    },

    async findTenantBySlug(slug) {
      const res = await database.getPool().query<RawTenantRow>(
        `SELECT ${TENANT_COLS} FROM tenants WHERE LOWER(slug) = LOWER($1) LIMIT 1`,
        [slug]
      );
      return res.rows[0] ? mapTenant(res.rows[0]) : null;
    },

    async findTenantByCode(code) {
      const res = await database.getPool().query<RawTenantRow>(
        `SELECT ${TENANT_COLS} FROM tenants WHERE UPPER(code) = UPPER($1) LIMIT 1`,
        [code]
      );
      return res.rows[0] ? mapTenant(res.rows[0]) : null;
    },

    async getTenantWithConfig(id, usePlatformScope = false) {
      const runner = <T>(fn: (client: import('../../database/types.js').DatabaseClient) => Promise<T>) =>
        usePlatformScope
          ? withPlatformTransaction(database, fn)
          : withTenantTransaction(database, id, fn);

      return runner(async (client) => {
        const tenantRes = await client.query<RawTenantRow>(
          `SELECT ${TENANT_COLS} FROM tenants WHERE id = $1 LIMIT 1`,
          [id]
        );
        if (!tenantRes.rows[0]) return null;

        const cfgRes = await client.query<RawConfigRow>(
          `SELECT ${CONFIG_COLS} FROM tenant_configurations WHERE tenant_id = $1 LIMIT 1`,
          [id]
        );
        const countRes = await client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM tenant_memberships WHERE tenant_id = $1 AND status <> 'REMOVED'`,
          [id]
        );

        return {
          tenant: mapTenant(tenantRes.rows[0]),
          config: mapConfig(cfgRes.rows[0]),
          membershipCount: Number(countRes.rows[0]?.total ?? 0),
        };
      });
    },

    async listTenants(params) {
      const clauses: string[] = [];
      const values: unknown[] = [];

      if (params.status) {
        values.push(params.status);
        clauses.push(`status = $${values.length}`);
      }
      if (params.organizationType) {
        values.push(params.organizationType);
        clauses.push(`organization_type = $${values.length}`);
      }
      if (params.search && params.search.trim().length > 0) {
        values.push(`%${params.search.trim()}%`);
        clauses.push(
          `(name ILIKE $${values.length} OR slug ILIKE $${values.length} OR code ILIKE $${values.length} OR COALESCE(city, '') ILIKE $${values.length})`
        );
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
      const countRes = await database
        .getPool()
        .query<{ total: string }>(`SELECT COUNT(*)::text AS total FROM tenants ${where}`, values);
      const total = Number(countRes.rows[0]?.total ?? 0);

      values.push(params.limit, params.offset);
      const rowsRes = await database.getPool().query<RawTenantRow>(
        `SELECT ${TENANT_COLS} FROM tenants ${where} ORDER BY created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values
      );
      return { items: rowsRes.rows.map(mapTenant), total };
    },

    async updateTenantStatus(params) {
      const sets = [`status = $1`, `suspension_reason = $2`];
      const values: unknown[] = [params.status, params.reason];

      if (params.status === 'ACTIVE') {
        sets.push(`activated_at = COALESCE(activated_at, NOW())`, `suspended_at = NULL`, `suspension_reason = NULL`);
        values[1] = null;
      } else if (params.status === 'SUSPENDED') {
        sets.push(`suspended_at = NOW()`);
      }

      values.push(params.id);
      const res = await database.getPool().query<RawTenantRow>(
        `UPDATE tenants SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING ${TENANT_COLS}`,
        values
      );
      return res.rows[0] ? mapTenant(res.rows[0]) : null;
    },

    async updateTenantProfile(id, patch) {
      const sets: string[] = [];
      const values: unknown[] = [];
      const add = (col: string, val: unknown) => {
        values.push(val);
        sets.push(`${col} = $${values.length}`);
      };

      if (patch.name !== undefined) add('name', patch.name);
      if (patch.contactEmail !== undefined) add('contact_email', patch.contactEmail);
      if (patch.contactPhone !== undefined) add('contact_phone', patch.contactPhone);
      if (patch.address !== undefined) add('address', patch.address);
      if (patch.city !== undefined) add('city', patch.city);
      if (patch.state !== undefined) add('state', patch.state);

      if (sets.length === 0) return this.findTenantById(id);

      values.push(id);
      const res = await database.getPool().query<RawTenantRow>(
        `UPDATE tenants SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING ${TENANT_COLS}`,
        values
      );
      return res.rows[0] ? mapTenant(res.rows[0]) : null;
    },

    async updateTenantConfig(tenantId, patch) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const sets: string[] = [`config_version = config_version + 1`];
        const values: unknown[] = [];
        const add = (col: string, val: unknown, cast = '') => {
          values.push(val);
          sets.push(`${col} = $${values.length}${cast}`);
        };

        if (patch.timezone !== undefined) add('timezone', patch.timezone);
        if (patch.defaultLocale !== undefined) add('default_locale', patch.defaultLocale);
        if (patch.complaintRefPrefix !== undefined)
          add('complaint_ref_prefix', patch.complaintRefPrefix);
        if (patch.allowPublicRegistration !== undefined)
          add('allow_public_registration', patch.allowPublicRegistration);
        if (patch.branding !== undefined) add('branding_json', JSON.stringify(patch.branding), '::jsonb');
        if (patch.settings !== undefined) add('settings_json', JSON.stringify(patch.settings), '::jsonb');

        values.push(tenantId, patch.expectedVersion);
        const res = await client.query<RawConfigRow>(
          `UPDATE tenant_configurations
           SET ${sets.join(', ')}
           WHERE tenant_id = $${values.length - 1} AND config_version = $${values.length}
           RETURNING ${CONFIG_COLS}`,
          values
        );

        if (res.rows[0]) {
          return { updated: mapConfig(res.rows[0]), currentVersion: res.rows[0].config_version };
        }

        const currentRes = await client.query<{ config_version: number }>(
          `SELECT config_version FROM tenant_configurations WHERE tenant_id = $1 LIMIT 1`,
          [tenantId]
        );
        return {
          updated: null,
          currentVersion: currentRes.rows[0]?.config_version ?? null,
        };
      });
    },

    async findMembership(tenantId, userId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawMembershipRow>(
          `SELECT id, tenant_id, user_id, role_code, status, invited_by, joined_at, created_at, updated_at
           FROM tenant_memberships
           WHERE tenant_id = $1 AND user_id = $2
           LIMIT 1`,
          [tenantId, userId]
        );
        return res.rows[0] ? mapMembership(res.rows[0]) : null;
      });
    },

    async findMembershipById(tenantId, membershipId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawMembershipRow>(
          `SELECT id, tenant_id, user_id, role_code, status, invited_by, joined_at, created_at, updated_at
           FROM tenant_memberships
           WHERE tenant_id = $1 AND id = $2
           LIMIT 1`,
          [tenantId, membershipId]
        );
        return res.rows[0] ? mapMembership(res.rows[0]) : null;
      });
    },

    async countActiveTenantAdmins(tenantId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total
           FROM tenant_memberships
           WHERE tenant_id = $1 AND role_code = 'TENANT_ADMIN' AND status = 'ACTIVE'`,
          [tenantId]
        );
        return Number(res.rows[0]?.total ?? 0);
      });
    },

    async findUserSummaryById(userId) {
      const res = await database.getPool().query<{
        id: string;
        full_name: string;
        email: string;
        mobile_number: string;
        account_status: string;
      }>(
        `SELECT id, full_name, email, mobile_number, account_status FROM users WHERE id = $1 LIMIT 1`,
        [userId]
      );
      const r = res.rows[0];
      return r
        ? {
            id: r.id,
            fullName: r.full_name,
            email: r.email,
            mobileNumber: r.mobile_number,
            accountStatus: r.account_status,
          }
        : null;
    },

    async findUserSummaryByEmail(email) {
      const res = await database.getPool().query<{
        id: string;
        full_name: string;
        email: string;
        mobile_number: string;
        account_status: string;
      }>(
        `SELECT id, full_name, email, mobile_number, account_status FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [email]
      );
      const r = res.rows[0];
      return r
        ? {
            id: r.id,
            fullName: r.full_name,
            email: r.email,
            mobileNumber: r.mobile_number,
            accountStatus: r.account_status,
          }
        : null;
    },

    async createMembership(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const inserted = await client.query<RawMembershipRow>(
          `INSERT INTO tenant_memberships (tenant_id, user_id, role_code, status, invited_by, joined_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, tenant_id, user_id, role_code, status, invited_by, joined_at, created_at, updated_at`,
          [
            params.tenantId,
            params.userId,
            params.roleCode,
            params.status,
            params.invitedBy,
            params.status === 'ACTIVE' ? new Date().toISOString() : null,
          ]
        );
        const rowRes = await client.query<RawMembershipWithUserRow>(
          `SELECT m.id, m.tenant_id, m.user_id, m.role_code, m.status, m.invited_by, m.joined_at, m.created_at, m.updated_at,
                  u.full_name AS user_full_name, u.email AS user_email, u.mobile_number AS user_mobile_number, u.account_status AS user_account_status
           FROM tenant_memberships m
           INNER JOIN users u ON u.id = m.user_id
           WHERE m.id = $1 AND m.tenant_id = $2
           LIMIT 1`,
          [inserted.rows[0].id, params.tenantId]
        );
        return mapMembershipWithUser(rowRes.rows[0]);
      });
    },

    async updateMembership(tenantId, membershipId, patch) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const sets: string[] = [];
        const values: unknown[] = [];

        if (patch.roleCode !== undefined) {
          values.push(patch.roleCode);
          sets.push(`role_code = $${values.length}`);
        }
        if (patch.status !== undefined) {
          values.push(patch.status);
          sets.push(`status = $${values.length}`);
          if (patch.status === 'ACTIVE') {
            sets.push(`joined_at = COALESCE(joined_at, NOW())`);
          }
        }
        if (sets.length === 0) return null;

        values.push(tenantId, membershipId);
        const updated = await client.query<{ id: string }>(
          `UPDATE tenant_memberships
           SET ${sets.join(', ')}
           WHERE tenant_id = $${values.length - 1} AND id = $${values.length}
           RETURNING id`,
          values
        );
        if (!updated.rows[0]) return null;

        const rowRes = await client.query<RawMembershipWithUserRow>(
          `SELECT m.id, m.tenant_id, m.user_id, m.role_code, m.status, m.invited_by, m.joined_at, m.created_at, m.updated_at,
                  u.full_name AS user_full_name, u.email AS user_email, u.mobile_number AS user_mobile_number, u.account_status AS user_account_status
           FROM tenant_memberships m
           INNER JOIN users u ON u.id = m.user_id
           WHERE m.id = $1 AND m.tenant_id = $2
           LIMIT 1`,
          [membershipId, tenantId]
        );
        return rowRes.rows[0] ? mapMembershipWithUser(rowRes.rows[0]) : null;
      });
    },

    async listMemberships(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const clauses: string[] = [`m.tenant_id = $1`];
        const values: unknown[] = [params.tenantId];

        if (params.roleCode) {
          values.push(params.roleCode);
          clauses.push(`m.role_code = $${values.length}`);
        }
        if (params.status) {
          values.push(params.status);
          clauses.push(`m.status = $${values.length}`);
        }
        if (params.search && params.search.trim().length > 0) {
          values.push(`%${params.search.trim()}%`);
          clauses.push(
            `(u.full_name ILIKE $${values.length} OR u.email ILIKE $${values.length} OR u.mobile_number ILIKE $${values.length})`
          );
        }

        const where = `WHERE ${clauses.join(' AND ')}`;
        const countRes = await client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total
           FROM tenant_memberships m
           INNER JOIN users u ON u.id = m.user_id
           ${where}`,
          values
        );
        const total = Number(countRes.rows[0]?.total ?? 0);

        values.push(params.limit, params.offset);
        const rowsRes = await client.query<RawMembershipWithUserRow>(
          `SELECT m.id, m.tenant_id, m.user_id, m.role_code, m.status, m.invited_by, m.joined_at, m.created_at, m.updated_at,
                  u.full_name AS user_full_name, u.email AS user_email, u.mobile_number AS user_mobile_number, u.account_status AS user_account_status
           FROM tenant_memberships m
           INNER JOIN users u ON u.id = m.user_id
           ${where}
           ORDER BY m.created_at DESC
           LIMIT $${values.length - 1} OFFSET $${values.length}`,
          values
        );
        return { items: rowsRes.rows.map(mapMembershipWithUser), total };
      });
    },

    async recordAuditLog(params, usePlatformScope = false) {
      const runner = <T>(fn: (client: import('../../database/types.js').DatabaseClient) => Promise<T>) =>
        usePlatformScope
          ? withPlatformTransaction(database, fn)
          : withTenantTransaction(database, params.tenantId, fn);

      await runner(async (client) => {
        await client.query(
          `INSERT INTO tenant_audit_logs (
             tenant_id, actor_user_id, action, outcome, previous_state, next_state,
             reason, correlation_id, metadata
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
          [
            params.tenantId,
            params.actorUserId,
            params.action,
            params.outcome,
            params.previousState ?? null,
            params.nextState ?? null,
            params.reason ?? null,
            params.correlationId ?? null,
            JSON.stringify(params.metadata ?? {}),
          ]
        );
      });
    },

    async listAuditLogs(tenantId, limit) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<{
          id: string;
          tenant_id: string;
          actor_user_id: string | null;
          action: string;
          outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
          previous_state: string | null;
          next_state: string | null;
          reason: string | null;
          correlation_id: string | null;
          metadata: Record<string, unknown>;
          created_at: string | Date;
        }>(
          `SELECT id, tenant_id, actor_user_id, action, outcome, previous_state, next_state,
                  reason, correlation_id, metadata, created_at
           FROM tenant_audit_logs
           WHERE tenant_id = $1
           ORDER BY created_at DESC
           LIMIT $2`,
          [tenantId, limit]
        );
        return res.rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id,
          actorUserId: r.actor_user_id,
          action: r.action,
          outcome: r.outcome,
          previousState: r.previous_state,
          nextState: r.next_state,
          reason: r.reason,
          correlationId: r.correlation_id,
          metadata: r.metadata ?? {},
          createdAt: toIso(r.created_at)!,
        }));
      });
    },
  };
}
