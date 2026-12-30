import { BadRequestError, type ErrorDetail } from '../../common/errors.js';
import type { ComplaintPriority, ComplaintStatus, NoticeSeverity, StaffStatus } from './types.js';
import {
  VALID_COMPLAINT_STATUSES,
  VALID_NOTICE_SEVERITIES,
  VALID_PRIORITIES,
  VALID_STAFF_STATUSES,
} from './types.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError('Request body must be a JSON object.');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function assertComplaintUuid(raw: string, label = 'ID'): string {
  if (!UUID_REGEX.test(raw)) {
    throw new BadRequestError(`Invalid ${label} format.`);
  }
  return raw;
}

// --- Complaint submission ---

export interface SubmitComplaintInput {
  categoryId: string | null;
  title: string | null;
  description: string;
  locationText: string | null;
  zone: string | null;
  priority: ComplaintPriority;
  evidenceUrl: string | null;
}

export function validateSubmitComplaint(body: unknown): SubmitComplaintInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const categoryIdRaw = asString(data.categoryId).trim();
  const title = asString(data.title).trim() || null;
  const description = asString(data.description).trim();
  const locationText = asString(data.locationText).trim() || null;
  const zone = asString(data.zone).trim() || null;
  const priorityRaw = asString(data.priority || 'MEDIUM').trim().toUpperCase() as ComplaintPriority;
  const evidenceUrl = asString(data.evidenceUrl).trim() || null;

  if (categoryIdRaw && !UUID_REGEX.test(categoryIdRaw)) {
    details.push({ field: 'categoryId', message: 'Invalid category ID format.' });
  }
  if (!description || description.length < 10) {
    details.push({ field: 'description', message: 'Description must be at least 10 characters.' });
  }
  if (description.length > 2000) {
    details.push({ field: 'description', message: 'Description must not exceed 2000 characters.' });
  }
  if (title && title.length > 200) {
    details.push({ field: 'title', message: 'Title must not exceed 200 characters.' });
  }
  if (!VALID_PRIORITIES.includes(priorityRaw)) {
    details.push({
      field: 'priority',
      message: `Priority must be one of: ${VALID_PRIORITIES.join(', ')}.`,
    });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the complaint fields.', details);
  }

  return {
    categoryId: categoryIdRaw || null,
    title,
    description,
    locationText,
    zone,
    priority: priorityRaw,
    evidenceUrl,
  };
}

// --- Manual complaint (operator) ---

export interface ManualComplaintInput extends SubmitComplaintInput {
  submittedByName: string;
}

export function validateManualComplaint(body: unknown): ManualComplaintInput {
  const data = asRecord(body);
  const base = validateSubmitComplaint(body);

  const submittedByName = asString(data.submittedBy).trim();
  if (!submittedByName || submittedByName.length < 2) {
    throw new BadRequestError('submittedBy (name) is required for manual complaint entry.', [
      { field: 'submittedBy', message: 'Provide the submitter name (minimum 2 characters).' },
    ]);
  }

  return { ...base, submittedByName };
}

// --- Assign complaint ---

export interface AssignComplaintInput {
  officerName: string;
  crewName: string;
  officerId: string | null;
}

export function validateAssignComplaint(body: unknown): AssignComplaintInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const officerName = asString(data.officerName).trim();
  const crewName = asString(data.crewName).trim();
  const officerIdRaw = asString(data.officerId).trim();

  if (!officerName || officerName.length < 2) {
    details.push({ field: 'officerName', message: 'Officer name is required (minimum 2 characters).' });
  }
  if (!crewName || crewName.length < 2) {
    details.push({ field: 'crewName', message: 'Crew name is required (minimum 2 characters).' });
  }
  if (officerIdRaw && !UUID_REGEX.test(officerIdRaw)) {
    details.push({ field: 'officerId', message: 'Invalid officerId UUID format.' });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the assignment fields.', details);
  }

  return { officerName, crewName, officerId: officerIdRaw || null };
}

