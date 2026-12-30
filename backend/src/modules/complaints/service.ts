import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { ComplaintsRepository } from './repository.js';
import type {
  AnalyticsResult,
  BroadcastNoticeRecord,
  ComplaintCategoryRecord,
  ComplaintDetail,
  ComplaintPriority,
  ComplaintRecord,
  ComplaintStatus,
  SlaThresholdRecord,
  StaffProfileRecord,
  StaffStatus,
} from './types.js';
import type {
  AssignComplaintInput,
  BroadcastNoticeInput,
  CategoryInput,
  ManualComplaintInput,
  ProvisionStaffInput,
  SlaThresholdInput,
  SubmitComplaintInput,
  UpdateStaffInput,
} from './validators.js';

export interface ComplaintsService {
  // Categories
  listCategories(tenantId: string, activeOnly?: boolean): Promise<ComplaintCategoryRecord[]>;
  createCategory(tenantId: string, input: CategoryInput): Promise<ComplaintCategoryRecord>;
  updateCategory(
    tenantId: string,
    categoryId: string,
    patch: Partial<CategoryInput>
  ): Promise<ComplaintCategoryRecord>;

  // Complaints – citizen
  submitComplaint(params: {
    tenantId: string;
    submittedBy: string;
    submittedByName: string;
    input: SubmitComplaintInput;
    refPrefix: string;
  }): Promise<ComplaintDetail>;
  listMineComplaints(params: {
    tenantId: string;
    submittedBy: string;
    status?: ComplaintStatus;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: ComplaintRecord[]; total: number; page: number; pageSize: number }>;
  getComplaintAsUser(params: {
    tenantId: string;
    complaintId: string;
    userId: string;
    isOperatorOrAdmin: boolean;
  }): Promise<ComplaintDetail>;
  respondClarification(params: {
    tenantId: string;
    complaintId: string;
    userId: string;
    response: string;
  }): Promise<ComplaintDetail>;
  closeComplaint(params: {
    tenantId: string;
    complaintId: string;
    userId: string;
  }): Promise<ComplaintDetail>;

  // Complaints – operator/admin
  listOperatorQueue(params: {
    tenantId: string;
    status?: ComplaintStatus;
    priority?: ComplaintPriority;
    categoryId?: string;
    search?: string;
    breachOnly?: boolean;
    zone?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{ items: ComplaintRecord[]; total: number; page: number; pageSize: number }>;
  assignComplaint(params: {
    tenantId: string;
    complaintId: string;
    input: AssignComplaintInput;
    actorId: string;
  }): Promise<ComplaintDetail>;
  updateComplaintStatus(params: {
    tenantId: string;
    complaintId: string;
    input: { status: ComplaintStatus; note: string | null };
    actorId: string;
  }): Promise<ComplaintDetail>;
  requestClarification(params: {
    tenantId: string;
    complaintId: string;
    actorId: string;
    message: string;
  }): Promise<ComplaintDetail>;
  submitManualComplaint(params: {
    tenantId: string;
    actorId: string;
    input: ManualComplaintInput;
    refPrefix: string;
  }): Promise<ComplaintDetail>;

  // Staff
  listStaff(params: {
    tenantId: string;
    search?: string;
    status?: StaffStatus;
  }): Promise<StaffProfileRecord[]>;
  provisionStaff(tenantId: string, input: ProvisionStaffInput): Promise<StaffProfileRecord>;
  updateStaff(
    tenantId: string,
    staffId: string,
    patch: UpdateStaffInput
  ): Promise<StaffProfileRecord>;

  // Notices
  listNotices(tenantId: string): Promise<BroadcastNoticeRecord[]>;
  broadcastNotice(
    tenantId: string,
    createdBy: string,
    input: BroadcastNoticeInput
  ): Promise<BroadcastNoticeRecord>;
  dismissNotice(tenantId: string, noticeId: string): Promise<BroadcastNoticeRecord>;

  // SLA thresholds
  listSlaThresholds(tenantId: string): Promise<SlaThresholdRecord[]>;
  upsertSlaThresholds(
    tenantId: string,
    thresholds: SlaThresholdInput[]
  ): Promise<SlaThresholdRecord[]>;

  // Analytics
  getAnalytics(params: {
    tenantId: string;
    zone?: string;
    days?: number;
  }): Promise<AnalyticsResult>;
}

export function createComplaintsService(options: {
  repository: ComplaintsRepository;
  logger: Logger;
}): ComplaintsService {
  const { repository } = options;

  async function requireComplaint(tenantId: string, complaintId: string): Promise<ComplaintDetail> {
    const complaint = await repository.findComplaintById(tenantId, complaintId);
    if (!complaint) {
      throw new NotFoundError('Complaint not found.');
    }
    return complaint;
  }

  return {
    listCategories(tenantId, activeOnly = true) {
      return repository.listCategories(tenantId, activeOnly);
    },

    async createCategory(tenantId, input) {
      return repository.createCategory(tenantId, input);
    },

    async updateCategory(tenantId, categoryId, patch) {
      const updated = await repository.updateCategory(tenantId, categoryId, patch);
      if (!updated) {
        throw new NotFoundError('Category not found.');
      }
      return updated;
    },

    async submitComplaint(params) {
      let categoryName: string | null = null;
      let department: string | null = null;
      let slaHours = 24;

      if (params.input.categoryId) {
        const cat = await repository.findCategoryById(params.tenantId, params.input.categoryId);
        if (!cat || !cat.isActive) {
          throw new BadRequestError('The selected category does not exist or is inactive.', [
            { field: 'categoryId', message: 'Invalid or inactive category.' },
          ]);
        }
        categoryName = cat.name;
        department = cat.department;
        slaHours = cat.slaHours;
      }

      const refCode = await repository.generateRefCode(params.tenantId, params.refPrefix);
      const title =
        params.input.title ||
        `${categoryName ?? 'Civic'} Issue — ${params.input.locationText?.split(',')[0] || 'Urban Area'}`;

      const slaDeadline = new Date(Date.now() + slaHours * 60 * 60 * 1000).toISOString();

      return repository.createComplaint({
        tenantId: params.tenantId,
        submittedBy: params.submittedBy,
        submittedByName: params.submittedByName,
        refCode,
        title,
        description: params.input.description,
        categoryId: params.input.categoryId,
        categoryName,
        department,
        priority: params.input.priority,
        locationText: params.input.locationText,
        zone: params.input.zone,
        evidenceUrl: params.input.evidenceUrl,
        slaDeadline,
      });
    },

    async listMineComplaints(params) {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
      const offset = (page - 1) * pageSize;

      const result = await repository.listComplaints({
        tenantId: params.tenantId,
        submittedBy: params.submittedBy,
        status: params.status,
        limit: pageSize,
        offset,
      });
      return { ...result, page, pageSize };
    },

    async getComplaintAsUser(params) {
      const complaint = await requireComplaint(params.tenantId, params.complaintId);
      if (!params.isOperatorOrAdmin && complaint.submittedBy !== params.userId) {
        throw new ForbiddenError(
          'You do not have permission to view this complaint.',
          'COMPLAINT_ACCESS_DENIED'
        );
      }
      return complaint;
    },

    async respondClarification(params) {
      const complaint = await requireComplaint(params.tenantId, params.complaintId);
      if (complaint.submittedBy !== params.userId) {
        throw new ForbiddenError(
          'You can only respond to clarifications for your own complaints.',
          'COMPLAINT_ACCESS_DENIED'
        );
      }

      const pending = await repository.findPendingClarification(params.complaintId);
      if (!pending) {
        throw new BadRequestError('No pending clarification request found for this complaint.');
      }

      await repository.respondClarification(pending.id, params.response);
      await repository.addTimelineEvent({
        complaintId: params.complaintId,
        actorId: params.userId,
        status: null,
        title: 'Citizen Provided Clarification',
        detail: `Citizen response: "${params.response.slice(0, 200)}${params.response.length > 200 ? '…' : ''}"`,
      });

      return requireComplaint(params.tenantId, params.complaintId);
    },

    async closeComplaint(params) {
      const complaint = await requireComplaint(params.tenantId, params.complaintId);
      if (complaint.submittedBy !== params.userId) {
        throw new ForbiddenError(
          'You can only close your own complaints.',
          'COMPLAINT_ACCESS_DENIED'
        );
      }
      if (complaint.status !== 'RESOLVED') {
        throw new BadRequestError(
          'Complaint can only be closed after it has been resolved by the municipal team.'
        );
      }

      const now = new Date().toISOString();
      await repository.updateComplaintStatus(
        params.tenantId,
        params.complaintId,
        'CLOSED',
        null,
        now
      );
      await repository.addTimelineEvent({
        complaintId: params.complaintId,
        actorId: params.userId,
        status: 'CLOSED',
        title: 'Complaint Closed by Citizen',
        detail: 'Citizen verified resolution and closed the grievance as satisfactory.',
      });

      return requireComplaint(params.tenantId, params.complaintId);
    },

    async listOperatorQueue(params) {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
      const offset = (page - 1) * pageSize;

      const result = await repository.listComplaints({
        tenantId: params.tenantId,
        status: params.status,
        priority: params.priority,
        categoryId: params.categoryId,
        search: params.search,
        breachOnly: params.breachOnly,
        zone: params.zone,
        limit: pageSize,
        offset,
      });
      return { ...result, page, pageSize };
    },

    async assignComplaint(params) {
      const complaint = await requireComplaint(params.tenantId, params.complaintId);
      if (complaint.status === 'CLOSED' || complaint.status === 'REJECTED') {
        throw new BadRequestError(`Cannot assign a ${complaint.status.toLowerCase()} complaint.`);
      }

      const updated = await repository.assignComplaint({
        tenantId: params.tenantId,
        complaintId: params.complaintId,
        officerName: params.input.officerName,
        crewName: params.input.crewName,
        officerId: params.input.officerId,
      });

      if (!updated) {
        throw new NotFoundError('Complaint not found.');
      }

      await repository.addTimelineEvent({
        complaintId: params.complaintId,
        actorId: params.actorId,
        status: 'ASSIGNED',
        title: 'Assigned to Municipal Team',
        detail: `Assigned to ${params.input.officerName} (${params.input.crewName}).`,
      });

      return requireComplaint(params.tenantId, params.complaintId);
    },

    async updateComplaintStatus(params) {
      const complaint = await requireComplaint(params.tenantId, params.complaintId);
      if (complaint.status === 'CLOSED') {
        throw new BadRequestError('Cannot update status of a closed complaint.');
      }

      const now = new Date().toISOString();
      const resolvedAt = params.input.status === 'RESOLVED' ? now : null;
      const closedAt = params.input.status === 'CLOSED' ? now : null;

      await repository.updateComplaintStatus(
        params.tenantId,
        params.complaintId,
        params.input.status,
        resolvedAt,
        closedAt
      );

      const statusLabels: Record<ComplaintStatus, string> = {
        SUBMITTED: 'Complaint Submitted & Triaged',
        ASSIGNED: 'Assigned to Municipal Team',
        IN_PROGRESS: 'Field Team Dispatched',
        RESOLVED: 'Resolved & Verified',
        CLOSED: 'Complaint Closed',
        REJECTED: 'Complaint Rejected',
      };

      await repository.addTimelineEvent({
        complaintId: params.complaintId,
        actorId: params.actorId,
        status: params.input.status,
        title: statusLabels[params.input.status] ?? params.input.status,
        detail: params.input.note ?? null,
      });

      return requireComplaint(params.tenantId, params.complaintId);
    },

    async requestClarification(params) {
      await requireComplaint(params.tenantId, params.complaintId);

      await repository.createClarification({
        complaintId: params.complaintId,
        requestedBy: params.actorId,
        message: params.message,
      });

      await repository.addTimelineEvent({
        complaintId: params.complaintId,
        actorId: params.actorId,
        status: null,
        title: 'Clarification Requested',
        detail: `Officer requested citizen clarification: "${params.message.slice(0, 200)}${params.message.length > 200 ? '…' : ''}"`,
      });

      return requireComplaint(params.tenantId, params.complaintId);
    },

    async submitManualComplaint(params) {
      let categoryName: string | null = null;
      let department: string | null = null;
      let slaHours = 24;

      if (params.input.categoryId) {
        const cat = await repository.findCategoryById(params.tenantId, params.input.categoryId);
        if (cat && cat.isActive) {
          categoryName = cat.name;
          department = cat.department;
          slaHours = cat.slaHours;
        }
      }

      const refCode = await repository.generateRefCode(params.tenantId, params.refPrefix);
      const title =
        params.input.title ||
        `${categoryName ?? 'Civic'} Issue — Manual Entry`;

      const slaDeadline = new Date(Date.now() + slaHours * 60 * 60 * 1000).toISOString();

      return repository.createComplaint({
        tenantId: params.tenantId,
        submittedBy: params.actorId,
        submittedByName: params.input.submittedByName,
        refCode,
        title,
        description: params.input.description,
        categoryId: params.input.categoryId,
        categoryName,
        department,
        priority: params.input.priority,
        locationText: params.input.locationText,
        zone: params.input.zone,
        evidenceUrl: params.input.evidenceUrl,
        slaDeadline,
      });
    },

    listStaff(params) {
      return repository.listStaff(params);
    },

    async provisionStaff(tenantId, input) {
      return repository.createStaff({
        tenantId,
        userId: input.userId,
        displayName: input.displayName,
        roleTitle: input.roleTitle,
        zoneDept: input.zoneDept,
        status: input.status,
      });
    },

    async updateStaff(tenantId, staffId, patch) {
      const updated = await repository.updateStaff(tenantId, staffId, patch);
      if (!updated) {
        throw new NotFoundError('Staff profile not found.');
      }
      return updated;
    },

    listNotices(tenantId) {
      return repository.listNotices(tenantId, true);
    },

    async broadcastNotice(tenantId, createdBy, input) {
      return repository.createNotice({
        tenantId,
        createdBy,
        title: input.title,
        message: input.message,
        severity: input.severity,
        targetZone: input.targetZone,
      });
    },

    async dismissNotice(tenantId, noticeId) {
      const updated = await repository.dismissNotice(tenantId, noticeId);
      if (!updated) {
        throw new NotFoundError('Notice not found.');
      }
      return updated;
    },

    listSlaThresholds(tenantId) {
      return repository.listSlaThresholds(tenantId);
    },

    upsertSlaThresholds(tenantId, thresholds) {
      return repository.upsertSlaThresholds(tenantId, thresholds);
    },

    getAnalytics(params) {
      return repository.getAnalytics(params);
    },
  };
}
