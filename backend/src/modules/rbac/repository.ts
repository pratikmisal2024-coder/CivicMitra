import type { DatabaseManager } from '../../database/types.js';
import { withPlatformTransaction, withTenantTransaction } from '../../database/tenantContext.js';
import type {
  InvitationStatus,
  PermissionRecord,
  RbacAuditLogRecord,
  RoleRecord,
  RoleStatus,
  RoleWithPermissions,
  TenantInvitationRecord,
  TenantUserAccessRecord,
  TenantUserStatus,
} from './types.js';

export interface RbacRepository {
  isPlatformOperator(userId: string): Promise<boolean>;
  listPermissions(): Promise<PermissionRecord[]>;

  listRoles(tenantId: string): Promise<RoleWithPermissions[]>;
  findRoleById(tenantId: string, roleId: string): Promise<RoleWithPermissions | null>;
  findTenantRoleByKey(tenantId: string, key: string): Promise<RoleRecord | null>;
  createRole(params: {
    tenantId: string;
    key: string;
    name: string;
    description: string | null;
    permissions: string[];
    createdBy: string | null;
  }): Promise<RoleWithPermissions>;
  updateRole(params: {
    tenantId: string;
    roleId: string;
    name?: string;
    description?: string | null;
    status?: RoleStatus;
    permissions?: string[];
  }): Promise<RoleWithPermissions | null>;

  getMembershipRoles(tenantId: string, membershipId: string): Promise<RoleWithPermissions[]>;
  getMembershipDepartmentScopes(tenantId: string, membershipId: string): Promise<string[]>;
  replaceMembershipRolesAndScopes(params: {
    tenantId: string;
    membershipId: string;
    roleIds: string[];
    departmentScopeIds?: string[];
    assignedBy: string | null;
  }): Promise<void>;
  countActiveTenantAdmins(tenantId: string): Promise<number>;

  findMembershipAccess(
    tenantId: string,
    membershipId: string
  ): Promise<TenantUserAccessRecord | null>;
  listTenantUsers(params: {
    tenantId: string;
    search?: string;
    status?: TenantUserStatus;
    limit: number;
    offset: number;
  }): Promise<{ items: TenantUserAccessRecord[]; total: number }>;
  updateTenantUserStatus(
    tenantId: string,
    membershipId: string,
    status: TenantUserStatus
  ): Promise<TenantUserAccessRecord | null>;

  findPendingInvitationByEmail(
    tenantId: string,
    email: string
  ): Promise<TenantInvitationRecord | null>;
  findInvitationByTokenHash(tokenHash: string): Promise<TenantInvitationRecord | null>;
  findInvitationById(tenantId: string, id: string): Promise<TenantInvitationRecord | null>;
  listInvitations(params: {
    tenantId: string;
    status?: InvitationStatus;
  }): Promise<TenantInvitationRecord[]>;
  createInvitation(params: {
    tenantId: string;
    email: string;
    tokenHash: string;
    roleIds: string[];
    departmentIds: string[];
    invitedBy: string | null;
    expiresAt: Date;
  }): Promise<TenantInvitationRecord>;
  revokeInvitation(tenantId: string, id: string): Promise<TenantInvitationRecord | null>;
  acceptInvitationAtomic(params: {
    invitation: TenantInvitationRecord;
    existingUserId: string | null;
    newUser?: {
      fullName: string;
      mobileNumber: string;
      passwordHash: string;
    };
  }): Promise<{ userId: string; membershipId: string }>;

  findUserByEmail(email: string): Promise<{ id: string; email: string } | null>;
  findUserByMobile(mobileNumber: string): Promise<{ id: string } | null>;

  recordAuditLog(params: {
    tenantId: string;
    actorUserId: string | null;
    targetUserId?: string | null;
    action: string;
    outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
    beforeJson?: Record<string, unknown> | null;
    afterJson?: Record<string, unknown> | null;
    correlationId?: string | null;
  }): Promise<void>;
  listAuditLogs(tenantId: string, limit: number): Promise<RbacAuditLogRecord[]>;
}

function toIso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

