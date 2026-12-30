export type RolePortal = 'resident' | 'operator' | 'admin';

export type ResidentTab = 'home' | 'report' | 'track' | 'profile';

export type OperatorSection = 'dashboard' | 'queue' | 'assigned' | 'reports' | 'audit';

export type AdminSection =
  | 'dashboard'
  | 'analytics'
  | 'grievances'
  | 'organizations'
  | 'organization'
  | 'members'
  | 'roles'
  | 'citizens'
  | 'staff'
  | 'categories'
  | 'audit'
  | 'settings';

export type ComplaintStatus = 'Submitted' | 'Assigned' | 'In Progress' | 'Resolved';

export type PriorityLevel = 'High' | 'Medium' | 'Low';

export type IssueCategory =
  | 'Water'
  | 'Roads'
  | 'Electricity'
  | 'Cleanliness'
  | 'Public Property';

export interface TimelineEvent {
  step: number;
  title: string;
  detail: string;
  timestamp: string;
  state: 'completed' | 'active' | 'pending';
}

export interface ClarificationRequest {
  officerName: string;
  message: string;
  requestedAt: string;
  citizenResponse?: string;
  respondedAt?: string;
}

export interface Complaint {
  id: string;
  title: string;
  description: string;
  category: IssueCategory;
  department: string;
  status: ComplaintStatus;
  priority: PriorityLevel;
  location: string;
  zone: string;
  submittedBy: string;
  submittedAt: string;
  relativeTime: string;
  slaRemainingLabel: string;
  slaHoursRemaining: number;
  slaBreachingSoon: boolean;
  assignedOfficer: string;
  assignedCrew?: string;
  officerPhone?: string;
  evidenceImage?: string;
  mapImage?: string;
  timeline: TimelineEvent[];
  clarificationRequest?: ClarificationRequest;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: 'Zone Supervisor' | 'Lead Inspector' | 'Department Head' | 'Zone Operator';
  zoneDept: string;
  activeLoad: number;
  status: 'Active Now' | 'Away' | 'Suspended';
  avatar?: string;
  initials: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actionType: string;
  targetEntity: string;
  node: string;
  verified: boolean;
}

export interface BroadcastNotice {
  id: string;
  title: string;
  message: string;
  severity: 'Urgent' | 'Advisory';
  targetZone: string;
  createdAt: string;
  active: boolean;
}

export interface SlaThreshold {
  category: IssueCategory;
  department: string;
  targetHours: number;
  escalationHours: number;
}

export interface ToastNotification {
  id: string;
  title: string;
  message: string;
  tone: 'info' | 'success' | 'warning';
}
