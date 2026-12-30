import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { TenantRepository } from './repository.js';
import {
  ALLOWED_TENANT_TRANSITIONS,
  type MembershipRoleCode,
  type MembershipStatus,
  type OrganizationType,
  type PublicTenantSummary,
  type TenantAuditContext,
  type TenantAuditLogRecord,
  type TenantConfigRecord,
  type TenantMembershipRecord,
  type TenantMembershipWithUser,
  type TenantRecord,
  type TenantStatus,
  type TenantWithConfig,
  type UserTenantMembershipSummary,
} from './types.js';
import type {
  AddMembershipInput,
  CreateTenantInput,
  UpdateMembershipInput,
  UpdateTenantConfigInput,
  UpdateTenantProfileInput,
} from './validators.js';

export interface ResolvedTenantContext {
  tenant: TenantRecord;
  membership: TenantMembershipRecord | null;
  effectiveRole: MembershipRoleCode | 'PLATFORM_ADMIN';
}

export interface TenantService {
  listPublicTenants(): Promise<PublicTenantSummary[]>;
  listUserMemberships(userId: string): Promise<UserTenantMembershipSummary[]>;

  createTenant(input: CreateTenantInput, ctx: TenantAuditContext): Promise<TenantWithConfig>;
  listTenants(params: {
    search?: string;
    status?: TenantStatus;
    organizationType?: OrganizationType;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: TenantRecord[]; total: number; page: number; pageSize: number }>;
  getPlatformTenantDetails(tenantId: string): Promise<TenantWithConfig>;
  updateTenantStatus(
    tenantId: string,
    status: TenantStatus,
    reason: string | null,
    ctx: TenantAuditContext
  ): Promise<TenantRecord>;

  resolveActiveTenantContext(params: {
    userId: string;
    isPlatformAdmin: boolean;
    requestedTenantId?: string;
  }): Promise<ResolvedTenantContext>;

  getCurrentTenantDetails(tenantId: string): Promise<TenantWithConfig>;
  updateTenantProfile(
    tenantId: string,
    patch: UpdateTenantProfileInput,
    ctx: TenantAuditContext
  ): Promise<TenantRecord>;
  updateTenantConfig(
    tenantId: string,
    patch: UpdateTenantConfigInput,
    ctx: TenantAuditContext
  ): Promise<TenantConfigRecord>;

  listMemberships(params: {
    tenantId: string;
    search?: string;
    roleCode?: MembershipRoleCode;
    status?: MembershipStatus;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: TenantMembershipWithUser[]; total: number; page: number; pageSize: number }>;
  addMembership(
    tenantId: string,
    input: AddMembershipInput,
    ctx: TenantAuditContext
  ): Promise<TenantMembershipWithUser>;
  updateMembership(
    tenantId: string,
    membershipId: string,
    patch: UpdateMembershipInput,
    ctx: TenantAuditContext
  ): Promise<TenantMembershipWithUser>;
  listAuditLogs(tenantId: string, limit?: number): Promise<TenantAuditLogRecord[]>;
}

export function createTenantService(options: {
  repository: TenantRepository;
  logger: Logger;
}): TenantService {
  const { repository, logger } = options;

  const safeAudit = async (
    params: Parameters<TenantRepository['recordAuditLog']>[0],
    usePlatformScope = false
  ) => {
    try {
      await repository.recordAuditLog(params, usePlatformScope);
    } catch (error) {
      logger.warn('Failed to persist tenant audit log', {
        action: params.action,
        tenantId: params.tenantId,
        error,
      });
    }
  };

  return {
    listPublicTenants() {
      return repository.listPublicActiveTenants();
    },

    listUserMemberships(userId) {
      return repository.listUserMemberships(userId);
    },

    async createTenant(input, ctx) {
      const existingSlug = await repository.findTenantBySlug(input.slug);
      if (existingSlug) {
        throw new ConflictError(
          `An organization with slug "${input.slug}" already exists.`,
          [{ field: 'slug', message: 'This URL slug is already taken.' }],
          'TENANT_SLUG_CONFLICT'
        );
      }

      const existingCode = await repository.findTenantByCode(input.code);
      if (existingCode) {
        throw new ConflictError(
          `An organization with code "${input.code}" already exists.`,
          [{ field: 'code', message: 'This organization code is already taken.' }],
          'TENANT_CODE_CONFLICT'
        );
      }

      const created = await repository.createTenantWithDefaultConfig(input, ctx.actorUserId);
      await safeAudit(
        {
          tenantId: created.tenant.id,
          actorUserId: ctx.actorUserId,
          action: 'TENANT_CREATED',
          outcome: 'SUCCESS',
          previousState: null,
          nextState: created.tenant.status,
          correlationId: ctx.correlationId ?? null,
          metadata: { slug: created.tenant.slug, code: created.tenant.code },
        },
        true
      );
      return created;
    },

    async listTenants(params) {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
      const offset = (page - 1) * pageSize;

      const result = await repository.listTenants({
        search: params.search,
        status: params.status,
        organizationType: params.organizationType,
        limit: pageSize,
        offset,
      });
      return { ...result, page, pageSize };
    },

    async getPlatformTenantDetails(tenantId) {
      const details = await repository.getTenantWithConfig(tenantId, true);
      if (!details) {
        throw new NotFoundError('Organization not found.');
      }
      return details;
    },

    async updateTenantStatus(tenantId, nextStatus, reason, ctx) {
      const existing = await repository.findTenantById(tenantId);
      if (!existing) {
        throw new NotFoundError('Organization not found.');
      }

      const allowed = ALLOWED_TENANT_TRANSITIONS[existing.status] ?? [];
      if (!allowed.includes(nextStatus)) {
        throw new BadRequestError(
          `Cannot transition organization from ${existing.status} to ${nextStatus}.`
        );
      }

      const updated = await repository.updateTenantStatus({
        id: tenantId,
        status: nextStatus,
        reason,
      });
      if (!updated) {
        throw new NotFoundError('Organization not found.');
      }

      await safeAudit(
        {
          tenantId,
          actorUserId: ctx.actorUserId,
          action: `TENANT_STATUS_${nextStatus}`,
          outcome: 'SUCCESS',
          previousState: existing.status,
          nextState: nextStatus,
          reason,
          correlationId: ctx.correlationId ?? null,
        },
        true
      );

      return updated;
    },

    async resolveActiveTenantContext(params) {
      let targetTenantId = params.requestedTenantId;

      if (!targetTenantId) {
        const memberships = await repository.listUserMemberships(params.userId);
        const activeMemberships = memberships.filter((m) => m.membershipStatus === 'ACTIVE');
        if (activeMemberships.length === 0) {
          throw new ForbiddenError(
            'You are not currently assigned to any active organization.',
            'TENANT_ACCESS_DENIED'
          );
        }
        targetTenantId = activeMemberships[0].tenant.id;
      }

      const tenant = await repository.findTenantById(targetTenantId);
      if (!tenant) {
        throw new NotFoundError('Organization not found.');
      }

      // Check membership unless caller is a verified Platform Admin
      const membership = await repository.findMembership(tenant.id, params.userId);
      if (!params.isPlatformAdmin) {
        if (!membership || membership.status !== 'ACTIVE') {
          throw new ForbiddenError(
            'You do not have active access to this organization.',
            'TENANT_ACCESS_DENIED'
          );
        }
      }

      // Centralized tenant-status guard before protected operations
      if (tenant.status === 'SUSPENDED') {
        throw new ForbiddenError(
          'This organization is currently suspended. Operations are temporarily disabled.',
          'TENANT_SUSPENDED'
        );
      }
      if (tenant.status !== 'ACTIVE') {
        throw new ForbiddenError(
          `This organization is ${tenant.status.toLowerCase()} and cannot process requests.`,
          'TENANT_INACTIVE'
        );
      }

      return {
        tenant,
        membership,
        effectiveRole: params.isPlatformAdmin ? 'PLATFORM_ADMIN' : membership!.roleCode,
      };
    },

    async getCurrentTenantDetails(tenantId) {
      const details = await repository.getTenantWithConfig(tenantId, false);
      if (!details) {
        throw new NotFoundError('Organization not found.');
      }
      return details;
    },

    async updateTenantProfile(tenantId, patch, ctx) {
      const updated = await repository.updateTenantProfile(tenantId, patch);
      if (!updated) {
        throw new NotFoundError('Organization not found.');
      }

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'TENANT_PROFILE_UPDATED',
        outcome: 'SUCCESS',
        correlationId: ctx.correlationId ?? null,
        metadata: { fields: Object.keys(patch) },
      });

      return updated;
    },

    async updateTenantConfig(tenantId, patch, ctx) {
      const result = await repository.updateTenantConfig(tenantId, patch);
      if (!result.updated) {
        if (result.currentVersion === null) {
          throw new NotFoundError('Organization configuration not found.');
        }
        throw new ConflictError(
          `Configuration was updated by another administrator (current version: ${result.currentVersion}). Refresh and try again.`,
          undefined,
          'CONFIG_VERSION_CONFLICT'
        );
      }

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'TENANT_CONFIG_UPDATED',
        outcome: 'SUCCESS',
        previousState: String(patch.expectedVersion),
        nextState: String(result.updated.configVersion),
        correlationId: ctx.correlationId ?? null,
        metadata: {
          fields: Object.keys(patch).filter((k) => k !== 'expectedVersion'),
        },
      });

