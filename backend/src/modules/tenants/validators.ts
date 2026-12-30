import { BadRequestError, type ErrorDetail } from '../../common/errors.js';
import type {
  MembershipRoleCode,
  MembershipStatus,
  OrganizationType,
  TenantStatus,
} from './types.js';

const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const CODE_REGEX = /^[A-Z0-9-]{2,24}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+]?[0-9\s\-()]{7,20}$/;
const PREFIX_REGEX = /^[A-Z0-9]{2,12}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_ORG_TYPES: readonly OrganizationType[] = [
  'MUNICIPAL_CORP',
  'MUNICIPALITY',
  'GRAM_PANCHAYAT',
  'CIVIC_BODY',
  'OTHER',
];
const VALID_TENANT_STATUSES: readonly TenantStatus[] = [
  'PENDING',
  'ACTIVE',
  'SUSPENDED',
  'INACTIVE',
];
const VALID_ROLE_CODES: readonly MembershipRoleCode[] = [
  'TENANT_ADMIN',
  'SUPERVISOR',
  'STAFF',
  'CITIZEN',
];
const VALID_MEMBERSHIP_STATUSES: readonly MembershipStatus[] = [
  'INVITED',
  'ACTIVE',
  'SUSPENDED',
  'REMOVED',
];

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError('Request body must be a JSON object.');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function assertTenantUuid(raw: string, label = 'tenant ID'): string {
  if (!UUID_REGEX.test(raw)) {
    throw new BadRequestError(`Invalid ${label} format.`);
  }
  return raw;
}

export interface CreateTenantInput {
  name: string;
  slug: string;
  code: string;
  organizationType: OrganizationType;
  contactEmail: string;
  contactPhone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  initialStatus: 'PENDING' | 'ACTIVE';
}

export function validateCreateTenant(body: unknown): CreateTenantInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const name = asString(data.name).trim();
  const slug = asString(data.slug).trim().toLowerCase();
  const code = asString(data.code).trim().toUpperCase();
  const organizationType = asString(data.organizationType).trim().toUpperCase() as OrganizationType;
  const contactEmail = asString(data.contactEmail).trim().toLowerCase();
  const contactPhoneRaw = asString(data.contactPhone).trim();
  const addressRaw = asString(data.address).trim();
  const cityRaw = asString(data.city).trim();
  const stateRaw = asString(data.state).trim();
  const initialStatusRaw = asString(data.initialStatus || 'PENDING').trim().toUpperCase();

  if (name.length < 3 || name.length > 160) {
    details.push({ field: 'name', message: 'Organization name must be between 3 and 160 characters.' });
  }
  if (!SLUG_REGEX.test(slug)) {
    details.push({
      field: 'slug',
      message: 'Slug must be 3–63 lowercase letters, numbers, or hyphens (no leading/trailing hyphen).',
    });
  }
  if (!CODE_REGEX.test(code)) {
    details.push({
      field: 'code',
      message: 'Code must be 2–24 uppercase letters, numbers, or hyphens.',
    });
  }
  if (!VALID_ORG_TYPES.includes(organizationType)) {
    details.push({
      field: 'organizationType',
      message: `Organization type must be one of: ${VALID_ORG_TYPES.join(', ')}.`,
    });
  }
  if (!EMAIL_REGEX.test(contactEmail) || contactEmail.length > 255) {
    details.push({ field: 'contactEmail', message: 'Enter a valid official contact email.' });
  }
  if (contactPhoneRaw && !PHONE_REGEX.test(contactPhoneRaw)) {
    details.push({ field: 'contactPhone', message: 'Enter a valid contact phone number.' });
  }
  if (initialStatusRaw !== 'PENDING' && initialStatusRaw !== 'ACTIVE') {
    details.push({
      field: 'initialStatus',
      message: 'initialStatus must be either PENDING or ACTIVE.',
    });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the organization registration fields.', details);
  }

  return {
    name,
    slug,
    code,
    organizationType,
    contactEmail,
    contactPhone: contactPhoneRaw || null,
    address: addressRaw || null,
    city: cityRaw || null,
    state: stateRaw || null,
    initialStatus: initialStatusRaw as 'PENDING' | 'ACTIVE',
  };
}

export interface UpdateTenantProfileInput {
  name?: string;
  contactEmail?: string;
  contactPhone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
}

