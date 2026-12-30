import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import { generateOpaqueToken, hashPassword, hashToken } from '../auth/crypto.js';
import { TENANT_PERMISSION_KEYS } from './catalog.js';
import type { RbacRepository } from './repository.js';
import type {
  EffectiveAccess,
  InvitationStatus,
  PermissionRecord,
  PublicInvitationRecord,
  RbacAuditContext,
  RbacAuditLogRecord,
  RoleStatus,
  RoleWithPermissions,
  TenantInvitationRecord,
  TenantUserAccessRecord,
  TenantUserStatus,
} from './types.js';

function toPublicInvitation(record: TenantInvitationRecord): PublicInvitationRecord {
  const { tokenHash: _hidden, ...rest } = record;
  return rest;
}

export interface RbacService {
  isPlatformOperator(userId: string, fallbackAdminRole: boolean): Promise<boolean>;
  listPermissions(): Promise<PermissionRecord[]>;

  resolveEffectiveAccess(params: {
    tenantId: string;
    userId: string;
    membershipId: string | null;
    isPlatformOperator: boolean;
  }): Promise<EffectiveAccess>;

  listRoles(tenantId: string): Promise<RoleWithPermissions[]>;
  createRole(
    tenantId: string,
    actorAccess: EffectiveAccess,
    input: { key: string; name: string; description: string | null; permissions: string[] },
    ctx: RbacAuditContext
  ): Promise<RoleWithPermissions>;
  updateRole(
    tenantId: string,
    roleId: string,
    actorAccess: EffectiveAccess,
    patch: { name?: string; description?: string | null; status?: RoleStatus; permissions?: string[] },
    ctx: RbacAuditContext
  ): Promise<RoleWithPermissions>;

