import { BadRequestError, type ErrorDetail } from '../../common/errors.js';
import type { AccountStatus } from './types.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeIndianMobile(raw: string): string | null {
  const digits = raw.replace(/[\s\-()]/g, '');
  let candidate = digits;
  if (candidate.startsWith('+91')) {
    candidate = candidate.slice(3);
  } else if (candidate.startsWith('91') && candidate.length === 12) {
    candidate = candidate.slice(2);
  } else if (candidate.startsWith('0') && candidate.length === 11) {
    candidate = candidate.slice(1);
  }

  return INDIAN_MOBILE_REGEX.test(candidate) ? candidate : null;
}

export function validatePasswordStrength(password: string): string[] {
  const errors: string[] = [];
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  }
  if (password.length > 128) {
    errors.push('Password must not exceed 128 characters.');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must include at least one uppercase letter.');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must include at least one lowercase letter.');
  }
  if (!/\d/.test(password)) {
    errors.push('Password must include at least one number.');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    errors.push('Password must include at least one special character.');
  }
  return errors;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError('Request body must be a JSON object.');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export interface CitizenRegisterInput {
  fullName: string;
  email: string;
  mobileNumber: string;
  password: string;
}

export function validateCitizenRegistration(body: unknown): CitizenRegisterInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const fullName = asString(data.fullName).trim();
  const emailRaw = asString(data.email);
  const mobileRaw = asString(data.mobileNumber);
  const password = asString(data.password);
  const confirmPassword = asString(data.confirmPassword);
  const acceptedTerms = data.acceptedTerms === true;

  if (fullName.length < 2 || fullName.length > 120) {
    details.push({
      field: 'fullName',
      message: 'Full name must be between 2 and 120 characters.',
    });
  }

  const email = normalizeEmail(emailRaw);
  if (!EMAIL_REGEX.test(email) || email.length > 255) {
    details.push({
      field: 'email',
      message: 'Enter a valid email address.',
    });
  }

  const mobileNumber = normalizeIndianMobile(mobileRaw);
  if (!mobileNumber) {
    details.push({
      field: 'mobileNumber',
      message: 'Enter a valid 10-digit Indian mobile number.',
    });
  }

  const strengthErrors = validatePasswordStrength(password);
  for (const message of strengthErrors) {
    details.push({ field: 'password', message });
  }

  if (confirmPassword !== password) {
    details.push({
      field: 'confirmPassword',
      message: 'Passwords do not match.',
    });
  }

  if (!acceptedTerms) {
    details.push({
      field: 'acceptedTerms',
      message: 'You must accept the Terms & Conditions to register.',
    });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the highlighted registration fields.', details);
  }

  return {
    fullName,
    email,
    mobileNumber: mobileNumber!,
    password,
  };
}

export interface AdminLoginInput {
  email: string;
  password: string;
  rememberMe: boolean;
}

export function validateAdminLogin(body: unknown): AdminLoginInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const email = normalizeEmail(asString(data.email));
  const password = asString(data.password);
  const rememberMe = data.rememberMe === true;

  if (!EMAIL_REGEX.test(email)) {
    details.push({ field: 'email', message: 'Enter a valid official administrator email.' });
  }
  if (password.length === 0) {
    details.push({ field: 'password', message: 'Password is required.' });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please provide valid login credentials.', details);
  }

  return { email, password, rememberMe };
}

export interface CitizenLoginInput {
  identifier: string;
  password: string;
  rememberMe: boolean;
}

export function validateCitizenLogin(body: unknown): CitizenLoginInput {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];

  const identifierRaw = asString(data.identifier).trim();
  const password = asString(data.password);
  const rememberMe = data.rememberMe === true;

  if (!identifierRaw) {
    details.push({
      field: 'identifier',
      message: 'Enter your registered email address or mobile number.',
    });
  } else {
    const looksLikeEmail = EMAIL_REGEX.test(normalizeEmail(identifierRaw));
    const looksLikeMobile = normalizeIndianMobile(identifierRaw) !== null;
    if (!looksLikeEmail && !looksLikeMobile) {
      details.push({
        field: 'identifier',
        message: 'Enter a valid email address or 10-digit Indian mobile number.',
      });
    }
  }

  if (password.length === 0) {
    details.push({ field: 'password', message: 'Password is required.' });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please provide valid login credentials.', details);
  }

  return { identifier: identifierRaw, password, rememberMe };
}

export function validateForgotPassword(body: unknown): { email: string } {
  const data = asRecord(body);
  const email = normalizeEmail(asString(data.email));
  if (!EMAIL_REGEX.test(email)) {
    throw new BadRequestError('Enter a valid email address.', [
      { field: 'email', message: 'Enter a valid email address.' },
    ]);
  }
  return { email };
}

export function validateResetPassword(body: unknown): {
  token: string;
  newPassword: string;
} {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const token = asString(data.token).trim();
  const newPassword = asString(data.newPassword);
  const confirmPassword = asString(data.confirmPassword);

  if (token.length < 16) {
    details.push({ field: 'token', message: 'A valid reset token is required.' });
  }

  for (const message of validatePasswordStrength(newPassword)) {
    details.push({ field: 'newPassword', message });
  }

  if (confirmPassword !== newPassword) {
    details.push({ field: 'confirmPassword', message: 'Passwords do not match.' });
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the password reset fields.', details);
  }

  return { token, newPassword };
}

export function validateProfileUpdate(body: unknown): {
  fullName?: string;
  mobileNumber?: string;
} {
  const data = asRecord(body);
  const details: ErrorDetail[] = [];
  const patch: { fullName?: string; mobileNumber?: string } = {};

  if (data.fullName !== undefined) {
    const fullName = asString(data.fullName).trim();
    if (fullName.length < 2 || fullName.length > 120) {
      details.push({
        field: 'fullName',
        message: 'Full name must be between 2 and 120 characters.',
      });
    } else {
      patch.fullName = fullName;
    }
  }

  if (data.mobileNumber !== undefined) {
    const mobileNumber = normalizeIndianMobile(asString(data.mobileNumber));
    if (!mobileNumber) {
      details.push({
        field: 'mobileNumber',
        message: 'Enter a valid 10-digit Indian mobile number.',
      });
    } else {
      patch.mobileNumber = mobileNumber;
    }
  }

  if (Object.keys(patch).length === 0 && details.length === 0) {
    throw new BadRequestError('Provide at least one permitted field to update (fullName or mobileNumber).');
  }

  if (details.length > 0) {
    throw new BadRequestError('Please correct the profile fields.', details);
  }

  return patch;
}

const VALID_STATUSES: readonly AccountStatus[] = ['ACTIVE', 'INACTIVE', 'SUSPENDED'];

export function validateAccountStatusUpdate(body: unknown): AccountStatus {
  const data = asRecord(body);
  const status = asString(data.accountStatus).trim().toUpperCase() as AccountStatus;
  if (!VALID_STATUSES.includes(status)) {
    throw new BadRequestError(`accountStatus must be one of: ${VALID_STATUSES.join(', ')}.`, [
      { field: 'accountStatus', message: `Use one of ${VALID_STATUSES.join(', ')}.` },
    ]);
  }
  return status;
}

export function assertUuid(id: string, label = 'ID'): string {
  if (!UUID_REGEX.test(id)) {
    throw new BadRequestError(`Invalid ${label} format.`);
  }
  return id;
}
