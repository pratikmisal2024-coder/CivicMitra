export type ComplaintStatus =
  | 'SUBMITTED'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REJECTED';

export type ComplaintPriority = 'HIGH' | 'MEDIUM' | 'LOW';

export type StaffStatus = 'ACTIVE' | 'AWAY' | 'SUSPENDED';

export type NoticeSeverity = 'URGENT' | 'ADVISORY';

export const VALID_COMPLAINT_STATUSES: readonly ComplaintStatus[] = [
  'SUBMITTED',
  'ASSIGNED',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
  'REJECTED',
];

export const VALID_PRIORITIES: readonly ComplaintPriority[] = ['HIGH', 'MEDIUM', 'LOW'];

export const VALID_STAFF_STATUSES: readonly StaffStatus[] = ['ACTIVE', 'AWAY', 'SUSPENDED'];

export const VALID_NOTICE_SEVERITIES: readonly NoticeSeverity[] = ['URGENT', 'ADVISORY'];

export interface ComplaintCategoryRecord {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  department: string;
  slaHours: number;
  escalationHours: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintTimelineItem {
  id: string;
  complaintId: string;
  actorId: string | null;
  status: string | null;
  title: string;
  detail: string | null;
  createdAt: string;
}

export interface ComplaintClarificationRecord {
  id: string;
  complaintId: string;
  requestedBy: string;
  message: string;
  citizenResponse: string | null;
  respondedAt: string | null;
  createdAt: string;
}

export interface ComplaintRecord {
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
  status: ComplaintStatus;
  priority: ComplaintPriority;
  locationText: string | null;
  zone: string | null;
  assignedOfficerId: string | null;
  assignedOfficerName: string | null;
  assignedCrew: string | null;
  evidenceUrl: string | null;
  slaDeadline: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ComplaintDetail extends ComplaintRecord {
  timeline: ComplaintTimelineItem[];
  clarification: ComplaintClarificationRecord | null;
}

export interface StaffProfileRecord {
  id: string;
  userId: string;
  tenantId: string;
  displayName: string;
  roleTitle: string;
  zoneDept: string | null;
  activeLoad: number;
  status: StaffStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BroadcastNoticeRecord {
  id: string;
  tenantId: string;
  createdBy: string;
  title: string;
  message: string;
  severity: NoticeSeverity;
  targetZone: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SlaThresholdRecord {
  id: string;
  tenantId: string;
  categoryName: string;
  department: string;
  targetHours: number;
  escalationHours: number;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyticsResult {
  totalBacklog: number;
  avgResolutionHours: number;
  slaComplianceRate: number;
  activeStaff: number;
  totalStaff: number;
  byStatus: Record<string, number>;
  byCategory: Record<string, number>;
}
