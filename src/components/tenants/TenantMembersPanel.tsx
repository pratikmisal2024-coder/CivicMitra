import React, { useCallback, useEffect, useState } from 'react';
import { useCivic } from '../../context/CivicContext';
import { useTenant } from '../../context/TenantContext';
import { ApiClientError } from '../../services/authApi';
import {
  tenantApi,
  type MembershipRoleCode,
  type MembershipStatus,
  type TenantMembershipWithUser,
} from '../../services/tenantApi';

export const TenantMembersPanel: React.FC = () => {
  const { activeTenantId, activeMembership } = useTenant();
  const { pushToast } = useCivic();

  const [members, setMembers] = useState<TenantMembershipWithUser[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [addRole, setAddRole] = useState<MembershipRoleCode>('STAFF');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    if (!activeTenantId) {
      setMembers([]);
      setTotal(0);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await tenantApi.listMemberships(activeTenantId, {
        search: search.trim() || undefined,
        page: 1,
        pageSize: 50,
      });
      setMembers(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load organization members.'
      );
      setMembers([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [activeTenantId, search]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenantId) return;
    setAdding(true);
    setAddError(null);
    try {
      await tenantApi.addMembership(activeTenantId, {
        email: addEmail.trim().toLowerCase(),
        roleCode: addRole,
        status: 'ACTIVE',
      });
      pushToast('Member Added', `${addEmail} assigned as ${addRole}.`, 'success');
      setAddEmail('');
      setAddOpen(false);
      await loadMembers();
    } catch (err) {
      setAddError(err instanceof ApiClientError ? err.message : 'Unable to add member.');
    } finally {
      setAdding(false);
    }
  };

  const handleUpdate = async (
    membershipId: string,
    patch: { roleCode?: MembershipRoleCode; status?: MembershipStatus }
  ) => {
    if (!activeTenantId) return;
    setUpdatingId(membershipId);
    try {
      const res = await tenantApi.updateMembership(activeTenantId, membershipId, patch);
      setMembers((prev) => prev.map((m) => (m.id === membershipId ? res.membership : m)));
      pushToast('Membership Updated', `${res.membership.user.fullName} updated.`, 'success');
    } catch (err) {
      pushToast(
        'Update Blocked',
        err instanceof ApiClientError ? err.message : 'Unable to update membership.',
        'warning'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  if (!activeTenantId) {
    return (
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-8 text-center text-xs text-on-surface-variant">
        Select an active organization to manage tenant memberships.
      </div>
    );
  }

  return (
    <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
      <div className="p-5 border-b border-outline-variant flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-on-surface">
            Organization Memberships ({total})
          </h2>
          <p className="text-xs text-on-surface-variant">
            {activeMembership
              ? `${activeMembership.tenant.name} (${activeMembership.tenant.code})`
              : 'Selected organization'}{' '}
            · Last active TENANT_ADMIN is protected against accidental lockout.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member..."
            className="px-3 py-1.5 bg-surface-container rounded-xl text-xs border border-outline-variant w-48"
          />
          <button
            type="button"
            onClick={() => {
              setAddError(null);
              setAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary-container text-white text-xs font-semibold hover:bg-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">person_add</span>
            <span>Add Member</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-on-surface-variant">Loading members…</div>
      ) : error ? (
        <div className="p-6 text-center text-xs text-error">{error}</div>
      ) : members.length === 0 ? (
        <div className="p-8 text-center text-xs text-on-surface-variant">
          No members associated with this organization yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant">
                <th className="py-3 px-4 font-semibold">User</th>
                <th className="py-3 px-4 font-semibold">Role</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-surface-container-low/60">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-on-surface">{m.user.fullName}</div>
                    <div className="text-[11px] text-on-surface-variant">{m.user.email}</div>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      disabled={updatingId === m.id}
                      value={m.roleCode}
                      onChange={(e) =>
                        void handleUpdate(m.id, { roleCode: e.target.value as MembershipRoleCode })
                      }
                      className="px-2 py-1 rounded-lg border border-outline-variant bg-surface text-xs"
                    >
                      <option value="TENANT_ADMIN">TENANT_ADMIN</option>
                      <option value="SUPERVISOR">SUPERVISOR</option>
                      <option value="STAFF">STAFF</option>
                      <option value="CITIZEN">CITIZEN</option>
                    </select>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        m.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : m.status === 'SUSPENDED'
                          ? 'bg-error-container text-on-error-container'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                    {m.status !== 'ACTIVE' ? (
                      <button
                        type="button"
                        disabled={updatingId === m.id}
                        onClick={() => void handleUpdate(m.id, { status: 'ACTIVE' })}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-pointer"
                      >
                        Activate
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === m.id}
                        onClick={() => void handleUpdate(m.id, { status: 'SUSPENDED' })}
                        className="px-2.5 py-1 rounded-lg bg-error-container/60 text-on-error-container border border-error/20 cursor-pointer"
                      >
                        Suspend
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">Add Registered User</h3>
            <form onSubmit={handleAdd} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Registered User Email</label>
                <input
                  type="email"
                  required
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="user@example.com"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Organization Role</label>
                <select
                  value={addRole}
                  onChange={(e) => setAddRole(e.target.value as MembershipRoleCode)}
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                >
                  <option value="TENANT_ADMIN">TENANT_ADMIN</option>
                  <option value="SUPERVISOR">SUPERVISOR</option>
                  <option value="STAFF">STAFF</option>
                  <option value="CITIZEN">CITIZEN</option>
                </select>
              </div>
              {addError && <p className="text-xs text-error">{addError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {adding ? 'Adding…' : 'Associate Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
