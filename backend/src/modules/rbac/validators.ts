import { BadRequestError, type ErrorDetail } from '../../common/errors.js';
import { normalizeEmail, normalizeIndianMobile, validatePasswordStrength } from '../auth/validators.js';
import { TENANT_PERMISSION_KEYS } from './catalog.js';
import type { InvitationStatus, RoleStatus, TenantUserStatus } from './types.js';

const ROLE_KEY_REGEX = /^[A-Z][A-Z0-9_]{1,39}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const VALID_ROLE_STATUSES: readonly RoleStatus[] = ['ACTIVE', 'ARCHIVED'];
const VALID_USER_STATUSES: readonly TenantUserStatus[] = ['INVITED', 'ACTIVE', 'SUSPENDED', 'REMOVED'];
const VALID_INVITE_STATUSES: readonly InvitationStatus[] = ['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED'];

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError('Request body must be a JSON object.');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseUuidArray(raw: unknown, field: string, details: ErrorDetail[]): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    details.push({ field, message: `${field} must be an array of UUIDs.` });
    return [];
  }
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !UUID_REGEX.test(item.trim())) {
      details.push({ field, message: `Invalid UUID in ${field}.` });
      return [];
    }
    unique.add(item.trim());
  }
  return Array.from(unique);
}

function parsePermissionKeys(raw: unknown, details: ErrorDetail[]): string[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    details.push({
      field: 'permissions',
      message: 'Provide at least one valid tenant permission key.',
    });
    return [];
  }

  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') {
      details.push({ field: 'permissions', message: 'Permission keys must be strings.' });
      return [];
    }
    const key = item.trim();
    if (!TENANT_PERMISSION_KEYS.has(key)) {
      details.push({
        field: 'permissions',
        message: `Permission "${key}" is unknown or restricted to platform operators.`,
      });
    } else {
      unique.add(key);
    }
  }
  return Array.from(unique);
}

export function assertRbacUuid(raw: string, label = 'ID'): string {
  if (!UUID_REGEX.test(raw)) {
    throw new BadRequestError(`Invalid ${label} format.`);
  }
  return raw;
}

export function validateCreateInvitation(body: unknown): {
  email: string;
  roleIds: string[];
  departmentIds: string[];
  expiresInHours: number;
} {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const email = normalizeEmail(asString(data.email));
  if (!EMAIL_REGEX.test(email)) {
    details.push({ field: 'email', message: 'Enter a valid email address.' });
  }

  const roleIds = parseUuidArray(data.roleIds, 'roleIds', details);
  if (roleIds.length === 0 && !details.some((d) => d.field === 'roleIds')) {
    details.push({ field: 'roleIds', message: 'Select at least one role for the invitation.' });
  }

  const departmentIds = parseUuidArray(data.departmentIds, 'departmentIds', details);
  const expiresRaw = data.expiresInHours === undefined ? 72 : Number(data.expiresInHours);
  if (!Number.isInteger(expiresRaw) || expiresRaw < 1 || expiresRaw > 336) {
    details.push({
      field: 'expiresInHours',
      message: 'expiresInHours must be an integer between 1 and 336.',
    });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the invitation fields.', details);
  }

  return { email, roleIds, departmentIds, expiresInHours: expiresRaw };
}

export function validateAcceptInvitation(body: unknown): {
  token: string;
  fullName?: string;
  mobileNumber?: string;
  password?: string;
  confirmPassword?: string;
} {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const token = asString(data.token).trim();

  if (token.length < 16) {
    details.push({ field: 'token', message: 'A valid invitation token is required.' });
  }

  const fullNameRaw = asString(data.fullName).trim();
  const mobileRaw = asString(data.mobileNumber).trim();
  const password = asString(data.password);
  const confirmPassword = asString(data.confirmPassword);

  const output: {
    token: string;
    fullName?: string;
    mobileNumber?: string;
    password?: string;
    confirmPassword?: string;
  } = { token };

  if (fullNameRaw) {
    if (fullNameRaw.length < 2 || fullNameRaw.length > 120) {
      details.push({ field: 'fullName', message: 'Full name must be between 2 and 120 characters.' });
    } else {
      output.fullName = fullNameRaw;
    }
  }

  if (mobileRaw) {
    const mobile = normalizeIndianMobile(mobileRaw);
    if (!mobile) {
      details.push({ field: 'mobileNumber', message: 'Enter a valid 10-digit Indian mobile number.' });
    } else {
      output.mobileNumber = mobile;
    }
  }

  if (password) {
    for (const msg of validatePasswordStrength(password)) {
      details.push({ field: 'password', message: msg });
    }
    if (confirmPassword !== password) {
      details.push({ field: 'confirmPassword', message: 'Passwords do not match.' });
    }
    output.password = password;
    output.confirmPassword = confirmPassword;
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the invitation acceptance fields.', details);
  }

  return output;
}