// --- Update complaint status ---

export interface UpdateStatusInput {
  status: ComplaintStatus;
  note: string | null;
}

export function validateUpdateStatus(body: unknown): UpdateStatusInput {
  const data = asRecord(body);
  const status = asString(data.status).trim().toUpperCase() as ComplaintStatus;
  const note = asString(data.note).trim() || null;

  if (!VALID_COMPLAINT_STATUSES.includes(status)) {
    throw new BadRequestError('Invalid complaint status.', [
      { field: 'status', message: `Status must be one of: ${VALID_COMPLAINT_STATUSES.join(', ')}.` },
    ]);
  }

  return { status, note };
}

// --- Clarification request ---

export function validateClarificationRequest(body: unknown): { message: string } {
  const data = asRecord(body);
  const message = asString(data.message).trim();
  if (!message || message.length < 10) {
    throw new BadRequestError('Clarification message is required (minimum 10 characters).', [
      { field: 'message', message: 'Please provide a clear clarification request (at least 10 characters).' },
    ]);
  }
  if (message.length > 1000) {
    throw new BadRequestError('Clarification message must not exceed 1000 characters.', [
      { field: 'message', message: 'Message too long (max 1000 characters).' },
    ]);
  }
  return { message };
}

// --- Clarification response ---

export function validateClarificationResponse(body: unknown): { response: string } {
  const data = asRecord(body);
  const response = asString(data.response).trim();
  if (!response || response.length < 5) {
    throw new BadRequestError('Response is required (minimum 5 characters).', [
      { field: 'response', message: 'Please provide a response (at least 5 characters).' },
    ]);
  }
  if (response.length > 2000) {
    throw new BadRequestError('Response must not exceed 2000 characters.', [
      { field: 'response', message: 'Response too long (max 2000 characters).' },
    ]);
  }
  return { response };
}

// --- Close complaint ---

export function validateCloseComplaint(body: unknown): { satisfied: boolean } {
  const data = asRecord(body);
  if (typeof data.satisfied !== 'boolean' || data.satisfied !== true) {
    throw new BadRequestError('Provide { satisfied: true } to confirm closure.', [
      { field: 'satisfied', message: 'Must be true to close the complaint.' },
    ]);
  }
  return { satisfied: true };
}

// --- Create / update category ---

export interface CategoryInput {
  name: string;
  description: string | null;
  department: string;
  slaHours: number;
  escalationHours: number;
  isActive: boolean;
}

export function validateCategoryInput(body: unknown): CategoryInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const name = asString(data.name).trim();
  const description = asString(data.description).trim() || null;
  const department = asString(data.department).trim();
  const slaHoursRaw = Number(data.slaHours ?? 24);
  const escalationHoursRaw = Number(data.escalationHours ?? 48);
  const isActive = typeof data.isActive === 'boolean' ? data.isActive : true;

  if (!name || name.length < 2 || name.length > 100) {
    details.push({ field: 'name', message: 'Category name must be between 2 and 100 characters.' });
  }
  if (!department || department.length < 2 || department.length > 100) {
    details.push({ field: 'department', message: 'Department must be between 2 and 100 characters.' });
  }
  if (!Number.isInteger(slaHoursRaw) || slaHoursRaw < 1 || slaHoursRaw > 720) {
    details.push({ field: 'slaHours', message: 'SLA hours must be an integer between 1 and 720.' });
  }
  if (!Number.isInteger(escalationHoursRaw) || escalationHoursRaw < 1 || escalationHoursRaw > 720) {
    details.push({ field: 'escalationHours', message: 'Escalation hours must be an integer between 1 and 720.' });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the category fields.', details);
  }

  return { name, description, department, slaHours: slaHoursRaw, escalationHours: escalationHoursRaw, isActive };
}

