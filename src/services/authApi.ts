export type UserRole = 'ADMIN' | 'CITIZEN' | 'OPERATOR';
export type AccountStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  role: UserRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mobileVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiFieldError {
  field?: string;
  message: string;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: ApiFieldError[];

  constructor(message: string, status: number, code: string, details: ApiFieldError[] = []) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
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

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '/api/v1';

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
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
      'Unable to reach the CivicMitra authentication server. Confirm the backend is running and try again.',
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
    const code = payload?.error?.code ?? 'REQUEST_FAILED';
    const message =
      payload?.error?.message ??
      (response.status === 503
        ? 'Authentication database is unavailable. Configure PostgreSQL and try again.'
        : `Request failed (${response.status}).`);
    const details = payload?.error?.details ?? [];
    throw new ApiClientError(message, response.status, code, details);
  }

  return payload.data as T;
}

export interface CitizenRegisterPayload {
  fullName: string;
  email: string;
  mobileNumber: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
}

export interface AuthAuditLogItem {
  id: string;
  actorUserId: string | null;
  targetUserId: string | null;
  eventType: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export const authApi = {
  getSession() {
    return apiRequest<{
      user: AuthUser;
      session: { id?: string; expiresAt?: string; rememberMe?: boolean };
    }>('/auth/me');
  },

  loginAdmin(payload: { email: string; password: string; rememberMe: boolean }) {
    return apiRequest<{ user: AuthUser; expiresAt: string }>('/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  registerCitizen(payload: CitizenRegisterPayload) {
    return apiRequest<{ user: AuthUser; message: string }>('/auth/citizen/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginCitizen(payload: { identifier: string; password: string; rememberMe: boolean }) {
    return apiRequest<{ user: AuthUser; expiresAt: string }>('/auth/citizen/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return apiRequest<{ message: string }>('/auth/logout', { method: 'POST' });
  },

  forgotPassword(email: string) {
    return apiRequest<{ message: string; resetTokenPreview?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(payload: { token: string; newPassword: string; confirmPassword: string }) {
    return apiRequest<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCitizenProfile(patch: { fullName?: string; mobileNumber?: string }) {
    return apiRequest<{ user: AuthUser }>('/citizen/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  listCitizens(params: { search?: string; status?: AccountStatus; page?: number; pageSize?: number } = {}) {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return apiRequest<{ items: AuthUser[]; total: number; page: number; pageSize: number }>(
      `/admin/citizens${qs ? `?${qs}` : ''}`
    );
  },

  updateCitizenStatus(citizenId: string, accountStatus: AccountStatus) {
    return apiRequest<{ user: AuthUser }>(`/admin/citizens/${citizenId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ accountStatus }),
    });
  },

  listAuditLogs(limit = 50) {
    return apiRequest<{ items: AuthAuditLogItem[] }>(`/admin/audit-logs?limit=${limit}`);
  },
};
