import React, { useState } from 'react';
import { ApiClientError, authApi } from '../../services/authApi';

interface ForgotPasswordDialogProps {
  open: boolean;
  onClose: () => void;
  defaultEmail?: string;
}

export const ForgotPasswordDialog: React.FC<ForgotPasswordDialogProps> = ({
  open,
  onClose,
  defaultEmail = '',
}) => {
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState(defaultEmail);
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const handleClose = () => {
    setError(null);
    setNotice(null);
    setStep('request');
    setToken('');
    setNewPassword('');
    setConfirmPassword('');
    onClose();
  };

  const handleRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email.trim()) {
      setError('Enter your registered email address.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authApi.forgotPassword(email.trim());
      setNotice(
        res.resetTokenPreview
          ? `${res.message} Dev preview token: ${res.resetTokenPreview}`
          : res.message
      );
      if (res.resetTokenPreview) {
        setToken(res.resetTokenPreview);
      }
      setStep('reset');
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to process password reset request.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token.trim()) {
      setError('Enter the password reset token.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await authApi.resetPassword({
        token: token.trim(),
        newPassword,
        confirmPassword,
      });
      setNotice(res.message);
      setToken('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forgot-password-title"
    >
      <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              id="forgot-password-title"
              className="font-display font-bold text-lg text-on-surface"
            >
              {step === 'request' ? 'Reset your password' : 'Set a new password'}
            </h3>
            <p className="text-xs text-on-surface-variant mt-1">
              {step === 'request'
                ? 'Enter your account email to generate a time-limited reset token.'
                : 'Enter the reset token and choose a strong new password.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close password reset dialog"
            className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 break-words">
            {notice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-error-container/70 border border-error/20 p-3 text-xs text-on-error-container"
          >
            {error}
          </div>
        )}

        {step === 'request' ? (
          <form onSubmit={handleRequest} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="reset-email"
                className="block text-xs font-semibold text-on-surface mb-1.5"
              >
                Registered Email Address
              </label>
              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary-container"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep('reset');
                }}
                className="text-xs font-medium text-secondary hover:text-primary cursor-pointer"
              >
                Already have a token?
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-3.5 py-2 rounded-xl border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold hover:bg-primary disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Request Reset'}
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form onSubmit={handleReset} className="space-y-3.5" noValidate>
            <div>
              <label
                htmlFor="reset-token"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your reset token"
                className="w-full px-3.5 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono focus:outline-none focus:border-primary-container"
              />
            </div>
            <div>
              <label
                htmlFor="reset-new-password"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                New Password
              </label>
              <input
                id="reset-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 chars, mixed case, number, symbol"
                className="w-full px-3.5 py-2 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary-container"
              />
            </div>
            <div>
              <label
                htmlFor="reset-confirm-password"
                className="block text-xs font-semibold text-on-surface mb-1"
              >
                Confirm New Password
              </label>
              <input
                id="reset-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                className="w-full px-3.5 py-2 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary-container"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-2 rounded-xl border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold hover:bg-primary disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
