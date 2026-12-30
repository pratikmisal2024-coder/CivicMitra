import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ApiClientError } from '../../services/authApi';
import { AuthLayout } from './AuthLayout';

interface CitizenRegisterPageProps {
  onNavigate: (path: string, replace?: boolean) => void;
  onRegistered?: (message: string) => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

function normalizeMobile(raw: string): string {
  const digits = raw.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) return digits.slice(3);
  if (digits.startsWith('91') && digits.length === 12) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return digits.slice(1);
  return digits;
}

export const CitizenRegisterPage: React.FC<CitizenRegisterPageProps> = ({
  onNavigate,
  onRegistered,
}) => {
  const { registerCitizen, sessionError } = useAuth();
  const { t } = useLanguage();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [registeredMessage, setRegisteredMessage] = useState<string | null>(null);

  const passwordChecks = useMemo(
    () => [
      { label: 'At least 8 characters', ok: password.length >= 8 },
      { label: 'Uppercase letter', ok: /[A-Z]/.test(password) },
      { label: 'Lowercase letter', ok: /[a-z]/.test(password) },
      { label: 'Number', ok: /\d/.test(password) },
      { label: 'Special character', ok: /[^A-Za-z0-9]/.test(password) },
    ],
    [password]
  );

  const strengthScore = passwordChecks.filter((c) => c.ok).length;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors: Record<string, string> = {};

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const normalizedMobile = normalizeMobile(mobileNumber);

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      errors.fullName = 'Full name must be between 2 and 120 characters.';
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }
    if (!INDIAN_MOBILE_REGEX.test(normalizedMobile)) {
      errors.mobileNumber = 'Enter a valid 10-digit Indian mobile number (starts with 6–9).';
    }
    if (strengthScore < 5) {
      errors.password = 'Password must meet all security requirements below.';
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    if (!acceptedTerms) {
      errors.acceptedTerms = 'You must accept the Terms & Conditions to create an account.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError(null);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setSubmitting(true);

    try {
      const res = await registerCitizen({
        fullName: trimmedName,
        email: trimmedEmail,
        mobileNumber: normalizedMobile,
        password,
        confirmPassword,
        acceptedTerms,
      });
      setRegisteredMessage(res.message);
      onRegistered?.(res.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const nextFields: Record<string, string> = {};
        for (const detail of err.details) {
          if (detail.field) nextFields[detail.field] = detail.message;
        }
        setFieldErrors(nextFields);
        setFormError(err.message);
      } else {
        setFormError('Unable to complete registration. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (registeredMessage) {
    return (
      <AuthLayout
        badgeIcon="how_to_reg"
        badgeLabel="Citizen Registration"
        sideHeading="Your account is ready."
        sideDescription="Sign in with your registered email or mobile number to start submitting and tracking municipal grievances."
        securityNote="Citizen privileges are assigned automatically on the server to protect platform integrity."
        highlights={[
          {
            icon: 'verified',
            title: 'Unique Identity Protected',
            description: 'Duplicate email and mobile registrations are prevented server-side.',
          },
        ]}
      >
        <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-8 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-3xl">check_circle</span>
          </div>
          <div>
            <h2 className="font-display font-bold text-2xl text-on-surface">
              {t('registrationSuccess')}
            </h2>
            <p className="text-sm text-on-surface-variant mt-2">{registeredMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/citizen/login', true)}
            className="w-full py-2.5 px-4 rounded-xl bg-primary-container text-white text-sm font-semibold hover:bg-primary transition-colors cursor-pointer"
          >
            {t('continueToLogin')}
          </button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      badgeIcon="person_add"
      badgeLabel="Citizen Self-Registration"
      sideHeading="Create your CivicMitra citizen account."
      sideDescription="Register once to report civic issues, receive real-time officer updates, and maintain a complete history of your municipal requests."
      securityNote="Accounts are created with the CITIZEN role strictly enforced on the backend. Passwords are stored using salted scrypt hashing."
      highlights={[
        {
          icon: 'security',
          title: 'Strong Account Security',
          description: 'Passwords require mixed case, numbers, and special characters.',
        },
        {
          icon: 'support_agent',
          title: 'Direct Municipal Routing',
          description: 'Complaints are routed transparently to the responsible department.',
        },
      ]}
    >
      <div className="space-y-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-secondary mb-2">
            <span className="material-symbols-outlined text-[15px]">how_to_reg</span>
            <span>New Citizen Account</span>
          </span>
          <h2 className="font-display font-bold text-2xl text-on-surface">{t('createAccount')}</h2>
          <p className="text-sm text-on-surface-variant mt-1">{t('createAccountSubtitle')}</p>
        </div>

        {sessionError && (
          <div
            role="status"
            className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900"
          >
            <span className="material-symbols-outlined text-[16px] text-amber-700 shrink-0 mt-0.5">
              cloud_off
            </span>
            <span>{sessionError}</span>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 space-y-4 shadow-sm"
          noValidate
        >
          <div>
            <label htmlFor="reg-name" className="block text-xs font-semibold text-on-surface mb-1">
              {t('fullName')}
            </label>
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, fullName: '' }));
              }}
              placeholder="Enter your full name"
              className={`w-full px-3.5 py-2.5 rounded-xl border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary-container/20 ${
                fieldErrors.fullName
                  ? 'border-error'
                  : 'border-outline-variant focus:border-primary-container'
              }`}
            />
            {fieldErrors.fullName && (
              <p className="text-[11px] text-error mt-1">{fieldErrors.fullName}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="reg-email"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                {t('emailAddress')}
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, email: '' }));
                }}
                placeholder="you@example.com"
                className={`w-full px-3.5 py-2.5 rounded-xl border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary-container/20 ${
                  fieldErrors.email
                    ? 'border-error'
                    : 'border-outline-variant focus:border-primary-container'
                }`}
              />
              {fieldErrors.email && (
                <p className="text-[11px] text-error mt-1">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="reg-mobile"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                {t('mobileNumber')}
              </label>
              <div className="relative flex">
                <span className="inline-flex items-center px-2.5 rounded-l-xl border border-r-0 border-outline-variant bg-surface-container-low text-xs font-mono text-on-surface-variant">
                  +91
                </span>
                <input
                  id="reg-mobile"
                  type="tel"
                  autoComplete="tel"
                  value={mobileNumber}
                  onChange={(e) => {
                    setMobileNumber(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, mobileNumber: '' }));
                  }}
                  placeholder="9876543210"
                  className={`w-full px-3 py-2.5 rounded-r-xl border bg-surface text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-container/20 ${
                    fieldErrors.mobileNumber
                      ? 'border-error'
                      : 'border-outline-variant focus:border-primary-container'
                  }`}
                />
              </div>
              {fieldErrors.mobileNumber && (
                <p className="text-[11px] text-error mt-1">{fieldErrors.mobileNumber}</p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-password"
              className="block text-xs font-semibold text-on-surface mb-1"
            >
              {t('password')}
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, password: '' }));
                }}
                placeholder="Create a strong password"
                className={`w-full pl-3.5 pr-10 py-2.5 rounded-xl border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary-container/20 ${
                  fieldErrors.password
                    ? 'border-error'
                    : 'border-outline-variant focus:border-primary-container'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {showPassword ? 'visibility_off' : 'visibility'}
                </span>
              </button>
            </div>
            {fieldErrors.password && (
              <p className="text-[11px] text-error mt-1">{fieldErrors.password}</p>
            )}

            {/* Password strength indicator */}
            <div className="mt-2 space-y-1.5">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((level) => (
                  <div
                    key={level}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      strengthScore >= level
                        ? strengthScore <= 2
                          ? 'bg-error'
                          : strengthScore <= 4
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                        : 'bg-surface-container-high'
                    }`}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
                {passwordChecks.map((check) => (
                  <div
                    key={check.label}
                    className={`flex items-center gap-1 ${
                      check.ok ? 'text-emerald-700' : 'text-on-surface-variant'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[12px]">
                      {check.ok ? 'check_circle' : 'radio_button_unchecked'}
                    </span>
                    <span>{check.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-confirm"
              className="block text-xs font-semibold text-on-surface mb-1"
            >
              {t('confirmPassword')}
            </label>
            <input
              id="reg-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
              }}
              placeholder="Re-enter your password"
              className={`w-full px-3.5 py-2.5 rounded-xl border bg-surface text-sm focus:outline-none focus:ring-2 focus:ring-primary-container/20 ${
                fieldErrors.confirmPassword
                  ? 'border-error'
                  : 'border-outline-variant focus:border-primary-container'
              }`}
            />
            {fieldErrors.confirmPassword && (
              <p className="text-[11px] text-error mt-1">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          <div>
            <label className="flex items-start gap-2.5 text-xs text-on-surface-variant cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  setFieldErrors((prev) => ({ ...prev, acceptedTerms: '' }));
                }}
                className="mt-0.5 rounded border-outline-variant accent-primary-container"
              />
              <span>
                {t('acceptTerms')}{' '}
                <button
                  type="button"
                  onClick={() => setTermsOpen(true)}
                  className="font-semibold text-primary-container hover:underline cursor-pointer"
                >
                  {t('termsConditions')}
                </button>{' '}
                and confirm that the information provided is accurate for municipal service
                correspondence.
              </span>
            </label>
            {fieldErrors.acceptedTerms && (
              <p className="text-[11px] text-error mt-1">{fieldErrors.acceptedTerms}</p>
            )}
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-xl bg-error-container/70 border border-error/25 px-3 py-2.5 flex items-start gap-2 text-xs text-on-error-container"
            >
              <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5">error</span>
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-primary-container text-white text-sm font-semibold hover:bg-primary transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            {submitting ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                <span>{t('creatingAccount')}</span>
              </>
            ) : (
              <>
                <span>{t('registerAccount')}</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </>
            )}
          </button>

          <p className="text-center text-xs text-on-surface-variant pt-1">
            {t('alreadyHaveAccount')}{' '}
            <button
              type="button"
              onClick={() => onNavigate('/citizen/login')}
              className="font-semibold text-primary-container hover:underline cursor-pointer"
            >
              {t('signIn')}
            </button>
          </p>
        </form>
      </div>

      {termsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="terms-modal-title"
        >
          <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 id="terms-modal-title" className="font-display font-bold text-lg text-on-surface">
                CivicMitra Terms &amp; Conditions
              </h3>
              <button
                type="button"
                onClick={() => setTermsOpen(false)}
                aria-label="Close terms dialog"
                className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="space-y-2.5 text-xs text-on-surface-variant leading-relaxed max-h-64 overflow-y-auto pr-1">
              <p>
                1. <strong className="text-on-surface">Accurate Information:</strong> You agree to
                provide truthful contact details and factual descriptions when submitting municipal
                grievances.
              </p>
              <p>
                2. <strong className="text-on-surface">Account Role:</strong> Self-registered
                accounts are granted Citizen access only. Unauthorized attempts to access official
                administrative services are logged and prohibited.
              </p>
              <p>
                3. <strong className="text-on-surface">Privacy &amp; Security:</strong> Your mobile
                number and email address are used for grievance tracking and service notifications
                only. Passwords are stored exclusively as salted cryptographic hashes.
              </p>
              <p>
                4. <strong className="text-on-surface">Acceptable Use:</strong> Misuse, spam, or
                fraudulent submissions may lead to temporary or permanent account suspension by an
                authorized municipal administrator.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTermsOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setAcceptedTerms(true);
                  setFieldErrors((prev) => ({ ...prev, acceptedTerms: '' }));
                  setTermsOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold hover:bg-primary cursor-pointer"
              >
                Accept &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthLayout>
  );
};
