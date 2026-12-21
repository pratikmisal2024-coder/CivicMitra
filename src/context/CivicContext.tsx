import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  ASSETS,
  CATEGORY_TO_DEPT,
  INITIAL_AUDIT_LOGS,
  INITIAL_COMPLAINTS,
  INITIAL_NOTICES,
  INITIAL_SLA_THRESHOLDS,
  INITIAL_STAFF,
} from '../data/seedData';
import {
  AdminSection,
  AuditLogEntry,
  BroadcastNotice,
  Complaint,
  ComplaintStatus,
  IssueCategory,
  OperatorSection,
  PriorityLevel,
  ResidentTab,
  RolePortal,
  SlaThreshold,
  StaffMember,
  ToastNotification,
} from '../types/civic';

const STORAGE_KEY = 'civicmitra_state_v1';

interface PersistedState {
  complaints: Complaint[];
  staff: StaffMember[];
  auditLogs: AuditLogEntry[];
  notices: BroadcastNotice[];
  slaThresholds: SlaThreshold[];
}

interface NewComplaintInput {
  category: IssueCategory;
  title?: string;
  description: string;
  location: string;
  zone?: string;
  priority?: PriorityLevel;
  submittedBy?: string;
  evidenceImage?: string;
}

interface CivicContextValue {
  portal: RolePortal;
  setPortal: (portal: RolePortal) => void;
  residentTab: ResidentTab;
  setResidentTab: (tab: ResidentTab) => void;
  operatorSection: OperatorSection;
  setOperatorSection: (section: OperatorSection) => void;
  adminSection: AdminSection;
  setAdminSection: (section: AdminSection) => void;
  selectedComplaintId: string;
  setSelectedComplaintId: (id: string) => void;
  preselectedCategory: IssueCategory | null;
  setPreselectedCategory: (cat: IssueCategory | null) => void;

  complaints: Complaint[];
  staff: StaffMember[];
  auditLogs: AuditLogEntry[];
  notices: BroadcastNotice[];
  slaThresholds: SlaThreshold[];
  toasts: ToastNotification[];

  pushToast: (title: string, message: string, tone?: 'info' | 'success' | 'warning') => void;
  dismissToast: (id: string) => void;

  submitComplaint: (input: NewComplaintInput) => Complaint;
  respondClarification: (complaintId: string, responseText: string) => void;
  markSatisfactory: (complaintId: string) => void;
  reassignComplaint: (complaintId: string, officerName: string, crewName: string) => void;
  requestClarification: (complaintId: string, officerName: string, message: string) => void;
  updateComplaintStatus: (complaintId: string, status: ComplaintStatus, note?: string) => void;

  provisionStaff: (member: Omit<StaffMember, 'id' | 'activeLoad' | 'initials'>) => void;
  updateStaffMember: (staffId: string, patch: Partial<StaffMember>) => void;
  broadcastNotice: (notice: Omit<BroadcastNotice, 'id' | 'createdAt' | 'active'>) => void;
  dismissNotice: (noticeId: string) => void;
  updateSlaThresholds: (thresholds: SlaThreshold[]) => void;
  resetDemoData: () => void;
}

const CivicContext = createContext<CivicContextValue | null>(null);

function formatNowTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function formatClockLabel(): string {
  const now = new Date();
  return `Today, ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (
        Array.isArray(parsed.complaints) &&
        Array.isArray(parsed.staff) &&
        Array.isArray(parsed.auditLogs)
      ) {
        return {
          complaints: parsed.complaints,
          staff: parsed.staff,
          auditLogs: parsed.auditLogs,
          notices: Array.isArray(parsed.notices) ? parsed.notices : INITIAL_NOTICES,
          slaThresholds: Array.isArray(parsed.slaThresholds)
            ? parsed.slaThresholds
            : INITIAL_SLA_THRESHOLDS,
        };
      }
    }
  } catch {
    // Ignore corrupt localStorage and use seed data
  }

  return {
    complaints: INITIAL_COMPLAINTS,
    staff: INITIAL_STAFF,
    auditLogs: INITIAL_AUDIT_LOGS,
    notices: INITIAL_NOTICES,
    slaThresholds: INITIAL_SLA_THRESHOLDS,
  };
}

export const CivicProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [portal, setPortal] = useState<RolePortal>('resident');
  const [residentTab, setResidentTab] = useState<ResidentTab>('home');
  const [operatorSection, setOperatorSection] = useState<OperatorSection>('queue');
  const [adminSection, setAdminSection] = useState<AdminSection>('dashboard');
  const [selectedComplaintId, setSelectedComplaintId] = useState<string>('#CM-8492');
  const [preselectedCategory, setPreselectedCategory] = useState<IssueCategory | null>(null);
  const [toasts, setToasts] = useState<ToastNotification[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Handle storage quota silently
    }
  }, [state]);

  const pushToast = (
    title: string,
    message: string,
    tone: 'info' | 'success' | 'warning' = 'success'
  ) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const appendAuditLog = (
    logs: AuditLogEntry[],
    actor: string,
    actionType: string,
    targetEntity: string,
    node = '192.168.10.45 (Gov-VPC)'
  ): AuditLogEntry[] => {
    const entry: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: formatNowTimestamp(),
      actor,
      actionType,
      targetEntity,
      node,
      verified: true,
    };
    return [entry, ...logs];
  };

  const submitComplaint = (input: NewComplaintInput): Complaint => {
    const num = Math.floor(4100 + Math.random() * 4900);
    const id = `#CM-${num}`;
    const dept = CATEGORY_TO_DEPT[input.category];
    const slaConfig = state.slaThresholds.find((s) => s.category === input.category);
    const targetHours = slaConfig?.targetHours ?? 18;
    const derivedTitle =
      input.title && input.title.trim().length > 0
        ? input.title.trim()
        : `${input.category} Grievance — ${input.location.split(',')[0] || 'Urban Sector'}`;
    const clock = formatClockLabel();

    const newComplaint: Complaint = {
      id,
      title: derivedTitle,
      description: input.description.trim(),
      category: input.category,
      department: dept,
      status: 'Submitted',
      priority: input.priority ?? (input.category === 'Water' ? 'High' : 'Medium'),
      location: input.location.trim() || 'Sector 21, Urban Estate',
      zone: input.zone || 'Zone A - Central Business',
      submittedBy: input.submittedBy || 'Rajesh Kumar',
      submittedAt: clock,
      relativeTime: 'Just now',
      slaRemainingLabel: `${String(targetHours).padStart(2, '0')}h 00m left`,
      slaHoursRemaining: targetHours,
      slaBreachingSoon: false,
      assignedOfficer: 'Pending Triage',
      evidenceImage: input.evidenceImage,
      mapImage: ASSETS.urbanMap,
      timeline: [
        {
          step: 1,
          title: '1. Submitted & Triaged',
          detail: `Complaint registered and routed to ${dept}.`,
          timestamp: clock,
          state: 'active',
        },
        {
          step: 2,
          title: '2. Assigned to Municipal Team',
          detail: 'Awaiting operator assignment.',
          timestamp: 'Pending',
          state: 'pending',
        },
        {
          step: 3,
          title: '3. In Progress - Field Team Dispatched',
          detail: 'Field crew inspection pending.',
          timestamp: 'Pending',
          state: 'pending',
        },
        {
          step: 4,
          title: '4. Resolved & Verified',
          detail: 'Final inspection and citizen closure confirmation.',
          timestamp: 'Pending',
          state: 'pending',
        },
      ],
    };

    setState((prev) => ({
      ...prev,
      complaints: [newComplaint, ...prev.complaints],
      auditLogs: appendAuditLog(
        prev.auditLogs,
        `${newComplaint.submittedBy} (Citizen)`,
        'GRIEVANCE_SUBMITTED',
        `Grievance ${id} (${input.category})`,
        'Citizen Web Portal'
      ),
    }));

    setSelectedComplaintId(id);
    pushToast('Complaint Registered', `Reference ${id} has been routed to ${dept}.`, 'success');
    return newComplaint;
  };

  const respondClarification = (complaintId: string, responseText: string) => {
    const clock = formatClockLabel();
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => {
        if (c.id !== complaintId) return c;
        return {
          ...c,
          clarificationRequest: c.clarificationRequest
            ? {
                ...c.clarificationRequest,
                citizenResponse: responseText,
                respondedAt: clock,
              }
            : undefined,
          timeline: c.timeline.map((step) =>
            step.state === 'active'
              ? {
                  ...step,
                  detail: `${step.detail} Citizen update: "${responseText}"`,
                  timestamp: clock,
                }
              : step
          ),
        };
      }),
      auditLogs: appendAuditLog(
        prev.auditLogs,
        'Rajesh Kumar (Citizen)',
        'CITIZEN_CLARIFICATION_ADDED',
        `Grievance ${complaintId}`,
        'Citizen Web Portal'
      ),
    }));
    pushToast('Information Sent', `Additional details attached to ${complaintId}.`, 'success');
  };

  const markSatisfactory = (complaintId: string) => {
    const clock = formatClockLabel();
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => {
        if (c.id !== complaintId) return c;
        return {
          ...c,
          status: 'Resolved',
          slaRemainingLabel: 'Completed',
          slaHoursRemaining: 0,
          slaBreachingSoon: false,
          relativeTime: 'Just now',
          timeline: c.timeline.map((step) =>
            step.step === 4
              ? {
                  ...step,
                  detail: 'Citizen verified resolution and closed grievance.',
                  timestamp: clock,
                  state: 'completed',
                }
              : { ...step, state: 'completed' }
          ),
        };
      }),
      auditLogs: appendAuditLog(
        prev.auditLogs,
        'Rajesh Kumar (Citizen)',
        'CITIZEN_CLOSURE_VERIFIED',
        `Grievance ${complaintId} marked Resolved`,
        'Citizen Web Portal'
      ),
    }));
    pushToast('Grievance Closed', `${complaintId} marked satisfactory and resolved.`, 'success');
  };

  const reassignComplaint = (complaintId: string, officerName: string, crewName: string) => {
    const clock = formatClockLabel();
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => {
        if (c.id !== complaintId) return c;
        const nextStatus: ComplaintStatus = c.status === 'Submitted' ? 'Assigned' : c.status;
        return {
          ...c,
          status: nextStatus,
          assignedOfficer: officerName,
          assignedCrew: crewName,
          timeline: c.timeline.map((step) => {
            if (step.step === 1) return { ...step, state: 'completed' };
            if (step.step === 2) {
              return {
                ...step,
                detail: `Assigned to ${officerName} (${crewName}).`,
                timestamp: clock,
                state: nextStatus === 'Assigned' ? 'active' : 'completed',
              };
            }
            return step;
          }),
        };
      }),
      auditLogs: appendAuditLog(
        prev.auditLogs,
        'Officer R. Sharma (Operator)',
        'GRIEVANCE_REASSIGNED',
        `${complaintId} → ${officerName} (${crewName})`,
        'Zone-4 Operator Node'
      ),
    }));
    pushToast('Reassigned', `${complaintId} assigned to ${officerName}.`, 'info');
  };

  const requestClarification = (complaintId: string, officerName: string, message: string) => {
    const clock = formatClockLabel();
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => {
        if (c.id !== complaintId) return c;
        return {
          ...c,
          clarificationRequest: {
            officerName,
            message,
            requestedAt: clock,
          },
        };
      }),
      auditLogs: appendAuditLog(
        prev.auditLogs,
        `${officerName} (Operator)`,
        'CLARIFICATION_REQUESTED',
        `Grievance ${complaintId}`,
        'Zone-4 Operator Node'
      ),
    }));
    pushToast('Clarification Requested', `Notification dispatched to citizen for ${complaintId}.`, 'info');
  };

  const updateComplaintStatus = (complaintId: string, status: ComplaintStatus, note?: string) => {
    const clock = formatClockLabel();
    setState((prev) => ({
      ...prev,
      complaints: prev.complaints.map((c) => {
        if (c.id !== complaintId) return c;
        const stepOrder =
          status === 'Submitted' ? 1 : status === 'Assigned' ? 2 : status === 'In Progress' ? 3 : 4;

        return {
          ...c,
          status,
          slaRemainingLabel: status === 'Resolved' ? 'Completed' : c.slaRemainingLabel,
          slaBreachingSoon: status === 'Resolved' ? false : c.slaBreachingSoon,
          relativeTime: 'Updated just now',
          timeline: c.timeline.map((t) => {
            if (t.step < stepOrder) return { ...t, state: 'completed' };
            if (t.step === stepOrder) {
              return {
                ...t,
                detail: note && note.trim() ? note.trim() : t.detail,
                timestamp: clock,
                state: status === 'Resolved' ? 'completed' : 'active',
              };
            }
            return { ...t, state: 'pending' };
          }),
        };
      }),
      auditLogs: appendAuditLog(
        prev.auditLogs,
        'Officer R. Sharma (Operator)',
        status === 'Resolved' ? 'SLA_CLOSED_RESOLVED' : 'STATUS_UPDATE',
        `${complaintId} → ${status}`,
        'Zone-4 Operator Node'
      ),
    }));
    pushToast('Status Updated', `${complaintId} is now ${status}.`, 'success');
  };

  const provisionStaff = (member: Omit<StaffMember, 'id' | 'activeLoad' | 'initials'>) => {
    const initials = member.name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
    const newStaff: StaffMember = {
      ...member,
      id: `staff-${Math.floor(115 + Math.random() * 880)}`,
      activeLoad: 0,
      initials: initials || 'ST',
    };
    setState((prev) => ({
      ...prev,
      staff: [newStaff, ...prev.staff],
      auditLogs: appendAuditLog(
        prev.auditLogs,
        'A. Sharma (Admin)',
        'STAFF_ACCOUNT_PROVISION',
        `${newStaff.name} (${newStaff.role})`,
        '192.168.10.45 (Gov-VPC)'
      ),
    }));
    pushToast('Staff Account Provisioned', `${newStaff.name} added to ${newStaff.zoneDept}.`, 'success');
  };

  const updateStaffMember = (staffId: string, patch: Partial<StaffMember>) => {
    let targetName = staffId;
    setState((prev) => {
      const updated = prev.staff.map((s) => {
        if (s.id !== staffId) return s;
        targetName = s.name;
        return { ...s, ...patch };
      });
      return {
        ...prev,
        staff: updated,
        auditLogs: appendAuditLog(
          prev.auditLogs,
          'A. Sharma (Admin)',
          'ROLE_PERMISSION_UPDATE',
          `${targetName} (${patch.status || patch.role || 'Profile Updated'})`,
          '192.168.10.45 (Gov-VPC)'
        ),
      };
    });
    pushToast('Staff Record Updated', `Updated permissions for ${targetName}.`, 'info');
  };

  const broadcastNotice = (notice: Omit<BroadcastNotice, 'id' | 'createdAt' | 'active'>) => {
    const created: BroadcastNotice = {
      ...notice,
      id: `notice-${Date.now()}`,
      createdAt: formatClockLabel(),
      active: true,
    };
    setState((prev) => ({
      ...prev,
      notices: [created, ...prev.notices],
      auditLogs: appendAuditLog(
        prev.auditLogs,
        'A. Sharma (Admin)',
        'EMERGENCY_BROADCAST_SENT',
        `${created.severity}: ${created.title}`,
        '192.168.10.45 (Gov-VPC)'
      ),
    }));
    pushToast('Broadcast Published', `Notice sent to ${created.targetZone}.`, 'warning');
  };

  const dismissNotice = (noticeId: string) => {
    setState((prev) => ({
      ...prev,
      notices: prev.notices.map((n) => (n.id === noticeId ? { ...n, active: false } : n)),
    }));
  };

  const updateSlaThresholds = (thresholds: SlaThreshold[]) => {
    setState((prev) => ({
      ...prev,
      slaThresholds: thresholds,
      auditLogs: appendAuditLog(
        prev.auditLogs,
        'A. Sharma (Admin)',
        'CATEGORY_THRESHOLD_MOD',
        'Updated municipal category SLA targets',
        '192.168.10.45 (Gov-VPC)'
      ),
    }));
    pushToast('SLA Thresholds Saved', 'New target resolution windows are active.', 'success');
  };

  const resetDemoData = () => {
    const initial: PersistedState = {
      complaints: INITIAL_COMPLAINTS,
      staff: INITIAL_STAFF,
      auditLogs: INITIAL_AUDIT_LOGS,
      notices: INITIAL_NOTICES,
      slaThresholds: INITIAL_SLA_THRESHOLDS,
    };
    setState(initial);
    setSelectedComplaintId('#CM-8492');
    pushToast('Workspace Reset', 'Restored default CivicMitra municipal dataset.', 'info');
  };

  return (
    <CivicContext.Provider
      value={{
        portal,
        setPortal,
        residentTab,
        setResidentTab,
        operatorSection,
        setOperatorSection,
        adminSection,
        setAdminSection,
        selectedComplaintId,
        setSelectedComplaintId,
        preselectedCategory,
        setPreselectedCategory,
        complaints: state.complaints,
        staff: state.staff,
        auditLogs: state.auditLogs,
        notices: state.notices,
        slaThresholds: state.slaThresholds,
        toasts,
        pushToast,
        dismissToast,
        submitComplaint,
        respondClarification,
        markSatisfactory,
        reassignComplaint,
        requestClarification,
        updateComplaintStatus,
        provisionStaff,
        updateStaffMember,
        broadcastNotice,
        dismissNotice,
        updateSlaThresholds,
        resetDemoData,
      }}
    >
      {children}
    </CivicContext.Provider>
  );
};

export function useCivic() {
  const ctx = useContext(CivicContext);
  if (!ctx) {
    throw new Error('useCivic must be used inside CivicProvider');
  }
  return ctx;
}