  listTenantUsers(params: {
    tenantId: string;
    search?: string;
    status?: TenantUserStatus;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: TenantUserAccessRecord[]; total: number; page: number; pageSize: number }>;
  assignUserRoles(
    tenantId: string,
    membershipId: string,
    actorAccess: EffectiveAccess,
    input: { roleIds: string[]; departmentScopeIds?: string[] },
    ctx: RbacAuditContext
  ): Promise<TenantUserAccessRecord>;
  updateTenantUserStatus(
    tenantId: string,
    membershipId: string,
    status: TenantUserStatus,
    ctx: RbacAuditContext
  ): Promise<TenantUserAccessRecord>;

  listInvitations(tenantId: string, status?: InvitationStatus): Promise<PublicInvitationRecord[]>;
  createInvitation(
    tenantId: string,
    actorAccess: EffectiveAccess,
    input: { email: string; roleIds: string[]; departmentIds: string[]; expiresInHours: number },
    ctx: RbacAuditContext
  ): Promise<{ invitation: PublicInvitationRecord; inviteTokenPreview?: string }>;
  revokeInvitation(
    tenantId: string,
    invitationId: string,
    ctx: RbacAuditContext
  ): Promise<PublicInvitationRecord>;
  acceptInvitation(input: {
    token: string;
    fullName?: string;
    mobileNumber?: string;
    password?: string;
    correlationId?: string;
  }): Promise<{ userId: string; tenantId: string; membershipId: string }>;

  auditAccessDenied(params: {
    tenantId: string;
    actorUserId: string | null;
    requiredPermissions: string[];
    correlationId?: string;
  }): Promise<void>;
  listAuditLogs(tenantId: string, limit?: number): Promise<RbacAuditLogRecord[]>;
}

export function createRbacService(options: {
  repository: RbacRepository;
  logger: Logger;
  exposeInviteTokenInDev?: boolean;
}): RbacService {
  const { repository, logger, exposeInviteTokenInDev = false } = options;

  const safeAudit = async (params: Parameters<RbacRepository['recordAuditLog']>[0]) => {
    try {
      await repository.recordAuditLog(params);
    } catch (error) {
      logger.warn('Failed to persist RBAC audit log', { action: params.action, error });
    }
  };

  const assertCanGrantPermissions = (actorAccess: EffectiveAccess, requestedPermissions: string[]) => {
    if (actorAccess.isPlatformOperator) return;
    for (const key of requestedPermissions) {
      if (!TENANT_PERMISSION_KEYS.has(key)) {
        throw new BadRequestError(
          `Permission "${key}" is unknown or restricted to platform operators.`,
          [{ field: 'permissions', message: `Invalid tenant permission: ${key}` }]
        );
      }
      if (!actorAccess.hasPermission(key)) {
        throw new ForbiddenError(
          `Cannot grant permission "${key}" because you do not hold it.`,
          'ESCALATION_DENIED'
        );
      }
    }
  };

  const loadAndValidateTenantRoles = async (
    tenantId: string,
    roleIds: string[],
    actorAccess: EffectiveAccess
  ): Promise<RoleWithPermissions[]> => {
    const resolved: RoleWithPermissions[] = [];
    for (const roleId of roleIds) {
      const role = await repository.findRoleById(tenantId, roleId);
      if (!role || role.status !== 'ACTIVE') {
        throw new NotFoundError('One or more selected roles were not found in this organization.');
      }
      assertCanGrantPermissions(actorAccess, role.permissions);
      resolved.push(role);
    }
    return resolved;
  };

  return {
    async isPlatformOperator(userId, fallbackAdminRole) {
      if (fallbackAdminRole) return true;
      return repository.isPlatformOperator(userId);
    },

    listPermissions() {
      return repository.listPermissions();
    },

    async resolveEffectiveAccess(params) {
      if (params.isPlatformOperator) {
        const all = Array.from(TENANT_PERMISSION_KEYS);
        const set = new Set([...all, 'platform:tenants:manage']);
        return {
          tenantId: params.tenantId,
          userId: params.userId,
          membershipId: params.membershipId,
          isPlatformOperator: true,
          roleKeys: ['PLATFORM_SUPER_ADMIN'],
          permissions: Array.from(set),
          departmentScopeIds: [],
          hasPermission: (key) => set.has(key),
        };
      }

      if (!params.membershipId) {
        return {
          tenantId: params.tenantId,
          userId: params.userId,
          membershipId: null,
          isPlatformOperator: false,
          roleKeys: [],
          permissions: [],
          departmentScopeIds: [],
          hasPermission: () => false,
        };
      }

      const [roles, deptScopes] = await Promise.all([
        repository.getMembershipRoles(params.tenantId, params.membershipId),
        repository.getMembershipDepartmentScopes(params.tenantId, params.membershipId),
      ]);

      const permSet = new Set<string>();
      const roleKeys: string[] = [];
      for (const role of roles) {
        roleKeys.push(role.key);
        for (const perm of role.permissions) {
          permSet.add(perm);
        }
      }

      return {
        tenantId: params.tenantId,
        userId: params.userId,
        membershipId: params.membershipId,
        isPlatformOperator: false,
        roleKeys,
        permissions: Array.from(permSet).sort(),
        departmentScopeIds: deptScopes,
        hasPermission: (key) => permSet.has(key),
      };
    },

    listRoles(tenantId) {
      return repository.listRoles(tenantId);
    },

    async createRole(tenantId, actorAccess, input, ctx) {
      assertCanGrantPermissions(actorAccess, input.permissions);

      const existing = await repository.findTenantRoleByKey(tenantId, input.key);
      if (existing) {
        throw new ConflictError(
          `A role with key "${input.key}" already exists.`,
          [{ field: 'key', message: 'This role key is already in use.' }],
          'ROLE_KEY_CONFLICT'
        );
      }

      const created = await repository.createRole({
        tenantId,
        key: input.key,
        name: input.name,
        description: input.description,
        permissions: input.permissions,
        createdBy: ctx.actorUserId,
      });

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'ROLE_CREATED',
        outcome: 'SUCCESS',
        afterJson: { id: created.id, key: created.key, permissions: created.permissions },
        correlationId: ctx.correlationId ?? null,
      });

      return created;
    },

