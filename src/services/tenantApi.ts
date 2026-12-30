import { ApiClientError, type ApiFieldError } from './authApi';

export type TenantStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';

export type OrganizationType =
  | 'MUNICIPAL_CORP'
  | 'MUNICIPALITY'
  | 'GRAM_PANCHAYAT'
  | 'CIVIC_BODY'
  | 'OTHER';

export type MembershipRoleCode = 'TENANT_ADMIN' | 'SUPERVISOR' | 'STAFF' | 'CITIZEN';
export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';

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
  effectiveRole?: MembershipRoleCode | 'PLATFORM_ADMIN';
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

export interface TenantMembershipWithUser {
  id: string;
  tenantId: string;
  userId: string;
  roleCode: MembershipRoleCode;
  status: MembershipStatus;
  invitedBy: string | null;
  joinedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    mobileNumber: string;
    accountStatus: string;
  };
}

export interface TenantAuditLogItem {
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

export interface PublicTenantSummary {
  id: string;
  slug: string;
  code: string;
  name: string;
  organizationType: OrganizationType;
  city: string | null;
  state: string | null;
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: ApiFieldError[];
  };
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '/api/v1';

async function tenantRequest<T>(
  path: string,
  init: RequestInit = {},
  tenantId?: string | null
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (tenantId) {
    headers.set('X-Tenant-Id', tenantId);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiClientError(
      'Unable to reach the CivicMitra server. Confirm the backend is running.',
      0,
      'NETWORK_ERROR'
    );
  }

  let payload: ApiEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || !payload.success) {
    throw new ApiClientError(
      payload?.error?.message ?? `Request failed (${response.status}).`,
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.details ?? []
    );
  }

  return payload.data as T;
}

export const tenantApi = {
  listPublicTenants() {
    return tenantRequest<{ items: PublicTenantSummary[] }>('/public/tenants');
  },

  listMyTenants() {
    return tenantRequest<{ items: UserTenantMembershipSummary[] }>('/me/tenants');
  },

  // --- Platform Admin endpoints ---
  listPlatformTenants(
    params: {
      search?: string;
      status?: TenantStatus;
      type?: OrganizationType;
      page?: number;
      pageSize?: number;
    } = {}
  ) {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.type) query.set('type', params.type);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return tenantRequest<{ items: TenantRecord[]; total: number; page: number; pageSize: number }>(
      `/platform/tenants${qs ? `?${qs}` : ''}`
    );
  },

  createTenant(payload: {
    name: string;
    slug: string;
    code: string;
    organizationType: OrganizationType;
    contactEmail: string;
    contactPhone?: string;
    address?: string;
    city?: string;
    state?: string;
    initialStatus?: 'PENDING' | 'ACTIVE';
  }) {
    return tenantRequest<TenantWithConfig>('/platform/tenants', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getPlatformTenantDetails(tenantId: string) {
    return tenantRequest<TenantWithConfig>(`/platform/tenants/${tenantId}`);
  },

  updateTenantStatus(tenantId: string, status: TenantStatus, reason?: string) {
    return tenantRequest<{ tenant: TenantRecord }>(`/platform/tenants/${tenantId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
    });
  },

  // --- Tenant-scoped endpoints ---
  getCurrentTenant(tenantId: string) {
    return tenantRequest<TenantWithConfig>('/tenants/current', {}, tenantId);
  },

  updateTenantProfile(
    tenantId: string,
    patch: {
      name?: string;
      contactEmail?: string;
      contactPhone?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
    }
  ) {
    return tenantRequest<{ tenant: TenantRecord }>(
      '/tenants/current/profile',
      { method: 'PATCH', body: JSON.stringify(patch) },
      tenantId
    );
  },

  updateTenantConfig(
    tenantId: string,
    patch: {
      configVersion: number;
      timezone?: string;
      defaultLocale?: string;
      complaintRefPrefix?: string;
      allowPublicRegistration?: boolean;
      branding?: Record<string, unknown>;
      settings?: Record<string, unknown>;
    }
  ) {
    return tenantRequest<{ config: TenantConfigRecord }>(
      '/tenants/current/config',
      { method: 'PATCH', body: JSON.stringify(patch) },
      tenantId
    );
  },

  listMemberships(
    tenantId: string,
    params: {
      search?: string;
      roleCode?: MembershipRoleCode;
      status?: MembershipStatus;
      page?: number;
      pageSize?: number;
    } = {}
  ) {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.roleCode) query.set('roleCode', params.roleCode);
    if (params.status) query.set('status', params.status);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return tenantRequest<{
      items: TenantMembershipWithUser[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/tenants/current/memberships${qs ? `?${qs}` : ''}`, {}, tenantId);
  },

  addMembership(
    tenantId: string,
    payload: { email?: string; userId?: string; roleCode: MembershipRoleCode; status?: MembershipStatus }
  ) {
    return tenantRequest<{ membership: TenantMembershipWithUser }>(
      '/tenants/current/memberships',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId
    );
  },

  updateMembership(
    tenantId: string,
    membershipId: string,
    patch: { roleCode?: MembershipRoleCode; status?: MembershipStatus }
  ) {
    return tenantRequest<{ membership: TenantMembershipWithUser }>(
      `/tenants/current/memberships/${membershipId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      tenantId
    );
  },

  listTenantAuditLogs(tenantId: string, limit = 50) {
    return tenantRequest<{ items: TenantAuditLogItem[] }>(
      `/tenants/current/audit-logs?limit=${limit}`,
      {},
      tenantId
    );
  },
};
