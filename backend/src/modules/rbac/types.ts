import type { PermissionScope } from './catalog.js';

export type RoleStatus = 'ACTIVE' | 'ARCHIVED';
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
export type TenantUserStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';

export interface PermissionRecord {
  key: string;
  resource: string;
  action: string;
  scope: PermissionScope;
  description: string;
}

export interface RoleRecord {
  id: string;
  tenantId: string | null;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  status: RoleStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RoleWithPermissions extends RoleRecord {
  permissions: string[];
}

export interface TenantInvitationRecord {
  id: string;
  tenantId: string;
  email: string;
  tokenHash: string;
  roleIds: string[];
  departmentIds: string[];
  status: InvitationStatus;
  invitedBy: string | null;
  acceptedBy: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PublicInvitationRecord = Omit<TenantInvitationRecord, 'tokenHash'>;

export interface TenantUserAccessRecord {
  membershipId: string;
  tenantId: string;
  userId: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  accountStatus: string;
  membershipStatus: TenantUserStatus;
  roles: Array<{ id: string; key: string; name: string; isSystem: boolean }>;
  departmentScopeIds: string[];
  joinedAt: string | null;
  createdAt: string;
}

export interface EffectiveAccess {
  tenantId: string;
  userId: string;
  membershipId: string | null;
  isPlatformOperator: boolean;
  roleKeys: string[];
  permissions: string[];
  departmentScopeIds: string[];
  hasPermission: (key: string) => boolean;
}

export interface RbacAuditLogRecord {
  id: string;
  tenantId: string;
  actorUserId: string | null;
  targetUserId: string | null;
  action: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  correlationId: string | null;
  createdAt: string;
}

export interface RbacAuditContext {
  actorUserId: string | null;
  correlationId?: string;
}
