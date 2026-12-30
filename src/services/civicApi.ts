// CivicMitra — Module 4 API client
// Follows the same pattern as src/services/authApi.ts

export interface ApiFieldError {
  field?: string;
  message: string;
}

export class CivicApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: ApiFieldError[];

  constructor(message: string, status: number, code: string, details: ApiFieldError[] = []) {
    super(message);
    this.name = 'CivicApiClientError';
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

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '/api/v1';

async function civicRequest<T>(
  path: string,
  init: RequestInit = {},
  tenantId?: string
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
    throw new CivicApiClientError(
      'Unable to reach the CivicMitra server. Confirm the backend is running and try again.',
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
        ? 'The civic database is unavailable. Configure PostgreSQL and try again.'
        : `Request failed (${response.status}).`);
    const details = payload?.error?.details ?? [];
    throw new CivicApiClientError(message, response.status, code, details);
  }

  return payload.data as T;
}

// ----------------------------------------------------------------
// API-side types (what the backend returns)
// ----------------------------------------------------------------

export interface CategoryRecord {
  id: string;
  name: string;
  department: string;
  slaHours: number;
  escalationHours: number;
  isActive: boolean;
}

export interface TimelineApiItem {
  id: string;
  complaintId: string;
  actorId: string | null;
  status: string | null;
  title: string;
  detail: string | null;
  createdAt: string;
}

export interface ClarificationApiItem {
  id: string;
  complaintId: string;
  requestedBy: string;
  message: string;
  citizenResponse: string | null;
  respondedAt: string | null;
  createdAt: string;
}

export interface ComplaintApiRecord {
  id: string;
  refCode: string;
  tenantId: string;
  submittedBy: string;
  submittedByName: string;
  title: string;
  description: string;
  categoryId: string | null;
  categoryName: string | null;
  department: string | null;
  status: 'SUBMITTED' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'REJECTED';
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  locationText: string | null;
  zone: string | null;
  assignedOfficerId: string | null;
  assignedOfficerName: string | null;
  assignedCrew: string | null;
  evidenceUrl: string | null;
  slaDeadline: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  timeline: TimelineApiItem[];
  clarification: ClarificationApiItem | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffApiRecord {
  id: string;
  userId: string;
  tenantId: string;
  displayName: string;
  roleTitle: string;
  zoneDept: string | null;
  activeLoad: number;
  status: 'ACTIVE' | 'AWAY' | 'SUSPENDED';
}

export interface NoticeApiRecord {
  id: string;
  tenantId: string;
  createdBy: string;
  title: string;
  message: string;
  severity: 'URGENT' | 'ADVISORY';
  targetZone: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SlaThresholdRecord {
  id: string;
  categoryName: string;
  department: string;
  targetHours: number;
  escalationHours: number;
}

export interface AnalyticsRecord {
  totalBacklog: number;
  avgResolutionHours: number;
  slaComplianceRate: number;
  activeStaff: number;
  totalStaff: number;
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
}

// ----------------------------------------------------------------
// Payload types
// ----------------------------------------------------------------

export interface SubmitComplaintPayload {
  categoryId?: string;
  title?: string;
  description: string;
  locationText?: string;
  zone?: string;
  priority?: 'HIGH' | 'MEDIUM' | 'LOW';
  evidenceUrl?: string;
}

export interface ManualComplaintPayload extends SubmitComplaintPayload {
  submittedBy: string; // display name for manual entry
}

export interface OperatorQueueParams {
  status?: string;
  priority?: string;
  category?: string;
  search?: string;
  breachOnly?: boolean;
  zone?: string;
  page?: number;
  pageSize?: number;
}

export interface ProvisionStaffPayload {
  userId?: string;
  displayName: string;
  roleTitle: string;
  zoneDept?: string;
  status?: 'ACTIVE' | 'AWAY' | 'SUSPENDED';
}

export interface BroadcastNoticePayload {
  title: string;
  message: string;
  severity: 'URGENT' | 'ADVISORY';
  targetZone: string;
}

export interface SlaThresholdPayload {
  categoryName: string;
  department: string;
  targetHours: number;
  escalationHours: number;
}

// ----------------------------------------------------------------
// civicApi — the main export
// ----------------------------------------------------------------

export const civicApi = {
  // Categories
  listCategories(tenantId?: string): Promise<{ items: CategoryRecord[] }> {
    return civicRequest<{ items: CategoryRecord[] }>('/categories', {}, tenantId);
  },

  // Complaints — Citizen
  submitComplaint(
    payload: SubmitComplaintPayload,
    tenantId?: string
  ): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(
      '/complaints',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId
    );
  },