      return result.updated;
    },

    async listMemberships(params) {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
      const offset = (page - 1) * pageSize;

      const res = await repository.listMemberships({
        tenantId: params.tenantId,
        search: params.search,
        roleCode: params.roleCode,
        status: params.status,
        limit: pageSize,
        offset,
      });
      return { ...res, page, pageSize };
    },

    async addMembership(tenantId, input, ctx) {
      const user = input.userId
        ? await repository.findUserSummaryById(input.userId)
        : await repository.findUserSummaryByEmail(input.email!);

      if (!user) {
        throw new NotFoundError(
          'No registered CivicMitra user found with the provided email or user ID.'
        );
      }

      const existing = await repository.findMembership(tenantId, user.id);
      if (existing) {
        throw new ConflictError(
          'This user already has a membership record in this organization.',
          [{ field: 'email', message: 'User is already a member of this organization.' }],
          'MEMBERSHIP_EXISTS'
        );
      }

      const created = await repository.createMembership({
        tenantId,
        userId: user.id,
        roleCode: input.roleCode,
        status: input.status,
        invitedBy: ctx.actorUserId,
      });

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'TENANT_MEMBERSHIP_CREATED',
        outcome: 'SUCCESS',
        nextState: `${created.roleCode}:${created.status}`,
        correlationId: ctx.correlationId ?? null,
        metadata: { membershipId: created.id, userId: user.id },
      });

      return created;
    },

    async updateMembership(tenantId, membershipId, patch, ctx) {
      const existing = await repository.findMembershipById(tenantId, membershipId);
      if (!existing) {
        throw new NotFoundError('Membership record not found in this organization.');
      }

      const nextRole = patch.roleCode ?? existing.roleCode;
      const nextStatus = patch.status ?? existing.status;
      const demotingOrRemovingAdmin =
        existing.roleCode === 'TENANT_ADMIN' &&
        existing.status === 'ACTIVE' &&
        (nextRole !== 'TENANT_ADMIN' || nextStatus !== 'ACTIVE');

      if (demotingOrRemovingAdmin) {
        const activeAdminCount = await repository.countActiveTenantAdmins(tenantId);
        if (activeAdminCount <= 1) {
          throw new ConflictError(
            'Cannot remove, suspend, or demote the last active Tenant Administrator.',
            undefined,
            'LAST_TENANT_ADMIN'
          );
        }
      }

      const updated = await repository.updateMembership(tenantId, membershipId, patch);
      if (!updated) {
        throw new NotFoundError('Membership record not found.');
      }

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'TENANT_MEMBERSHIP_UPDATED',
        outcome: 'SUCCESS',
        previousState: `${existing.roleCode}:${existing.status}`,
        nextState: `${updated.roleCode}:${updated.status}`,
        correlationId: ctx.correlationId ?? null,
        metadata: { membershipId: updated.id, userId: updated.userId },
      });

      return updated;
    },

    async listAuditLogs(tenantId, limit = 50) {
      return repository.listAuditLogs(tenantId, Math.min(200, Math.max(1, limit)));
    },
  };
}
