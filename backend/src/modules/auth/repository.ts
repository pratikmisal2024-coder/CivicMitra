import type { DatabaseManager } from '../../database/types.js';
import type {
  AccountStatus,
  AuthAuditLogRecord,
  PasswordResetTokenRecord,
  SessionRecord,
  UserRecord,
  UserRole,
} from './types.js';

export interface CreateUserParams {
  fullName: string;
  email: string;
  mobileNumber: string;
  passwordHash: string;
  role: UserRole;
  accountStatus?: AccountStatus;
  emailVerified?: boolean;
  mobileVerified?: boolean;
}

export interface CreateSessionParams {
  userId: string;
  tokenHash: string;
  rememberMe: boolean;
  ipAddress?: string;
  userAgent?: string;
  expiresAt: Date;
}

export interface CreateAuditLogParams {
  actorUserId?: string | null;
  targetUserId?: string | null;
  eventType: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

export interface ListCitizensParams {
  search?: string;
  status?: AccountStatus;
  limit: number;
  offset: number;
}

export interface AuthRepository {
  findUserById(id: string): Promise<UserRecord | null>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserByMobile(mobileNumber: string): Promise<UserRecord | null>;
  createUser(params: CreateUserParams): Promise<UserRecord>;
  updateLastLogin(userId: string): Promise<void>;
  updateUserProfile(
    userId: string,
    patch: { fullName?: string; mobileNumber?: string }
  ): Promise<UserRecord | null>;
  updateUserStatus(userId: string, accountStatus: AccountStatus): Promise<UserRecord | null>;
  updateUserPassword(userId: string, passwordHash: string): Promise<void>;
  listCitizens(params: ListCitizensParams): Promise<{ items: UserRecord[]; total: number }>;

  createSession(params: CreateSessionParams): Promise<SessionRecord>;
  findActiveSessionWithUser(
    tokenHash: string
  ): Promise<{ session: SessionRecord; user: UserRecord } | null>;
  revokeSessionByTokenHash(tokenHash: string): Promise<void>;
  revokeAllUserSessions(userId: string): Promise<void>;

