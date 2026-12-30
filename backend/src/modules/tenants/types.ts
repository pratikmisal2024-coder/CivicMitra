export type TenantStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

export type OrganizationType =
  | 'MUNICIPAL_CORP'
  | 'MUNICIPALITY'
  | 'GRAM_PANCHAYAT'
  | 'CIVIC_BODY'
  | 'OTHER';

export type MembershipRoleCode = 'TENANT_ADMIN' | 'SUPERVISOR' | 'STAFF' | 'CITIZEN';

export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';

export const ALLOWED_TENANT_TRANSITIONS: Record<TenantStatus, readonly TenantStatus[]> = {
  PENDING: ['ACTIVE', 'INACTIVE'],
  ACTIVE: ['SUSPENDED', 'INACTIVE'],
  SUSPENDED: ['ACTIVE', 'INACTIVE'],
  INACTIVE: [],
};

export interface TenantRecord {
  id: string;
  slug: string;
  code: string;
  name: string;
  organizationType: OrganizationType;
  status: TenantStatus;
  contactEmail: string;
  contactPhone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  suspensionReason: string | null;
  activatedAt: string | null;
  suspendedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicTenantSummary {
  id: string;
  slug: string;
  code: string;
  name: string;
  organizationType: OrganizationType;
  city: string | null;
  state: string | null;
}

export interface TenantConfigRecord {
  tenantId: string;
  timezone: string;
  defaultLocale: string;
  complaintRefPrefix: string;
  allowPublicRegistration: boolean;
  branding: Record<string, unknown>;
  settings: Record<string, unknown>;
  configVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface TenantWithConfig {
  tenant: TenantRecord;
  config: TenantConfigRecord;
  membershipCount?: number;
}

export interface TenantMembershipRecord {
  id: string;
  tenantId: string;
  userId: string;
  roleCode: MembershipRoleCode;
  status: MembershipStatus;
  invitedBy: string | null;
  joinedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TenantMembershipWithUser extends TenantMembershipRecord {
  user: {
    id: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    accountStatus: string;
  };
}

export interface UserTenantMembershipSummary {
  membershipId: string;
  roleCode: MembershipRoleCode;
  membershipStatus: MembershipStatus;
  joinedAt: string | null;
  tenant: {
    id: string;
    slug: string;
    code: string;
    name: string;
    organizationType: OrganizationType;
    status: TenantStatus;
    city: string | null;
    state: string | null;
  };
}

export interface TenantAuditLogRecord {
  id: string;
  tenantId: string;
  actorUserId: string | null;
  action: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  previousState: string | null;
  nextState: string | null;
  reason: string | null;
  correlationId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface TenantAuditContext {
  actorUserId: string | null;
  correlationId?: string;
}