export function validateUpdateCategory(body: unknown): Partial<CategoryInput> {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const patch: Partial<CategoryInput> = {};

  if (data.name !== undefined) {
    const name = asString(data.name).trim();
    if (!name || name.length < 2 || name.length > 100) {
      details.push({ field: 'name', message: 'Category name must be between 2 and 100 characters.' });
    } else {
      patch.name = name;
    }
  }
  if (data.description !== undefined) {
    patch.description = asString(data.description).trim() || null;
  }
  if (data.department !== undefined) {
    const department = asString(data.department).trim();
    if (!department || department.length < 2 || department.length > 100) {
      details.push({ field: 'department', message: 'Department must be between 2 and 100 characters.' });
    } else {
      patch.department = department;
    }
  }
  if (data.slaHours !== undefined) {
    const v = Number(data.slaHours);
    if (!Number.isInteger(v) || v < 1 || v > 720) {
      details.push({ field: 'slaHours', message: 'SLA hours must be an integer between 1 and 720.' });
    } else {
      patch.slaHours = v;
    }
  }
  if (data.escalationHours !== undefined) {
    const v = Number(data.escalationHours);
    if (!Number.isInteger(v) || v < 1 || v > 720) {
      details.push({ field: 'escalationHours', message: 'Escalation hours must be an integer between 1 and 720.' });
    } else {
      patch.escalationHours = v;
    }
  }
  if (data.isActive !== undefined) {
    if (typeof data.isActive !== 'boolean') {
      details.push({ field: 'isActive', message: 'isActive must be a boolean.' });
    } else {
      patch.isActive = data.isActive;
    }
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the category fields.', details);
  }
  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one field to update.');
  }

  return patch;
}

// --- Staff profile ---

export interface ProvisionStaffInput {
  userId: string | null;
  displayName: string;
  roleTitle: string;
  zoneDept: string | null;
  status: StaffStatus;
}

export function validateProvisionStaff(body: unknown): ProvisionStaffInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const userIdRaw = asString(data.userId).trim();
  const displayName = asString(data.displayName).trim();
  const roleTitle = asString(data.roleTitle).trim();
  const zoneDept = asString(data.zoneDept).trim() || null;
  const statusRaw = asString(data.status || 'ACTIVE').trim().toUpperCase() as StaffStatus;

  if (userIdRaw && !UUID_REGEX.test(userIdRaw)) {
    details.push({ field: 'userId', message: 'Invalid userId UUID format.' });
  }
  if (!displayName || displayName.length < 2 || displayName.length > 120) {
    details.push({ field: 'displayName', message: 'Display name must be between 2 and 120 characters.' });
  }
  if (!roleTitle || roleTitle.length < 2 || roleTitle.length > 80) {
    details.push({ field: 'roleTitle', message: 'Role title must be between 2 and 80 characters.' });
  }
  if (!VALID_STAFF_STATUSES.includes(statusRaw)) {
    details.push({
      field: 'status',
      message: `Status must be one of: ${VALID_STAFF_STATUSES.join(', ')}.`,
    });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the staff fields.', details);
  }

  return { userId: userIdRaw || null, displayName, roleTitle, zoneDept, status: statusRaw };
}

export interface UpdateStaffInput {
  roleTitle?: string;
  zoneDept?: string | null;
  status?: StaffStatus;
}

export function validateUpdateStaff(body: unknown): UpdateStaffInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const patch: UpdateStaffInput = {};

  if (data.roleTitle !== undefined) {
    const roleTitle = asString(data.roleTitle).trim();
    if (!roleTitle || roleTitle.length < 2 || roleTitle.length > 80) {
      details.push({ field: 'roleTitle', message: 'Role title must be between 2 and 80 characters.' });
    } else {
      patch.roleTitle = roleTitle;
    }
  }
  if (data.zoneDept !== undefined) {
    patch.zoneDept = data.zoneDept === null ? null : asString(data.zoneDept).trim() || null;
  }
  if (data.status !== undefined) {
    const status = asString(data.status).trim().toUpperCase() as StaffStatus;
    if (!VALID_STAFF_STATUSES.includes(status)) {
      details.push({
        field: 'status',
        message: `Status must be one of: ${VALID_STAFF_STATUSES.join(', ')}.`,
      });
    } else {
      patch.status = status;
    }
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the staff update fields.', details);
  }
  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one field to update.');
  }

  return patch;
}