  createPasswordResetToken(params: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<PasswordResetTokenRecord>;
  findValidPasswordResetToken(tokenHash: string): Promise<PasswordResetTokenRecord | null>;
  markPasswordResetTokenUsed(id: string): Promise<void>;

  recordAuditLog(params: CreateAuditLogParams): Promise<void>;
  listAuditLogs(limit: number): Promise<AuthAuditLogRecord[]>;
}

interface RawUserRow {
  id: string;
  full_name: string;
  email: string;
  mobile_number: string;
  password_hash: string;
  role: UserRole;
  account_status: AccountStatus;
  email_verified: boolean;
  mobile_verified: boolean;
  last_login_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

interface RawSessionRow {
  session_id: string;
  session_user_id: string;
  session_token_hash: string;
  session_remember_me: boolean;
  session_ip_address: string | null;
  session_user_agent: string | null;
  session_expires_at: string | Date;
  session_revoked_at: string | Date | null;
  session_created_at: string | Date;
}

function toIso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapUserRow(row: RawUserRow): UserRecord {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    mobileNumber: row.mobile_number,
    passwordHash: row.password_hash,
    role: row.role,
    accountStatus: row.account_status,
    emailVerified: row.email_verified,
    mobileVerified: row.mobile_verified,
    lastLoginAt: toIso(row.last_login_at),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

const USER_COLUMNS = `
  id, full_name, email, mobile_number, password_hash, role, account_status,
  email_verified, mobile_verified, last_login_at, created_at, updated_at
`;

export function createPostgresAuthRepository(database: DatabaseManager): AuthRepository {
  return {
    async findUserById(id) {
      const result = await database.getPool().query<RawUserRow>(
        `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 LIMIT 1`,
        [id]
      );
      return result.rows[0] ? mapUserRow(result.rows[0]) : null;
    },

    async findUserByEmail(email) {
      const result = await database.getPool().query<RawUserRow>(
        `SELECT ${USER_COLUMNS} FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [email]
      );
      return result.rows[0] ? mapUserRow(result.rows[0]) : null;
    },

    async findUserByMobile(mobileNumber) {
      const result = await database.getPool().query<RawUserRow>(
        `SELECT ${USER_COLUMNS} FROM users WHERE mobile_number = $1 LIMIT 1`,
        [mobileNumber]
      );
      return result.rows[0] ? mapUserRow(result.rows[0]) : null;
    },

    async createUser(params) {
      const result = await database.getPool().query<RawUserRow>(
        `INSERT INTO users (
           full_name, email, mobile_number, password_hash, role,
           account_status, email_verified, mobile_verified
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING ${USER_COLUMNS}`,
        [
          params.fullName,
          params.email,
          params.mobileNumber,
          params.passwordHash,
          params.role,
          params.accountStatus ?? 'ACTIVE',
          params.emailVerified ?? false,
          params.mobileVerified ?? false,
        ]
      );
      return mapUserRow(result.rows[0]);
    },

    async updateLastLogin(userId) {
      await database
        .getPool()
        .query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userId]);
    },

    async updateUserProfile(userId, patch) {
      const sets: string[] = [];
      const values: unknown[] = [];
      if (patch.fullName !== undefined) {
        values.push(patch.fullName);
        sets.push(`full_name = $${values.length}`);
      }
      if (patch.mobileNumber !== undefined) {
        values.push(patch.mobileNumber);
        sets.push(`mobile_number = $${values.length}`);
      }
      if (sets.length === 0) {
        return this.findUserById(userId);
      }
      values.push(userId);
      const result = await database.getPool().query<RawUserRow>(
        `UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING ${USER_COLUMNS}`,
        values
      );
      return result.rows[0] ? mapUserRow(result.rows[0]) : null;
    },

    async updateUserStatus(userId, accountStatus) {
      const result = await database.getPool().query<RawUserRow>(
        `UPDATE users SET account_status = $1 WHERE id = $2 RETURNING ${USER_COLUMNS}`,
        [accountStatus, userId]
      );
      return result.rows[0] ? mapUserRow(result.rows[0]) : null;
    },

    async updateUserPassword(userId, passwordHash) {
      await database
        .getPool()
        .query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [passwordHash, userId]);
    },

    async listCitizens(params) {
      const conditions: string[] = [`role = 'CITIZEN'`];
      const values: unknown[] = [];

      if (params.status) {
        values.push(params.status);
        conditions.push(`account_status = $${values.length}`);
      }

      if (params.search && params.search.trim().length > 0) {
        values.push(`%${params.search.trim()}%`);
        conditions.push(
          `(full_name ILIKE $${values.length} OR email ILIKE $${values.length} OR mobile_number ILIKE $${values.length})`
        );
      }

      const whereClause = `WHERE ${conditions.join(' AND ')}`;
      const countRes = await database
        .getPool()
        .query<{ total: string }>(`SELECT COUNT(*)::text AS total FROM users ${whereClause}`, values);
      const total = Number(countRes.rows[0]?.total ?? 0);

      values.push(params.limit, params.offset);
      const rowsRes = await database.getPool().query<RawUserRow>(
        `SELECT ${USER_COLUMNS}
         FROM users
         ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values
      );

      return { items: rowsRes.rows.map(mapUserRow), total };
    },

    async createSession(params) {
      const result = await database.getPool().query<{
        id: string;
        user_id: string;
        token_hash: string;
        remember_me: boolean;
        ip_address: string | null;
        user_agent: string | null;
        expires_at: string | Date;
        revoked_at: string | Date | null;
        created_at: string | Date;
      }>(
        `INSERT INTO sessions (user_id, token_hash, remember_me, ip_address, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, user_id, token_hash, remember_me, ip_address, user_agent, expires_at, revoked_at, created_at`,
        [
          params.userId,
          params.tokenHash,
          params.rememberMe,
          params.ipAddress?.slice(0, 64) ?? null,
          params.userAgent?.slice(0, 512) ?? null,
          params.expiresAt.toISOString(),
        ]
      );
      const row = result.rows[0];
      return {
        id: row.id,
        userId: row.user_id,
        tokenHash: row.token_hash.trim(),
        rememberMe: row.remember_me,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        expiresAt: toIso(row.expires_at)!,
        revokedAt: toIso(row.revoked_at),
        createdAt: toIso(row.created_at)!,
      };
    },

    async findActiveSessionWithUser(tokenHash) {
      const result = await database.getPool().query<RawSessionRow & RawUserRow>(
        `SELECT
           s.id AS session_id,
           s.user_id AS session_user_id,
           s.token_hash AS session_token_hash,
           s.remember_me AS session_remember_me,
           s.ip_address AS session_ip_address,
           s.user_agent AS session_user_agent,
           s.expires_at AS session_expires_at,
           s.revoked_at AS session_revoked_at,
           s.created_at AS session_created_at,
           u.id, u.full_name, u.email, u.mobile_number, u.password_hash, u.role,
           u.account_status, u.email_verified, u.mobile_verified, u.last_login_at,
           u.created_at, u.updated_at
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1
           AND s.revoked_at IS NULL
           AND s.expires_at > NOW()
         LIMIT 1`,
        [tokenHash]
      );
      const row = result.rows[0];
      if (!row) return null;

      return {
        session: {
          id: row.session_id,
          userId: row.session_user_id,
          tokenHash: row.session_token_hash.trim(),
          rememberMe: row.session_remember_me,
          ipAddress: row.session_ip_address,
          userAgent: row.session_user_agent,
          expiresAt: toIso(row.session_expires_at)!,
          revokedAt: toIso(row.session_revoked_at),
          createdAt: toIso(row.session_created_at)!,
        },
        user: mapUserRow(row),
      };
    },

    async revokeSessionByTokenHash(tokenHash) {
      await database
        .getPool()
        .query(
          `UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
          [tokenHash]
        );
    },

    async revokeAllUserSessions(userId) {
      await database
        .getPool()
        .query(
          `UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId]
        );
    },

    async createPasswordResetToken(params) {
      const result = await database.getPool().query<{
        id: string;
        user_id: string;
        token_hash: string;
        expires_at: string | Date;
        used_at: string | Date | null;
        created_at: string | Date;
      }>(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)
         RETURNING id, user_id, token_hash, expires_at, used_at, created_at`,
        [params.userId, params.tokenHash, params.expiresAt.toISOString()]
      );
      const row = result.rows[0];
      return {
        id: row.id,
        userId: row.user_id,
        tokenHash: row.token_hash.trim(),
        expiresAt: toIso(row.expires_at)!,
        usedAt: toIso(row.used_at),
        createdAt: toIso(row.created_at)!,
      };
    },

    async findValidPasswordResetToken(tokenHash) {
      const result = await database.getPool().query<{
        id: string;
        user_id: string;
        token_hash: string;
        expires_at: string | Date;
        used_at: string | Date | null;
        created_at: string | Date;
      }>(
        `SELECT id, user_id, token_hash, expires_at, used_at, created_at
         FROM password_reset_tokens
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > NOW()
         LIMIT 1`,
        [tokenHash]
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        userId: row.user_id,
        tokenHash: row.token_hash.trim(),
        expiresAt: toIso(row.expires_at)!,
        usedAt: toIso(row.used_at),
        createdAt: toIso(row.created_at)!,
      };
    },

    async markPasswordResetTokenUsed(id) {
      await database
        .getPool()
        .query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`, [id]);
    },

    async recordAuditLog(params) {
      await database.getPool().query(
        `INSERT INTO auth_audit_logs (
           actor_user_id, target_user_id, event_type, outcome, ip_address, user_agent, metadata
         ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [
          params.actorUserId ?? null,
          params.targetUserId ?? null,
          params.eventType,
          params.outcome,
          params.ipAddress?.slice(0, 64) ?? null,
          params.userAgent?.slice(0, 512) ?? null,
          JSON.stringify(params.metadata ?? {}),
        ]
      );
    },

    async listAuditLogs(limit) {
      const result = await database.getPool().query<{
        id: string;
        actor_user_id: string | null;
        target_user_id: string | null;
        event_type: string;
        outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
        ip_address: string | null;
        user_agent: string | null;
        metadata: Record<string, unknown>;
        created_at: string | Date;
      }>(
        `SELECT id, actor_user_id, target_user_id, event_type, outcome, ip_address, user_agent, metadata, created_at
         FROM auth_audit_logs
         ORDER BY created_at DESC
         LIMIT $1`,
        [limit]
      );

      return result.rows.map((row) => ({
        id: row.id,
        actorUserId: row.actor_user_id,
        targetUserId: row.target_user_id,
        eventType: row.event_type,
        outcome: row.outcome,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        metadata: row.metadata ?? {},
        createdAt: toIso(row.created_at)!,
      }));
    },
  };
}