interface RawRoleRow {
  id: string;
  tenant_id: string | null;
  key: string;
  name: string;
  description: string | null;
  is_system: boolean;
  status: RoleStatus;
  created_by: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawInviteRow {
  id: string;
  tenant_id: string;
  email: string;
  token_hash: string;
  role_ids: string[];
  department_ids: string[];
  status: InvitationStatus;
  invited_by: string | null;
  accepted_by: string | null;
  expires_at: string | Date;
  accepted_at: string | Date | null;
  revoked_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

function mapRole(row: RawRoleRow): RoleRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    key: row.key,
    name: row.name,
    description: row.description,
    isSystem: row.is_system,
    status: row.status,
    createdBy: row.created_by,
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

function mapInvite(row: RawInviteRow): TenantInvitationRecord {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    email: row.email,
    tokenHash: row.token_hash.trim(),
    roleIds: Array.isArray(row.role_ids) ? row.role_ids : [],
    departmentIds: Array.isArray(row.department_ids) ? row.department_ids : [],
    status: row.status,
    invitedBy: row.invited_by,
    acceptedBy: row.accepted_by,
    expiresAt: toIso(row.expires_at)!,
    acceptedAt: toIso(row.accepted_at),
    revokedAt: toIso(row.revoked_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

export function createPostgresRbacRepository(database: DatabaseManager): RbacRepository {
  async function attachPermissions(
    client: import('../../database/types.js').DatabaseClient,
    roles: RoleRecord[]
  ): Promise<RoleWithPermissions[]> {
    if (roles.length === 0) return [];
    const ids = roles.map((r) => r.id);
    const permsRes = await client.query<{ role_id: string; permission_key: string }>(
      `SELECT role_id, permission_key FROM role_permissions WHERE role_id = ANY($1::uuid[]) ORDER BY permission_key ASC`,
      [ids]
    );
    const map = new Map<string, string[]>();
    for (const row of permsRes.rows) {
      const list = map.get(row.role_id) ?? [];
      list.push(row.permission_key);
      map.set(row.role_id, list);
    }
    return roles.map((role) => ({ ...role, permissions: map.get(role.id) ?? [] }));
  }

  return {
    async isPlatformOperator(userId) {
      const res = await database.getPool().query<{ exists: boolean }>(
        `SELECT EXISTS(SELECT 1 FROM platform_operators WHERE user_id = $1 AND status = 'ACTIVE') AS exists`,
        [userId]
      );
      return Boolean(res.rows[0]?.exists);
    },

    async listPermissions() {
      const res = await database.getPool().query<PermissionRecord>(
        `SELECT key, resource, action, scope, description FROM permissions ORDER BY scope ASC, key ASC`
      );
      return res.rows;
    },

    async listRoles(tenantId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawRoleRow>(
          `SELECT id, tenant_id, key, name, description, is_system, status, created_by, created_at, updated_at
           FROM roles
           WHERE tenant_id IS NULL OR tenant_id = $1
           ORDER BY is_system DESC, name ASC`,
          [tenantId]
        );
        return attachPermissions(client, res.rows.map(mapRole));
      });
    },

    async findRoleById(tenantId, roleId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawRoleRow>(
          `SELECT id, tenant_id, key, name, description, is_system, status, created_by, created_at, updated_at
           FROM roles
           WHERE id = $1 AND (tenant_id IS NULL OR tenant_id = $2)
           LIMIT 1`,
          [roleId, tenantId]
        );
        if (!res.rows[0]) return null;
        const [hydrated] = await attachPermissions(client, [mapRole(res.rows[0])]);
        return hydrated;
      });
    },

    async findTenantRoleByKey(tenantId, key) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawRoleRow>(
          `SELECT id, tenant_id, key, name, description, is_system, status, created_by, created_at, updated_at
           FROM roles
           WHERE key = $1 AND (tenant_id IS NULL OR tenant_id = $2)
           LIMIT 1`,
          [key, tenantId]
        );
        return res.rows[0] ? mapRole(res.rows[0]) : null;
      });
    },

    async createRole(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const inserted = await client.query<RawRoleRow>(
          `INSERT INTO roles (tenant_id, key, name, description, is_system, status, created_by)
           VALUES ($1, $2, $3, $4, FALSE, 'ACTIVE', $5)
           RETURNING id, tenant_id, key, name, description, is_system, status, created_by, created_at, updated_at`,
          [params.tenantId, params.key, params.name, params.description, params.createdBy]
        );
        const role = mapRole(inserted.rows[0]);
        for (const permKey of params.permissions) {
          await client.query(
            `INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2)`,
            [role.id, permKey]
          );
        }
        return { ...role, permissions: [...params.permissions].sort() };
      });
    },

    async updateRole(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const sets: string[] = [];
        const values: unknown[] = [];
        if (params.name !== undefined) {
          values.push(params.name);
          sets.push(`name = $${values.length}`);
        }
        if (params.description !== undefined) {
          values.push(params.description);
          sets.push(`description = $${values.length}`);
        }
        if (params.status !== undefined) {
          values.push(params.status);
          sets.push(`status = $${values.length}`);
        }

        let roleRow: RawRoleRow | undefined;
        if (sets.length > 0) {
          values.push(params.roleId, params.tenantId);
          const updated = await client.query<RawRoleRow>(
            `UPDATE roles SET ${sets.join(', ')}
             WHERE id = $${values.length - 1} AND tenant_id = $${values.length} AND is_system = FALSE
             RETURNING id, tenant_id, key, name, description, is_system, status, created_by, created_at, updated_at`,
            values
          );
          roleRow = updated.rows[0];
        } else {
          const existing = await client.query<RawRoleRow>(
            `SELECT id, tenant_id, key, name, description, is_system, status, created_by, created_at, updated_at
             FROM roles WHERE id = $1 AND tenant_id = $2 AND is_system = FALSE LIMIT 1`,
            [params.roleId, params.tenantId]
          );
          roleRow = existing.rows[0];
        }
        if (!roleRow) return null;

        if (params.permissions !== undefined) {
          await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [params.roleId]);
          for (const permKey of params.permissions) {
            await client.query(
              `INSERT INTO role_permissions (role_id, permission_key) VALUES ($1, $2)`,
              [params.roleId, permKey]
            );
          }
        }

        const [hydrated] = await attachPermissions(client, [mapRole(roleRow)]);
        return hydrated;
      });
    },

    async getMembershipRoles(tenantId, membershipId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawRoleRow>(
          `SELECT r.id, r.tenant_id, r.key, r.name, r.description, r.is_system, r.status, r.created_by, r.created_at, r.updated_at
           FROM membership_roles mr
           INNER JOIN roles r ON r.id = mr.role_id
           WHERE mr.tenant_id = $1 AND mr.membership_id = $2 AND r.status = 'ACTIVE'`,
          [tenantId, membershipId]
        );
        return attachPermissions(client, res.rows.map(mapRole));
      });
    },

    async getMembershipDepartmentScopes(tenantId, membershipId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<{ department_id: string }>(
          `SELECT department_id FROM membership_department_scopes WHERE tenant_id = $1 AND membership_id = $2`,
          [tenantId, membershipId]
        );
        return res.rows.map((r) => r.department_id);
      });
    },

    async replaceMembershipRolesAndScopes(params) {
      await withTenantTransaction(database, params.tenantId, async (client) => {
        await client.query(
          `DELETE FROM membership_roles WHERE tenant_id = $1 AND membership_id = $2`,
          [params.tenantId, params.membershipId]
        );
        for (const roleId of params.roleIds) {
          await client.query(
            `INSERT INTO membership_roles (tenant_id, membership_id, role_id, assigned_by)
             VALUES ($1, $2, $3, $4)`,
            [params.tenantId, params.membershipId, roleId, params.assignedBy]
          );
        }

        if (params.departmentScopeIds !== undefined) {
          await client.query(
            `DELETE FROM membership_department_scopes WHERE tenant_id = $1 AND membership_id = $2`,
            [params.tenantId, params.membershipId]
          );
          for (const deptId of params.departmentScopeIds) {
            await client.query(
              `INSERT INTO membership_department_scopes (tenant_id, membership_id, department_id, assigned_by)
               VALUES ($1, $2, $3, $4)`,
              [params.tenantId, params.membershipId, deptId, params.assignedBy]
            );
          }
        }
      });
    },

    async countActiveTenantAdmins(tenantId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<{ total: string }>(
          `SELECT COUNT(DISTINCT m.id)::text AS total
           FROM tenant_memberships m
           INNER JOIN membership_roles mr ON mr.tenant_id = m.tenant_id AND mr.membership_id = m.id
           INNER JOIN roles r ON r.id = mr.role_id
           WHERE m.tenant_id = $1 AND m.status = 'ACTIVE' AND r.key = 'TENANT_ADMIN' AND r.status = 'ACTIVE'`,
          [tenantId]
        );
        return Number(res.rows[0]?.total ?? 0);
      });
    },

    async findMembershipAccess(tenantId, membershipId) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<{
          membership_id: string;
          tenant_id: string;
          user_id: string;
          full_name: string;
          email: string;
          mobile_number: string;
          account_status: string;
          membership_status: TenantUserStatus;
          joined_at: string | Date | null;
          created_at: string | Date;
        }>(
          `SELECT m.id AS membership_id, m.tenant_id, m.user_id, u.full_name, u.email,
                  u.mobile_number, u.account_status, m.status AS membership_status, m.joined_at, m.created_at
           FROM tenant_memberships m
           INNER JOIN users u ON u.id = m.user_id
           WHERE m.tenant_id = $1 AND m.id = $2
           LIMIT 1`,
          [tenantId, membershipId]
        );
        const r = res.rows[0];
        if (!r) return null;

        const rolesRes = await client.query<{ id: string; key: string; name: string; is_system: boolean }>(
          `SELECT r.id, r.key, r.name, r.is_system
           FROM membership_roles mr
           INNER JOIN roles r ON r.id = mr.role_id
           WHERE mr.tenant_id = $1 AND mr.membership_id = $2`,
          [tenantId, membershipId]
        );
        const scopesRes = await client.query<{ department_id: string }>(
          `SELECT department_id FROM membership_department_scopes WHERE tenant_id = $1 AND membership_id = $2`,
          [tenantId, membershipId]
        );

        return {
          membershipId: r.membership_id,
          tenantId: r.tenant_id,
          userId: r.user_id,
          fullName: r.full_name,
          email: r.email,
          mobileNumber: r.mobile_number,
          accountStatus: r.account_status,
          membershipStatus: r.membership_status,
          roles: rolesRes.rows.map((x) => ({
            id: x.id,
            key: x.key,
            name: x.name,
            isSystem: x.is_system,
          })),
          departmentScopeIds: scopesRes.rows.map((s) => s.department_id),
          joinedAt: toIso(r.joined_at),
          createdAt: toIso(r.created_at)!,
        };
      });
    },

    async listTenantUsers(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const clauses: string[] = [`m.tenant_id = $1`];
        const values: unknown[] = [params.tenantId];

        if (params.status) {
          values.push(params.status);
          clauses.push(`m.status = $${values.length}`);
        }
        if (params.search && params.search.trim()) {
          values.push(`%${params.search.trim()}%`);
          clauses.push(
            `(u.full_name ILIKE $${values.length} OR u.email ILIKE $${values.length} OR u.mobile_number ILIKE $${values.length})`
          );
        }

        const where = `WHERE ${clauses.join(' AND ')}`;
        const countRes = await client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM tenant_memberships m INNER JOIN users u ON u.id = m.user_id ${where}`,
          values
        );
        const total = Number(countRes.rows[0]?.total ?? 0);

        values.push(params.limit, params.offset);
        const rowsRes = await client.query<{
          membership_id: string;
          tenant_id: string;
          user_id: string;
          full_name: string;
          email: string;
          mobile_number: string;
          account_status: string;
          membership_status: TenantUserStatus;
          joined_at: string | Date | null;
          created_at: string | Date;
        }>(
          `SELECT m.id AS membership_id, m.tenant_id, m.user_id, u.full_name, u.email,
                  u.mobile_number, u.account_status, m.status AS membership_status, m.joined_at, m.created_at
           FROM tenant_memberships m
           INNER JOIN users u ON u.id = m.user_id
           ${where}
           ORDER BY m.created_at DESC
           LIMIT $${values.length - 1} OFFSET $${values.length}`,
          values
        );

        const membershipIds = rowsRes.rows.map((r) => r.membership_id);
        const rolesByMember = new Map<string, Array<{ id: string; key: string; name: string; isSystem: boolean }>>();
        const scopesByMember = new Map<string, string[]>();

        if (membershipIds.length > 0) {
          const rolesRes = await client.query<{
            membership_id: string;
            id: string;
            key: string;
            name: string;
            is_system: boolean;
          }>(
            `SELECT mr.membership_id, r.id, r.key, r.name, r.is_system
             FROM membership_roles mr
             INNER JOIN roles r ON r.id = mr.role_id
             WHERE mr.tenant_id = $1 AND mr.membership_id = ANY($2::uuid[])`,
            [params.tenantId, membershipIds]
          );
          for (const row of rolesRes.rows) {
            const list = rolesByMember.get(row.membership_id) ?? [];
            list.push({ id: row.id, key: row.key, name: row.name, isSystem: row.is_system });
            rolesByMember.set(row.membership_id, list);
          }

          const scopesRes = await client.query<{ membership_id: string; department_id: string }>(
            `SELECT membership_id, department_id
             FROM membership_department_scopes
             WHERE tenant_id = $1 AND membership_id = ANY($2::uuid[])`,
            [params.tenantId, membershipIds]
          );
          for (const row of scopesRes.rows) {
            const list = scopesByMember.get(row.membership_id) ?? [];
            list.push(row.department_id);
            scopesByMember.set(row.membership_id, list);
          }
        }

        return {
          total,
          items: rowsRes.rows.map((r) => ({
            membershipId: r.membership_id,
            tenantId: r.tenant_id,
            userId: r.user_id,
            fullName: r.full_name,
            email: r.email,
            mobileNumber: r.mobile_number,
            accountStatus: r.account_status,
            membershipStatus: r.membership_status,
            roles: rolesByMember.get(r.membership_id) ?? [],
            departmentScopeIds: scopesByMember.get(r.membership_id) ?? [],
            joinedAt: toIso(r.joined_at),
            createdAt: toIso(r.created_at)!,
          })),
        };
      });
    },

    async updateTenantUserStatus(tenantId, membershipId, status) {
      await withTenantTransaction(database, tenantId, async (client) => {
        await client.query(
          `UPDATE tenant_memberships SET status = $1 WHERE tenant_id = $2 AND id = $3`,
          [status, tenantId, membershipId]
        );
      });
      return this.findMembershipAccess(tenantId, membershipId);
    },

    async findPendingInvitationByEmail(tenantId, email) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawInviteRow>(
          `SELECT * FROM tenant_invitations WHERE tenant_id = $1 AND LOWER(email) = LOWER($2) AND status = 'PENDING' LIMIT 1`,
          [tenantId, email]
        );
        return res.rows[0] ? mapInvite(res.rows[0]) : null;
      });
    },

    async findInvitationByTokenHash(tokenHash) {
      return withPlatformTransaction(database, async (client) => {
        const res = await client.query<RawInviteRow>(
          `SELECT * FROM tenant_invitations WHERE token_hash = $1 LIMIT 1`,
          [tokenHash]
        );
        return res.rows[0] ? mapInvite(res.rows[0]) : null;
      });
    },

    async findInvitationById(tenantId, id) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawInviteRow>(
          `SELECT * FROM tenant_invitations WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
          [tenantId, id]
        );
        return res.rows[0] ? mapInvite(res.rows[0]) : null;
      });
    },

    async listInvitations(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const res = params.status
          ? await client.query<RawInviteRow>(
              `SELECT * FROM tenant_invitations WHERE tenant_id = $1 AND status = $2 ORDER BY created_at DESC`,
              [params.tenantId, params.status]
            )
          : await client.query<RawInviteRow>(
              `SELECT * FROM tenant_invitations WHERE tenant_id = $1 ORDER BY created_at DESC`,
              [params.tenantId]
            );
        return res.rows.map(mapInvite);
      });
    },

    async createInvitation(params) {
      return withTenantTransaction(database, params.tenantId, async (client) => {
        const res = await client.query<RawInviteRow>(
          `INSERT INTO tenant_invitations (tenant_id, email, token_hash, role_ids, department_ids, status, invited_by, expires_at)
           VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, 'PENDING', $6, $7)
           RETURNING *`,
          [
            params.tenantId,
            params.email,
            params.tokenHash,
            JSON.stringify(params.roleIds),
            JSON.stringify(params.departmentIds),
            params.invitedBy,
            params.expiresAt.toISOString(),
          ]
        );
        return mapInvite(res.rows[0]);
      });
    },

    async revokeInvitation(tenantId, id) {
      return withTenantTransaction(database, tenantId, async (client) => {
        const res = await client.query<RawInviteRow>(
          `UPDATE tenant_invitations
           SET status = 'REVOKED', revoked_at = NOW()
           WHERE tenant_id = $1 AND id = $2 AND status = 'PENDING'
           RETURNING *`,
          [tenantId, id]
        );
        return res.rows[0] ? mapInvite(res.rows[0]) : null;
      });
    },

    async acceptInvitationAtomic(params) {
      return withPlatformTransaction(database, async (client) => {
        const marked = await client.query<{ id: string }>(
          `UPDATE tenant_invitations
           SET status = 'ACCEPTED', accepted_at = NOW()
           WHERE id = $1 AND status = 'PENDING' AND expires_at > NOW()
           RETURNING id`,
          [params.invitation.id]
        );
        if (!marked.rows[0]) {
          throw new Error('INVITATION_RACE_CONFLICT');
        }

        let userId = params.existingUserId;
        if (!userId && params.newUser) {
          const userRes = await client.query<{ id: string }>(
            `INSERT INTO users (full_name, email, mobile_number, password_hash, role, account_status, email_verified)
             VALUES ($1, $2, $3, $4, 'OPERATOR', 'ACTIVE', TRUE)
             RETURNING id`,
            [
              params.newUser.fullName,
              params.invitation.email,
              params.newUser.mobileNumber,
              params.newUser.passwordHash,
            ]
          );
          userId = userRes.rows[0].id;
        }

        if (!userId) {
          throw new Error('MISSING_USER_FOR_INVITE');
        }

        await client.query(`UPDATE tenant_invitations SET accepted_by = $1 WHERE id = $2`, [
          userId,
          params.invitation.id,
        ]);

        // Determine fallback role_code column value for M02 compatibility
        const rolesRes = await client.query<{ key: string }>(
          `SELECT key FROM roles WHERE id = ANY($1::uuid[])`,
          [params.invitation.roleIds]
        );
        const roleKeys = rolesRes.rows.map((r) => r.key);
        const compatRoleCode = roleKeys.includes('TENANT_ADMIN')
          ? 'TENANT_ADMIN'
          : roleKeys.includes('SUPERVISOR')
          ? 'SUPERVISOR'
          : roleKeys.includes('CITIZEN')
          ? 'CITIZEN'
          : 'STAFF';

        const memberRes = await client.query<{ id: string }>(
          `INSERT INTO tenant_memberships (tenant_id, user_id, role_code, status, invited_by, joined_at)
           VALUES ($1, $2, $3, 'ACTIVE', $4, NOW())
           ON CONFLICT (tenant_id, user_id) DO UPDATE SET status = 'ACTIVE', joined_at = COALESCE(tenant_memberships.joined_at, NOW())
           RETURNING id`,
          [params.invitation.tenantId, userId, compatRoleCode, params.invitation.invitedBy]
        );
        const membershipId = memberRes.rows[0].id;

        for (const roleId of params.invitation.roleIds) {
          await client.query(
            `INSERT INTO membership_roles (tenant_id, membership_id, role_id, assigned_by)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT DO NOTHING`,
            [params.invitation.tenantId, membershipId, roleId, params.invitation.invitedBy]
          );
        }
        for (const deptId of params.invitation.departmentIds) {
          await client.query(
            `INSERT INTO membership_department_scopes (tenant_id, membership_id, department_id, assigned_by)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT DO NOTHING`,
            [params.invitation.tenantId, membershipId, deptId, params.invitation.invitedBy]
          );
        }

        return { userId, membershipId };
      });
    },

    async findUserByEmail(email) {
      const res = await database
        .getPool()
        .query<{ id: string; email: string }>(
          `SELECT id, email FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
          [email]
        );
      return res.rows[0] ?? null;
    },

    async findUserByMobile(mobileNumber) {
      const res = await database
        .getPool()
        .query<{ id: string }>(`SELECT id FROM users WHERE mobile_number = $1 LIMIT 1`, [
          mobileNumber,
        ]);
      return res.rows[0] ?? null;
    },

    async recordAuditLog(params) {
      await withTenantTransaction(database, params.tenantId, async (client) => {
        await client.query(
          `INSERT INTO rbac_audit_logs (
             tenant_id, actor_user_id, target_user_id, action, outcome, before_json, after_json, correlation_id
           ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
          [
            params.tenantId,
            params.actorUserId,
            params.targetUserId ?? null,
            params.action,
            params.outcome,
            params.beforeJson ? JSON.stringify(params.beforeJson) : null,
            params.afterJson ? JSON.stringify(params.afterJson) : null,
            params.correlationId ?? null,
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
          target_user_id: string | null;
          action: string;
          outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
          before_json: Record<string, unknown> | null;
          after_json: Record<string, unknown> | null;
          correlation_id: string | null;
          created_at: string | Date;
        }>(
          `SELECT id, tenant_id, actor_user_id, target_user_id, action, outcome, before_json, after_json, correlation_id, created_at
           FROM rbac_audit_logs
           WHERE tenant_id = $1
           ORDER BY created_at DESC
           LIMIT $2`,
          [tenantId, limit]
        );
        return res.rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id,
          actorUserId: r.actor_user_id,
          targetUserId: r.target_user_id,
          action: r.action,
          outcome: r.outcome,
          beforeJson: r.before_json,
          afterJson: r.after_json,
          correlationId: r.correlation_id,
          createdAt: toIso(r.created_at)!,
        }));
      });
    },
  };
}
