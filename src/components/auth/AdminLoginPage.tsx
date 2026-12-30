import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useCivic } from '../../context/CivicContext';
import { useLanguage } from '../../context/LanguageContext';
import { ApiClientError } from '../../services/authApi';
import { AuthLayout } from './AuthLayout';
import { ForgotPasswordDialog } from './ForgotPasswordDialog';

interface AdminLoginPageProps {
  onNavigate: (path: string, replace?: boolean) => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({ onNavigate }) => {
  const { loginAdmin, sessionError } = useAuth();
  const { pushToast } = useCivic();
  const { t } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors: Record<string, string> = {};
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Enter a valid official administrator email address.';
    }
    if (!password) {
      errors.password = 'Enter your administrator password.';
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
      const user = await loginAdmin({ email: trimmedEmail, password, rememberMe });
      pushToast('Administrator Authenticated', `Signed in as ${user.fullName}.`, 'success');
      onNavigate('/admin/dashboard', true);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const nextFields: Record<string, string> = {};
        for (const detail of err.details) {
          if (detail.field) nextFields[detail.field] = detail.message;
        }
        setFieldErrors(nextFields);
        setFormError(err.message);
      } else {
        setFormError('Unable to complete administrator sign-in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      variant="admin"
      badgeIcon="admin_panel_settings"
      badgeLabel="Restricted Official Portal"
      sideHeading="Municipal Administration & Oversight"
      sideDescription="Authorized administrators manage registered citizens, assign grievances, monitor SLA compliance, and review immutable authentication audit logs."
      securityNote="Administrator accounts cannot be self-registered. Access requires verified ADMIN privileges enforced server-side. All sign-in attempts are audited."
      highlights={[
        {
          icon: 'policy',
          title: 'Server-Enforced RBAC',
          description: 'Every administrative API validates session integrity and ADMIN role status.',
        },
        {
          icon: 'history',
          title: 'Audited Access Control',
          description: 'Sign-ins, denials, and account status changes are recorded with timestamps.',
        },
      ]}
    >
      <div className="space-y-6">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-secondary mb-2">
            <span className="material-symbols-outlined text-[15px]">shield_lock</span>
            <span>{t('administratorPortal')}</span>
          </span>
          <h2 className="font-display font-bold text-2xl text-on-surface">{t('adminSignIn')}</h2>
          <p className="text-sm text-on-surface-variant mt-1">{t('adminSignInSubtitle')}</p>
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
            <label
              htmlFor="admin-email"
              className="block text-xs font-semibold text-on-surface mb-1.5"
            >
              {t('officialAdminEmail')}
            </label>
            <div className="relative">
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                mail
              </span>
              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, email: '' }));
                  setFormError(null);
                }}
                placeholder="admin@municipality.gov.in"
                className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border bg-surface text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/20 ${
                  fieldErrors.email ? 'border-error' : 'border-outline-variant focus:border-primary-container'
                }`}
              />
            </div>
            {fieldErrors.email && (
              <p className="text-[11px] text-error mt-1">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-on-surface"
              >
                {t('password')}
              </label>
              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="text-xs font-medium text-secondary hover:text-primary cursor-pointer"
              >
                {t('forgotPassword')}
              </button>
            </div>
            <div className="relative">
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                lock
              </span>
              <input
                id="admin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, password: '' }));
                  setFormError(null);
                }}
                placeholder="Enter your password"
                className={`w-full pl-10 pr-10 py-2.5 rounded-xl border bg-surface text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary-container/20 ${
                  fieldErrors.password ? 'border-error' : 'border-outline-variant focus:border-primary-container'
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
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer select-none pt-0.5">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-outline-variant accent-primary-container"
            />
            <span>{t('rememberMe')}</span>
          </label>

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
                <span>{t('verifyingCredentials')}</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[18px]">lock</span>
                <span>{t('secureAdminLogin')}</span>
              </>
            )}
          </button>
        </form>

        <div className="rounded-xl bg-surface-container-low border border-outline-variant p-3.5 text-xs text-on-surface-variant flex items-center justify-between gap-3">
          <span>{t('areYouCitizen')}</span>
          <button
            type="button"
            onClick={() => onNavigate('/citizen/login')}
            className="font-semibold text-primary-container hover:underline whitespace-nowrap cursor-pointer"
          >
            {t('citizenLogin')} →
          </button>
        </div>
      </div>

      <ForgotPasswordDialog
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        defaultEmail={email}
      />
    </AuthLayout>
  );
};