// --- Broadcast notice ---

export interface BroadcastNoticeInput {
  title: string;
  message: string;
  severity: NoticeSeverity;
  targetZone: string;
}

export function validateBroadcastNotice(body: unknown): BroadcastNoticeInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const title = asString(data.title).trim();
  const message = asString(data.message).trim();
  const severityRaw = asString(data.severity || 'ADVISORY').trim().toUpperCase() as NoticeSeverity;
  const targetZone = asString(data.targetZone || 'All Zones').trim();

  if (!title || title.length < 3 || title.length > 200) {
    details.push({ field: 'title', message: 'Title must be between 3 and 200 characters.' });
  }
  if (!message || message.length < 10 || message.length > 2000) {
    details.push({ field: 'message', message: 'Message must be between 10 and 2000 characters.' });
  }
  if (!VALID_NOTICE_SEVERITIES.includes(severityRaw)) {
    details.push({
      field: 'severity',
      message: `Severity must be one of: ${VALID_NOTICE_SEVERITIES.join(', ')}.`,
    });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the broadcast notice fields.', details);
  }

  return { title, message, severity: severityRaw, targetZone };
}

// --- SLA thresholds ---

export interface SlaThresholdInput {
  categoryName: string;
  department: string;
  targetHours: number;
  escalationHours: number;
}

export function validateSlaThresholds(body: unknown): { thresholds: SlaThresholdInput[] } {
  const data = asRecord(body);
  if (!Array.isArray(data.thresholds)) {
    throw new BadRequestError('thresholds must be an array.');
  }
  const thresholds: SlaThresholdInput[] = [];
  const details: ErrorDetail[] = [];

  for (let i = 0; i < (data.thresholds as unknown[]).length; i++) {
    const item = (data.thresholds as unknown[])[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      details.push({ message: `thresholds[${i}] must be an object.` });
      continue;
    }
    const t = item as Record<string, unknown>;
    const categoryName = asString(t.categoryName).trim();
    const department = asString(t.department).trim();
    const targetHours = Number(t.targetHours ?? 24);
    const escalationHours = Number(t.escalationHours ?? 48);

    if (!categoryName || categoryName.length < 2) {
      details.push({ field: `thresholds[${i}].categoryName`, message: 'categoryName is required.' });
    }
    if (!department || department.length < 2) {
      details.push({ field: `thresholds[${i}].department`, message: 'department is required.' });
    }
    if (!Number.isInteger(targetHours) || targetHours < 1 || targetHours > 720) {
      details.push({ field: `thresholds[${i}].targetHours`, message: 'targetHours must be an integer between 1 and 720.' });
    }
    if (!Number.isInteger(escalationHours) || escalationHours < 1 || escalationHours > 720) {
      details.push({ field: `thresholds[${i}].escalationHours`, message: 'escalationHours must be an integer between 1 and 720.' });
    }

    thresholds.push({ categoryName, department, targetHours, escalationHours });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the SLA threshold fields.', details);
  }
  if (thresholds.length === 0) {
    throw new BadRequestError('Provide at least one SLA threshold entry.');
  }

  return { thresholds };
}

// --- Query param parsers ---

export function parseComplaintStatusFilter(raw: unknown): ComplaintStatus | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as ComplaintStatus;
  return VALID_COMPLAINT_STATUSES.includes(upper) ? upper : undefined;
}

export function parsePriorityFilter(raw: unknown): ComplaintPriority | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as ComplaintPriority;
  return VALID_PRIORITIES.includes(upper) ? upper : undefined;
}

export function parseStaffStatusFilter(raw: unknown): StaffStatus | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as StaffStatus;
  return VALID_STAFF_STATUSES.includes(upper) ? upper : undefined;
}
