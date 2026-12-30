import React, { useState } from 'react';
import { ApiClientError } from '../../services/authApi';
import { rbacApi } from '../../services/rbacApi';
import { AuthLayout } from '../auth/AuthLayout';

interface AcceptInvitePageProps {
  onNavigate: (path: string, replace?: boolean) => void;
}

export const AcceptInvitePage: React.FC<AcceptInvitePageProps> = ({ onNavigate }) => {
  const initialToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('token') ?? ''
      : '';

  const [token, setToken] = useState(initialToken);
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await rbacApi.acceptInvitation({
        token: token.trim(),
        ...(fullName.trim() ? { fullName: fullName.trim() } : {}),
        ...(mobileNumber.trim() ? { mobileNumber: mobileNumber.trim() } : {}),
        ...(password ? { password, confirmPassword } : {}),
      });
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to accept invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      badgeIcon="mail_lock"
      badgeLabel="Secure Organization Invitation"
      sideHeading="Activate your municipal workspace access."
      sideDescription="Enter your single-use invitation token to join your assigned organization and role."
      securityNote="Invitation tokens are SHA-256 hashed, single-use, and expire automatically."
      highlights={[
        {
          icon: 'verified_user',
          title: 'Pre-Assigned Roles',
          description: 'Your permissions are bound strictly by your organization administrator.',
        },
      ]}
    >
      <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 space-y-4 shadow-sm">
        <h2 className="font-display font-bold text-2xl text-on-surface">Accept Invitation</h2>
        {success ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
              {success}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/citizen/login', true)}
              className="w-full py-2.5 rounded-xl bg-primary-container text-white text-sm font-semibold cursor-pointer"
            >
              Proceed to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Invitation Token</label>
              <input
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your invitation token"
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono"
              />
            </div>
            <p className="text-[11px] text-on-surface-variant">
              If you are new to CivicMitra, complete the details below to set up your credentials.
            </p>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full Name (new users)"
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
            />
            <input
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="10-digit Mobile (new users)"
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (new users)"
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm Password"
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
            />
            {error && <p className="text-xs text-error">{error}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-primary-container text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Activating…' : 'Accept & Activate'}
            </button>
          </form>
        )}
      </div>
    </AuthLayout>
  );
};