    async updateRole(tenantId, roleId, actorAccess, patch, ctx) {
      const existing = await repository.findRoleById(tenantId, roleId);
      if (!existing) {
        throw new NotFoundError('Role not found in this organization.');
      }
      if (existing.isSystem) {
        throw new ForbiddenError(
          'Seeded system roles cannot be modified or archived.',
          'SYSTEM_ROLE_IMMUTABLE'
        );
      }

      if (patch.permissions) {
        assertCanGrantPermissions(actorAccess, patch.permissions);
      }

      const updated = await repository.updateRole({
        tenantId,
        roleId,
        ...patch,
      });
      if (!updated) {
        throw new NotFoundError('Role not found in this organization.');
      }

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'ROLE_UPDATED',
        outcome: 'SUCCESS',
        beforeJson: { name: existing.name, status: existing.status, permissions: existing.permissions },
        afterJson: { name: updated.name, status: updated.status, permissions: updated.permissions },
        correlationId: ctx.correlationId ?? null,
      });

      return updated;
    },

    async listTenantUsers(params) {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
      const offset = (page - 1) * pageSize;

      const res = await repository.listTenantUsers({
        tenantId: params.tenantId,
        search: params.search,
        status: params.status,
        limit: pageSize,
        offset,
      });
      return { ...res, page, pageSize };
    },

    async assignUserRoles(tenantId, membershipId, actorAccess, input, ctx) {
      const existing = await repository.findMembershipAccess(tenantId, membershipId);
      if (!existing) {
        throw new NotFoundError('Tenant user membership not found.');
      }

      const targetRoles = await loadAndValidateTenantRoles(tenantId, input.roleIds, actorAccess);

      const wasActiveAdmin =
        existing.membershipStatus === 'ACTIVE' &&
        existing.roles.some((r) => r.key === 'TENANT_ADMIN');
      const remainsAdmin = targetRoles.some((r) => r.key === 'TENANT_ADMIN');

      if (wasActiveAdmin && !remainsAdmin) {
        const activeAdmins = await repository.countActiveTenantAdmins(tenantId);
        if (activeAdmins <= 1) {
          throw new ConflictError(
            'Cannot remove the Tenant Administrator role from the last active admin.',
            undefined,
            'LAST_TENANT_ADMIN'
          );
        }
      }

      await repository.replaceMembershipRolesAndScopes({
        tenantId,
        membershipId,
        roleIds: input.roleIds,
        departmentScopeIds: input.departmentScopeIds,
        assignedBy: ctx.actorUserId,
      });

      const updated = (await repository.findMembershipAccess(tenantId, membershipId))!;
      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        targetUserId: existing.userId,
        action: 'USER_ROLES_UPDATED',
        outcome: 'SUCCESS',
        beforeJson: {
          roles: existing.roles.map((r) => r.key),
          departmentScopeIds: existing.departmentScopeIds,
        },
        afterJson: {
          roles: updated.roles.map((r) => r.key),
          departmentScopeIds: updated.departmentScopeIds,
        },
        correlationId: ctx.correlationId ?? null,
      });

      return updated;
    },

    async updateTenantUserStatus(tenantId, membershipId, status, ctx) {
      const existing = await repository.findMembershipAccess(tenantId, membershipId);
      if (!existing) {
        throw new NotFoundError('Tenant user membership not found.');
      }

      const wasActiveAdmin =
        existing.membershipStatus === 'ACTIVE' &&
        existing.roles.some((r) => r.key === 'TENANT_ADMIN');

      if (wasActiveAdmin && status !== 'ACTIVE') {
        const activeAdmins = await repository.countActiveTenantAdmins(tenantId);
        if (activeAdmins <= 1) {
          throw new ConflictError(
            'Cannot suspend or deactivate the last active Tenant Administrator.',
            undefined,
            'LAST_TENANT_ADMIN'
          );
        }
      }

      const updated = (await repository.updateTenantUserStatus(tenantId, membershipId, status))!;
      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        targetUserId: existing.userId,
        action: 'TENANT_USER_STATUS_UPDATED',
        outcome: 'SUCCESS',
        beforeJson: { status: existing.membershipStatus },
        afterJson: { status: updated.membershipStatus },
        correlationId: ctx.correlationId ?? null,
      });

      return updated;
    },

    async listInvitations(tenantId, status) {
      const items = await repository.listInvitations({ tenantId, status });
      return items.map(toPublicInvitation);
    },

    async createInvitation(tenantId, actorAccess, input, ctx) {
      await loadAndValidateTenantRoles(tenantId, input.roleIds, actorAccess);

      const pending = await repository.findPendingInvitationByEmail(tenantId, input.email);
      if (pending) {
        throw new ConflictError(
          'A pending invitation already exists for this email address.',
          [{ field: 'email', message: 'Pending invitation already exists.' }],
          'INVITATION_EXISTS'
        );
      }

      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + input.expiresInHours * 60 * 60 * 1000);
      const created = await repository.createInvitation({
        tenantId,
        email: input.email,
        tokenHash: hashToken(rawToken),
        roleIds: input.roleIds,
        departmentIds: input.departmentIds,
        invitedBy: ctx.actorUserId,
        expiresAt,
      });

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'INVITATION_CREATED',
        outcome: 'SUCCESS',
        afterJson: {
          invitationId: created.id,
          email: created.email,
          roleIds: created.roleIds,
          departmentIds: created.departmentIds,
        },
        correlationId: ctx.correlationId ?? null,
      });

      return {
        invitation: toPublicInvitation(created),
        ...(exposeInviteTokenInDev ? { inviteTokenPreview: rawToken } : {}),
      };
    },

    async revokeInvitation(tenantId, invitationId, ctx) {
      const revoked = await repository.revokeInvitation(tenantId, invitationId);
      if (!revoked) {
        throw new NotFoundError('Pending invitation not found in this organization.');
      }

      await safeAudit({
        tenantId,
        actorUserId: ctx.actorUserId,
        action: 'INVITATION_REVOKED',
        outcome: 'SUCCESS',
        beforeJson: { status: 'PENDING', email: revoked.email },
        afterJson: { status: 'REVOKED' },
        correlationId: ctx.correlationId ?? null,
      });

      return toPublicInvitation(revoked);
    },

    async acceptInvitation(input) {
      const invitation = await repository.findInvitationByTokenHash(hashToken(input.token));
      if (!invitation || invitation.status !== 'PENDING') {
        throw new BadRequestError(
          'Invitation token is invalid or has already been used.',
          undefined
        );
      }
      if (new Date(invitation.expiresAt).getTime() <= Date.now()) {
        throw new BadRequestError('Invitation token has expired.');
      }

      const existingUser = await repository.findUserByEmail(invitation.email);
      let newUserPayload:
        | { fullName: string; mobileNumber: string; passwordHash: string }
        | undefined;

      if (!existingUser) {
        if (!input.fullName || !input.mobileNumber || !input.password) {
          throw new BadRequestError(
            'New users accepting an invitation must provide fullName, mobileNumber, and password.'
          );
        }
        const mobileConflict = await repository.findUserByMobile(input.mobileNumber);
        if (mobileConflict) {
          throw new ConflictError(
            'This mobile number is already registered.',
            [{ field: 'mobileNumber', message: 'Mobile number already exists.' }],
            'DUPLICATE_MOBILE'
          );
        }
        newUserPayload = {
          fullName: input.fullName,
          mobileNumber: input.mobileNumber,
          passwordHash: await hashPassword(input.password),
        };
      }

      const accepted = await repository.acceptInvitationAtomic({
        invitation,
        existingUserId: existingUser?.id ?? null,
        newUser: newUserPayload,
      });

      await safeAudit({
        tenantId: invitation.tenantId,
        actorUserId: accepted.userId,
        targetUserId: accepted.userId,
        action: 'INVITATION_ACCEPTED',
        outcome: 'SUCCESS',
        afterJson: {
          invitationId: invitation.id,
          membershipId: accepted.membershipId,
          roleIds: invitation.roleIds,
        },
        correlationId: input.correlationId ?? null,
      });

      return {
        userId: accepted.userId,
        tenantId: invitation.tenantId,
        membershipId: accepted.membershipId,
      };
    },

    async auditAccessDenied(params) {
      await safeAudit({
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        action: 'ACCESS_DENIED',
        outcome: 'DENIED',
        afterJson: { requiredPermissions: params.requiredPermissions },
        correlationId: params.correlationId ?? null,
      });
    },

    listAuditLogs(tenantId, limit = 50) {
      return repository.listAuditLogs(tenantId, Math.min(200, Math.max(1, limit)));
    },
  };
}