export function validateUpdateTenantProfile(body: unknown): UpdateTenantProfileInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  for (const immutableField of ['id', 'slug', 'code', 'status', 'organizationType', 'createdBy']) {
    if (data[immutableField] !== undefined) {
      details.push({
        field: immutableField,
        message: `Field "${immutableField}" cannot be modified through profile settings.`,
      });
    }
  }

  const patch: UpdateTenantProfileInput = {};

  if (data.name !== undefined) {
    const name = asString(data.name).trim();
    if (name.length < 3 || name.length > 160) {
      details.push({ field: 'name', message: 'Organization name must be between 3 and 160 characters.' });
    } else {
      patch.name = name;
    }
  }
  if (data.contactEmail !== undefined) {
    const contactEmail = asString(data.contactEmail).trim().toLowerCase();
    if (!EMAIL_REGEX.test(contactEmail) || contactEmail.length > 255) {
      details.push({ field: 'contactEmail', message: 'Enter a valid official contact email.' });
    } else {
      patch.contactEmail = contactEmail;
    }
  }
  if (data.contactPhone !== undefined) {
    if (data.contactPhone === null || asString(data.contactPhone).trim() === '') {
      patch.contactPhone = null;
    } else {
      const phone = asString(data.contactPhone).trim();
      if (!PHONE_REGEX.test(phone)) {
        details.push({ field: 'contactPhone', message: 'Enter a valid contact phone number.' });
      } else {
        patch.contactPhone = phone;
      }
    }
  }
  if (data.address !== undefined) {
    patch.address = data.address === null ? null : asString(data.address).trim() || null;
  }
  if (data.city !== undefined) {
    patch.city = data.city === null ? null : asString(data.city).trim().slice(0, 100) || null;
  }
  if (data.state !== undefined) {
    patch.state = data.state === null ? null : asString(data.state).trim().slice(0, 100) || null;
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the organization profile fields.', details);
  }
  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one permitted profile field to update.');
  }

  return patch;
}

export interface UpdateTenantConfigInput {
  expectedVersion: number;
  timezone?: string;
  defaultLocale?: string;
  complaintRefPrefix?: string;
  allowPublicRegistration?: boolean;
  branding?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

export function validateUpdateTenantConfig(body: unknown): UpdateTenantConfigInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const expectedVersion = Number(data.configVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    details.push({
      field: 'configVersion',
      message: 'A valid positive integer configVersion is required for safe concurrent updates.',
    });
  }

  const patch: UpdateTenantConfigInput = { expectedVersion };

  if (data.timezone !== undefined) {
    const timezone = asString(data.timezone).trim();
    if (!timezone || !isValidTimezone(timezone)) {
      details.push({ field: 'timezone', message: 'Provide a valid IANA timezone (e.g., Asia/Kolkata).' });
    } else {
      patch.timezone = timezone;
    }
  }
  if (data.defaultLocale !== undefined) {
    const locale = asString(data.defaultLocale).trim();
    if (locale.length < 2 || locale.length > 16) {
      details.push({ field: 'defaultLocale', message: 'Provide a valid locale code (e.g., en-IN).' });
    } else {
      patch.defaultLocale = locale;
    }
  }
  if (data.complaintRefPrefix !== undefined) {
    const prefix = asString(data.complaintRefPrefix).trim().toUpperCase();
    if (!PREFIX_REGEX.test(prefix)) {
      details.push({
        field: 'complaintRefPrefix',
        message: 'Complaint reference prefix must be 2–12 uppercase letters or numbers.',
      });
    } else {
      patch.complaintRefPrefix = prefix;
    }
  }
  if (data.allowPublicRegistration !== undefined) {
    if (typeof data.allowPublicRegistration !== 'boolean') {
      details.push({
        field: 'allowPublicRegistration',
        message: 'allowPublicRegistration must be a boolean.',
      });
    } else {
      patch.allowPublicRegistration = data.allowPublicRegistration;
    }
  }
  if (data.branding !== undefined) {
    if (!isPlainObject(data.branding)) {
      details.push({ field: 'branding', message: 'branding must be a JSON object.' });
    } else {
      patch.branding = data.branding;
    }
  }
  if (data.settings !== undefined) {
    if (!isPlainObject(data.settings)) {
      details.push({ field: 'settings', message: 'settings must be a JSON object.' });
    } else {
      patch.settings = data.settings;
    }
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the configuration fields.', details);
  }
  const changedKeys = Object.keys(patch).filter((k) => k !== 'expectedVersion');
  if (changedKeys.length === 0) {
    throw new BadRequestError('Provide at least one configuration field to update.');
  }

  return patch;
}

