import React, { useCallback, useEffect, useState } from 'react';
import { useCivic } from '../../context/CivicContext';
import { useTenant } from '../../context/TenantContext';
import { ApiClientError } from '../../services/authApi';
import {
  rbacApi,
  type InvitationRecord,
  type RoleWithPermissions,
} from '../../services/rbacApi';

const TENANT_PERMISSION_OPTIONS = [
  'tenant:settings:manage',
  'users:invite',
  'users:read',
  'users:status:manage',
  'roles:read',
  'roles:manage',
  'roles:assign',
  'departments:manage',
  'complaints:create',
  'complaints:read',
  'complaints:assign',
  'complaints:update_status',
  'reports:read',
  'audit:read',
] as const;

export const RbacAccessPanel: React.FC = () => {
  const { activeTenantId } = useTenant();
  const { pushToast } = useCivic();

  const [roles, setRoles] = useState<RoleWithPermissions[]>([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create Role Modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleKey, setRoleKey] = useState('');
  const [roleName, setRoleName] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>(['complaints:read', 'reports:read']);
  const [savingRole, setSavingRole] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  // Invite Modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [invitePreviewToken, setInvitePreviewToken] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!activeTenantId) {
      setRoles([]);
      setInvitations([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [rolesRes, invitesRes] = await Promise.all([
        rbacApi.listRoles(activeTenantId),
        rbacApi.listInvitations(activeTenantId),
      ]);
      setRoles(rolesRes.items);
      setInvitations(invitesRes.items);
      if (!inviteRoleId && rolesRes.items.length > 0) {
        const staff = rolesRes.items.find((r) => r.key === 'STAFF');
        setInviteRoleId(staff?.id ?? rolesRes.items[0].id);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load roles and invitations.'
      );
    } finally {
      setLoading(false);
    }
  }, [activeTenantId, inviteRoleId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const togglePerm = (perm: string) => {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenantId) return;
    setSavingRole(true);
    setRoleError(null);
    try {
      const res = await rbacApi.createRole(activeTenantId, {
        key: roleKey.trim().toUpperCase(),
        name: roleName.trim(),
        permissions: selectedPerms,
      });
      pushToast('Custom Role Created', `${res.role.name} (${res.role.key}) is now active.`, 'success');
      setRoleModalOpen(false);
      setRoleKey('');
      setRoleName('');
      await loadData();
    } catch (err) {
      setRoleError(err instanceof ApiClientError ? err.message : 'Unable to create role.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenantId || !inviteRoleId) return;
    setInviting(true);
    setInviteError(null);
    setInvitePreviewToken(null);
    try {
      const res = await rbacApi.createInvitation(activeTenantId, {
        email: inviteEmail.trim().toLowerCase(),
        roleIds: [inviteRoleId],
      });
      pushToast('Invitation Created', `Invite issued to ${res.invitation.email}.`, 'success');
      if (res.inviteTokenPreview) {
        setInvitePreviewToken(res.inviteTokenPreview);
      } else {
        setInviteModalOpen(false);
      }
      setInviteEmail('');
      await loadData();
    } catch (err) {
      setInviteError(err instanceof ApiClientError ? err.message : 'Unable to send invitation.');
    } finally {
      setInviting(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!activeTenantId) return;
    try {
      await rbacApi.revokeInvitation(activeTenantId, id);
      pushToast('Invitation Revoked', 'The pending invitation token is no longer valid.', 'info');
      await loadData();
    } catch (err) {
      pushToast(
        'Revoke Failed',
        err instanceof ApiClientError ? err.message : 'Unable to revoke invitation.',
        'warning'
      );
    }
  };

  if (!activeTenantId) {
    return (
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-8 text-center text-xs text-on-surface-variant">
        Select an active organization to manage roles, permissions, and staff invitations.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Roles Matrix */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
        <div className="p-5 border-b border-outline-variant flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-on-surface">
              Roles &amp; Permissions (M03)
            </h2>
            <p className="text-xs text-on-surface-variant">
              Seeded system roles are immutable; custom tenant roles follow anti-escalation rules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRoleError(null);
                setRoleModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-primary-container text-white text-xs font-semibold hover:bg-primary cursor-pointer"
            >
              + Custom Role
            </button>
            <button
              type="button"
              onClick={() => {
                setInviteError(null);
                setInvitePreviewToken(null);
                setInviteModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-xl border border-outline-variant text-xs font-semibold hover:bg-surface-container-low cursor-pointer"
            >
              Invite User
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">Loading RBAC data…</div>
        ) : error ? (
          <div className="p-6 text-center text-xs text-error">{error}</div>
        ) : (
          <div className="divide-y divide-outline-variant">
            {roles.map((role) => (
              <div key={role.id} className="p-4 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-on-surface">{role.name}</span>
                    <span className="font-mono text-[11px] text-on-surface-variant">
                      {role.key}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        role.isSystem
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {role.isSystem ? 'SYSTEM' : 'CUSTOM'}
                    </span>
                  </div>
                  <span className="text-[11px] text-on-surface-variant tabular-nums">
                    {role.permissions.length} permissions
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {role.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="px-2 py-0.5 rounded-md bg-surface-container text-[10px] font-mono text-on-surface"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pending & Historical Invitations */}
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
        <div className="p-5 border-b border-outline-variant">
          <h3 className="font-display text-base font-semibold text-on-surface">
            Staff &amp; Operator Invitations ({invitations.length})
          </h3>
        </div>
        {invitations.length === 0 ? (
          <div className="p-6 text-center text-xs text-on-surface-variant">
            No invitations issued for this organization yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant">
                  <th className="py-2.5 px-4 font-semibold">Email</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold">Expires</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {invitations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5 px-4 font-medium">{inv.email}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          inv.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-800'
                            : inv.status === 'ACCEPTED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-on-surface-variant">
                      {new Date(inv.expiresAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {inv.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(inv.id)}
                          className="px-2.5 py-1 rounded-lg bg-error-container/60 text-on-error-container text-[11px] font-medium cursor-pointer"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Custom Role Modal */}
      {roleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">Create Custom Role</h3>
            <form onSubmit={handleCreateRole} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Role Key</label>
                  <input
                    required
                    value={roleKey}
                    onChange={(e) => setRoleKey(e.target.value.toUpperCase())}
                    placeholder="WARD_AUDITOR"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Display Name</label>
                  <input
                    required
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="Ward Auditor"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold mb-2">Tenant Permissions</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-2 rounded-xl bg-surface-container-low border border-outline-variant">
                  {TENANT_PERMISSION_OPTIONS.map((perm) => (
                    <label key={perm} className="flex items-center gap-2 text-[11px] font-mono cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedPerms.includes(perm)}
                        onChange={() => togglePerm(perm)}
                        className="accent-primary-container"
                      />
                      <span>{perm}</span>
                    </label>
                  ))}
                </div>
              </div>
              {roleError && <p className="text-xs text-error">{roleError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRoleModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRole}
                  className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {savingRole ? 'Saving…' : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invite User Modal */}
      {inviteModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">Invite Organization User</h3>
            <form onSubmit={handleInvite} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="inspector@municipality.gov.in"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Assign Role</label>
                <select
                  value={inviteRoleId}
                  onChange={(e) => setInviteRoleId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.key})
                    </option>
                  ))}
                </select>
              </div>
              {invitePreviewToken && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-[11px] text-emerald-900 break-all">
                  <strong>Dev Invite Token:</strong> {invitePreviewToken}
                </div>
              )}
              {inviteError && <p className="text-xs text-error">{inviteError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {inviting ? 'Issuing…' : 'Send Invitation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
