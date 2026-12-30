import { ApiClientError, type ApiFieldError } from './authApi';

export interface RoleWithPermissions {
  id: string;
  tenantId: string | null;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface InvitationRecord {
  id: string;
  tenantId: string;
  email: string;
  roleIds: string[];
  departmentIds: string[];
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface EffectiveAccessResponse {
  tenantId: string;
  membershipId: string | null;
  roles: string[];
  permissions: string[];
  departmentScopeIds: string[];
  isPlatformOperator: boolean;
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

async function rbacRequest<T>(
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

export const rbacApi = {
  getMyPermissions(tenantId: string) {
    return rbacRequest<EffectiveAccessResponse>('/tenants/current/me/permissions', {}, tenantId);
  },

  listRoles(tenantId: string) {
    return rbacRequest<{ items: RoleWithPermissions[] }>('/tenants/current/roles', {}, tenantId);
  },

  createRole(
    tenantId: string,
    payload: { key: string; name: string; description?: string; permissions: string[] }
  ) {
    return rbacRequest<{ role: RoleWithPermissions }>(
      '/tenants/current/roles',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId
    );
  },

  updateRole(
    tenantId: string,
    roleId: string,
    patch: { name?: string; description?: string | null; status?: 'ACTIVE' | 'ARCHIVED'; permissions?: string[] }
  ) {
    return rbacRequest<{ role: RoleWithPermissions }>(
      `/tenants/current/roles/${roleId}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      tenantId
    );
  },

  listInvitations(tenantId: string) {
    return rbacRequest<{ items: InvitationRecord[] }>('/tenants/current/invitations', {}, tenantId);
  },

  createInvitation(
    tenantId: string,
    payload: { email: string; roleIds: string[]; expiresInHours?: number }
  ) {
    return rbacRequest<{ invitation: InvitationRecord; inviteTokenPreview?: string }>(
      '/tenants/current/invitations',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId
    );
  },

  revokeInvitation(tenantId: string, invitationId: string) {
    return rbacRequest<{ invitation: InvitationRecord }>(
      `/tenants/current/invitations/${invitationId}`,
      { method: 'DELETE' },
      tenantId
    );
  },

  acceptInvitation(payload: {
    token: string;
    fullName?: string;
    mobileNumber?: string;
    password?: string;
    confirmPassword?: string;
  }) {
    return rbacRequest<{ userId: string; tenantId: string; membershipId: string; message: string }>(
      '/invitations/accept',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },
};