export function validateCreateRole(body: unknown): {
  key: string;
  name: string;
  description: string | null;
  permissions: string[];
} {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const key = asString(data.key).trim().toUpperCase();
  const name = asString(data.name).trim();
  const description = asString(data.description).trim() || null;

  if (!ROLE_KEY_REGEX.test(key)) {
    details.push({
      field: 'key',
      message: 'Role key must be 2–40 uppercase letters, numbers, or underscores (starting with a letter).',
    });
  }
  if (name.length < 2 || name.length > 80) {
    details.push({ field: 'name', message: 'Role name must be between 2 and 80 characters.' });
  }

  const permissions = parsePermissionKeys(data.permissions, details);

  if (details.length > 0) {
    throw new BadRequestError('Please correct the role definition fields.', details);
  }

  return { key, name, description, permissions };
}

export function validateUpdateRole(body: unknown): {
  name?: string;
  description?: string | null;
  status?: RoleStatus;
  permissions?: string[];
} {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const patch: {
    name?: string;
    description?: string | null;
    status?: RoleStatus;
    permissions?: string[];
  } = {};

  if (data.name !== undefined) {
    const name = asString(data.name).trim();
    if (name.length < 2 || name.length > 80) {
      details.push({ field: 'name', message: 'Role name must be between 2 and 80 characters.' });
    } else {
      patch.name = name;
    }
  }
  if (data.description !== undefined) {
    patch.description = data.description === null ? null : asString(data.description).trim() || null;
  }
  if (data.status !== undefined) {
    const status = asString(data.status).trim().toUpperCase() as RoleStatus;
    if (!VALID_ROLE_STATUSES.includes(status)) {
      details.push({ field: 'status', message: `status must be one of: ${VALID_ROLE_STATUSES.join(', ')}.` });
    } else {
      patch.status = status;
    }
  }
  if (data.permissions !== undefined) {
    patch.permissions = parsePermissionKeys(data.permissions, details);
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the role update fields.', details);
  }
  if (Object.keys(patch).length === 0) {
    throw new BadRequestError('Provide at least one field to update.');
  }

  return patch;
}

export function validateAssignUserRoles(body: unknown): {
  roleIds: string[];
  departmentScopeIds?: string[];
} {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const roleIds = parseUuidArray(data.roleIds, 'roleIds', details);

  if (roleIds.length === 0 && !details.some((d) => d.field === 'roleIds')) {
    details.push({ field: 'roleIds', message: 'Assign at least one active role.' });
  }

  let departmentScopeIds: string[] | undefined;
  if (data.departmentScopeIds !== undefined) {
    departmentScopeIds = parseUuidArray(data.departmentScopeIds, 'departmentScopeIds', details);
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the role assignment fields.', details);
  }

  return {
    roleIds,
    ...(departmentScopeIds !== undefined ? { departmentScopeIds } : {}),
  };
}

export function validateTenantUserStatus(body: unknown): TenantUserStatus {
  const data = asRecord(body);
  const status = asString(data.status).trim().toUpperCase() as TenantUserStatus;
  if (!VALID_USER_STATUSES.includes(status)) {
    throw new BadRequestError(`status must be one of: ${VALID_USER_STATUSES.join(', ')}.`, [
      { field: 'status', message: `Use one of ${VALID_USER_STATUSES.join(', ')}.` },
    ]);
  }
  return status;
}

export function parseInvitationStatusFilter(raw: unknown): InvitationStatus | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as InvitationStatus;
  return VALID_INVITE_STATUSES.includes(upper) ? upper : undefined;
}

export function parseTenantUserStatusFilter(raw: unknown): TenantUserStatus | undefined {
  if (typeof raw !== 'string') return undefined;
  const upper = raw.trim().toUpperCase() as TenantUserStatus;
  return VALID_USER_STATUSES.includes(upper) ? upper : undefined;
}