export function validateTenantStatusUpdate(body: unknown): {
  status: TenantStatus;
  reason: string | null;
} {
  const data = asRecord(body);
  const status = asString(data.status).trim().toUpperCase() as TenantStatus;
  const reasonRaw = asString(data.reason).trim();
  const details: ErrorDetail[] = [];

  if (!VALID_TENANT_STATUSES.includes(status)) {
    details.push({
      field: 'status',
      message: `status must be one of: ${VALID_TENANT_STATUSES.join(', ')}.`,
    });
  }

  if ((status === 'SUSPENDED' || status === 'INACTIVE') && reasonRaw.length < 10) {
    details.push({
      field: 'reason',
      message: 'A clear reason (at least 10 characters) is required to suspend or deactivate a tenant.',
    });
  }
  if (reasonRaw.length > 500) {
    details.push({ field: 'reason', message: 'Reason must not exceed 500 characters.' });
  }

  if (details.length > 0) {
    throw new BadRequestError('Invalid tenant status update request.', details);
  }

  return { status, reason: reasonRaw || null };
}

export interface AddMembershipInput {
  userId?: string;
  email?: string;
  roleCode: MembershipRoleCode;
  status: MembershipStatus;
}

export function validateAddMembership(body: unknown): AddMembershipInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const userIdRaw = asString(data.userId).trim();
  const emailRaw = asString(data.email).trim().toLowerCase();
  const roleCode = asString(data.roleCode).trim().toUpperCase() as MembershipRoleCode;
  const status = asString(data.status || 'ACTIVE').trim().toUpperCase() as MembershipStatus;

  if (!userIdRaw && !emailRaw) {
    details.push({
      field: 'email',
      message: 'Provide either a registered user email address or userId.',
    });
  }
  if (userIdRaw && !UUID_REGEX.test(userIdRaw)) {
    details.push({ field: 'userId', message: 'Invalid userId UUID format.' });
  }
  if (emailRaw && !EMAIL_REGEX.test(emailRaw)) {
    details.push({ field: 'email', message: 'Enter a valid email address.' });
  }
  if (!VALID_ROLE_CODES.includes(roleCode)) {
    details.push({
      field: 'roleCode',
      message: `roleCode must be one of: ${VALID_ROLE_CODES.join(', ')}.`,
    });
  }
  if (!VALID_MEMBERSHIP_STATUSES.includes(status)) {
    details.push({
      field: 'status',
      message: `status must be one of: ${VALID_MEMBERSHIP_STATUSES.join(', ')}.`,
    });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the membership fields.', details);
  }

  return {
    ...(userIdRaw ? { userId: userIdRaw } : {}),
    ...(emailRaw ? { email: emailRaw } : {}),
    roleCode,
    status,
  };
}

export interface UpdateMembershipInput {
  roleCode?: MembershipRoleCode;
  status?: MembershipStatus;
}

export function validateUpdateMembership(body: unknown): UpdateMembershipInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const patch: UpdateMembershipInput = {};

  if (data.roleCode !== undefined) {
    const roleCode = asString(data.roleCode).trim().toUpperCase() as MembershipRoleCode;
    if (!VALID_ROLE_CODES.includes(roleCode)) {
      details.push({
        field: 'roleCode',
        message: `roleCode must be one of: ${VALID_ROLE_CODES.join(', ')}.`,
      });
    } else {
      patch.roleCode = roleCode;
    }
  }
  if (data.status !== undefined) {
    const status = asString(data.status).trim().toUpperCase() as MembershipStatus;
    if (!VALID_MEMBERSHIP_STATUSES.includes(status)) {
      details.push({
        field: 'status',
        message: `status must be one of: ${VALID_MEMBERSHIP_STATUSES.join(', ')}.`,
      });
    } else {
      patch.status = status;
    }
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the membership update fields.', details);
  }
  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide roleCode and/or status to update.');
  }

  return patch;
}

export function parseTenantStatusFilter(raw: unknown): TenantStatus | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as TenantStatus;
  return VALID_TENANT_STATUSES.includes(upper) ? upper : undefined;
}

export function parseOrgTypeFilter(raw: unknown): OrganizationType | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as OrganizationType;
  return VALID_ORG_TYPES.includes(upper) ? upper : undefined;
}

export function parseMembershipStatusFilter(raw: unknown): MembershipStatus | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as MembershipStatus;
  return VALID_MEMBERSHIP_STATUSES.includes(upper) ? upper : undefined;
}

export function parseRoleCodeFilter(raw: unknown): MembershipRoleCode | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as MembershipRoleCode;
  return VALID_ROLE_CODES.includes(upper) ? upper : undefined;
}