  listMineComplaints(
    params: { page?: number; pageSize?: number; status?: string } = {},
    tenantId?: string
  ): Promise<{ items: ComplaintApiRecord[]; total: number; page: number; pageSize: number }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    if (params.status) query.set('status', params.status);
    const qs = query.toString();
    return civicRequest<{
      items: ComplaintApiRecord[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/complaints/mine${qs ? `?${qs}` : ''}`, {}, tenantId);
  },

  getComplaint(id: string, tenantId?: string): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(`/complaints/${id}`, {}, tenantId);
  },

  respondClarification(
    id: string,
    response: string,
    tenantId?: string
  ): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(
      `/complaints/${id}/clarification-response`,
      { method: 'POST', body: JSON.stringify({ response }) },
      tenantId
    );
  },

  closeComplaint(id: string, tenantId?: string): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(
      `/complaints/${id}/close`,
      { method: 'POST', body: JSON.stringify({ satisfied: true }) },
      tenantId
    );
  },

  // Complaints — Operator/Admin
  listOperatorQueue(
    params: OperatorQueueParams = {},
    tenantId?: string
  ): Promise<{ items: ComplaintApiRecord[]; total: number; page: number; pageSize: number }> {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.priority) query.set('priority', params.priority);
    if (params.category) query.set('category', params.category);
    if (params.search) query.set('search', params.search);
    if (params.breachOnly) query.set('breachOnly', 'true');
    if (params.zone) query.set('zone', params.zone);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return civicRequest<{
      items: ComplaintApiRecord[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/operator/complaints${qs ? `?${qs}` : ''}`, {}, tenantId);
  },

  assignComplaint(
    id: string,
    payload: { officerName: string; crewName: string; officerId?: string },
    tenantId?: string
  ): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(
      `/operator/complaints/${id}/assign`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      tenantId
    );
  },

  updateComplaintStatus(
    id: string,
    payload: { status: string; note?: string },
    tenantId?: string
  ): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(
      `/operator/complaints/${id}/status`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      tenantId
    );
  },

  requestClarification(
    id: string,
    message: string,
    tenantId?: string
  ): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(
      `/operator/complaints/${id}/clarify`,
      { method: 'POST', body: JSON.stringify({ message }) },
      tenantId
    );
  },

  submitManualComplaint(
    payload: ManualComplaintPayload,
    tenantId?: string
  ): Promise<{ complaint: ComplaintApiRecord }> {
    return civicRequest<{ complaint: ComplaintApiRecord }>(
      '/operator/complaints',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId
    );
  },

  // Staff
  listStaff(
    params: { search?: string; status?: string } = {},
    tenantId?: string
  ): Promise<{ items: StaffApiRecord[] }> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.status) query.set('status', params.status);
    const qs = query.toString();
    return civicRequest<{ items: StaffApiRecord[] }>(
      `/operator/staff${qs ? `?${qs}` : ''}`,
      {},
      tenantId
    );
  },

  provisionStaff(
    payload: ProvisionStaffPayload,
    tenantId?: string
  ): Promise<{ staff: StaffApiRecord }> {
    return civicRequest<{ staff: StaffApiRecord }>(
      '/admin/staff',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId
    );
  },

  updateStaff(
    id: string,
    patch: Partial<Pick<StaffApiRecord, 'roleTitle' | 'zoneDept' | 'status'>>,
    tenantId?: string
  ): Promise<{ staff: StaffApiRecord }> {
    return civicRequest<{ staff: StaffApiRecord }>(
      `/admin/staff/${id}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      tenantId
    );
  },

  // Notices
  listNotices(tenantId?: string): Promise<{ items: NoticeApiRecord[] }> {
    return civicRequest<{ items: NoticeApiRecord[] }>('/notices', {}, tenantId);
  },

  broadcastNotice(
    payload: BroadcastNoticePayload,
    tenantId?: string
  ): Promise<{ notice: NoticeApiRecord }> {
    return civicRequest<{ notice: NoticeApiRecord }>(
      '/admin/notices',
      { method: 'POST', body: JSON.stringify(payload) },
      tenantId
    );
  },

  dismissNotice(id: string, tenantId?: string): Promise<{ notice: NoticeApiRecord }> {
    return civicRequest<{ notice: NoticeApiRecord }>(
      `/admin/notices/${id}/dismiss`,
      { method: 'PATCH' },
      tenantId
    );
  },

  // SLA Thresholds
  listSlaThresholds(tenantId?: string): Promise<{ items: SlaThresholdRecord[] }> {
    return civicRequest<{ items: SlaThresholdRecord[] }>('/admin/sla-thresholds', {}, tenantId);
  },

  updateSlaThresholds(
    thresholds: SlaThresholdPayload[],
    tenantId?: string
  ): Promise<{ items: SlaThresholdRecord[] }> {
    return civicRequest<{ items: SlaThresholdRecord[] }>(
      '/admin/sla-thresholds',
      { method: 'PUT', body: JSON.stringify({ thresholds }) },
      tenantId
    );
  },

  // Analytics
  getAnalytics(
    params: { zone?: string; days?: number } = {},
    tenantId?: string
  ): Promise<AnalyticsRecord> {
    const query = new URLSearchParams();
    if (params.zone) query.set('zone', params.zone);
    if (params.days) query.set('days', String(params.days));
    const qs = query.toString();
    return civicRequest<AnalyticsRecord>(
      `/admin/analytics${qs ? `?${qs}` : ''}`,
      {},
      tenantId
    );
  },
};
