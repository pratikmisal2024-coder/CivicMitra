import React, { useCallback, useEffect, useState } from 'react';
import { useCivic } from '../../context/CivicContext';
import { useTenant } from '../../context/TenantContext';
import { ApiClientError } from '../../services/authApi';
import {
  tenantApi,
  type OrganizationType,
  type TenantRecord,
  type TenantStatus,
} from '../../services/tenantApi';

const STATUS_BADGE: Record<TenantStatus, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  PENDING: 'bg-amber-100 text-amber-800',
  SUSPENDED: 'bg-error-container text-on-error-container',
  INACTIVE: 'bg-surface-container text-on-surface-variant',
};

const ORG_TYPE_LABELS: Record<OrganizationType, string> = {
  MUNICIPAL_CORP: 'Municipal Corporation',
  MUNICIPALITY: 'Municipality',
  GRAM_PANCHAYAT: 'Gram Panchayat',
  CIVIC_BODY: 'Civic Body',
  OTHER: 'Other',
};

interface PlatformTenantsPanelProps {
  onManageTenant?: (tenantId: string) => void;
}

export const PlatformTenantsPanel: React.FC<PlatformTenantsPanelProps> = ({ onManageTenant }) => {
  const { pushToast } = useCivic();
  const { selectTenant, refreshTenants } = useTenant();

  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TenantStatus>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    slug: '',
    code: '',
    organizationType: 'MUNICIPAL_CORP' as OrganizationType,
    contactEmail: '',
    contactPhone: '',
    city: '',
    state: '',
    initialStatus: 'PENDING' as 'PENDING' | 'ACTIVE',
  });

  // Status transition modal
  const [transitionTarget, setTransitionTarget] = useState<{
    tenant: TenantRecord;
    nextStatus: TenantStatus;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [transitioning, setTransitioning] = useState(false);
  const [transitionError, setTransitionError] = useState<string | null>(null);

  const loadTenants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await tenantApi.listPlatformTenants({
        search: search.trim() || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        page: 1,
        pageSize: 50,
      });
      setTenants(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load organizations from server.'
      );
      setTenants([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const created = await tenantApi.createTenant({
        name: form.name.trim(),
        slug: form.slug.trim().toLowerCase(),
        code: form.code.trim().toUpperCase(),
        organizationType: form.organizationType,
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim() || undefined,
        city: form.city.trim() || undefined,
        state: form.state.trim() || undefined,
        initialStatus: form.initialStatus,
      });
      pushToast(
        'Organization Provisioned',
        `${created.tenant.name} (${created.tenant.code}) created as ${created.tenant.status}.`,
        'success'
      );
      setCreateOpen(false);
      setForm({
        name: '',
        slug: '',
        code: '',
        organizationType: 'MUNICIPAL_CORP',
        contactEmail: '',
        contactPhone: '',
        city: '',
        state: '',
        initialStatus: 'PENDING',
      });
      await loadTenants();
      await refreshTenants();
    } catch (err) {
      setCreateError(
        err instanceof ApiClientError ? err.message : 'Unable to provision organization.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmTransition = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!transitionTarget) return;
    setTransitioning(true);
    setTransitionError(null);
    try {
      const res = await tenantApi.updateTenantStatus(
        transitionTarget.tenant.id,
        transitionTarget.nextStatus,
        reason.trim() || undefined
      );
      setTenants((prev) => prev.map((t) => (t.id === res.tenant.id ? res.tenant : t)));
      pushToast(
        'Organization Status Updated',
        `${res.tenant.name} is now ${res.tenant.status}.`,
        res.tenant.status === 'ACTIVE' ? 'success' : 'warning'
      );
      setTransitionTarget(null);
      setReason('');
      await refreshTenants();
    } catch (err) {
      setTransitionError(
        err instanceof ApiClientError ? err.message : 'Unable to update organization status.'
      );
    } finally {
      setTransitioning(false);
    }
  };

  return (
    <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
      <div className="p-5 border-b border-outline-variant flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-primary-container text-tertiary-fixed material-symbols-outlined">
            location_city
          </span>
          <div>
            <h2 className="font-display text-lg font-semibold text-on-surface">
              Organizations &amp; Tenants
            </h2>
            <p className="text-xs text-on-surface-variant">
              Platform-level provisioning, lifecycle control, and multi-tenant isolation ({total}{' '}
              total).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, slug, code..."
            className="px-3 py-1.5 bg-surface-container rounded-xl text-xs border border-outline-variant focus:outline-none focus:border-primary-container w-52"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TenantStatus)}
            className="px-3 py-1.5 bg-surface-container rounded-xl text-xs border border-outline-variant"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING">Pending</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary-container text-white text-xs font-semibold hover:bg-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">add_business</span>
            <span>New Organization</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-on-surface-variant">
          Loading civic organizations…
        </div>
      ) : error ? (
        <div className="p-6 text-center space-y-2">
          <p className="text-xs font-medium text-error">{error}</p>
          <button
            type="button"
            onClick={() => void loadTenants()}
            className="px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : tenants.length === 0 ? (
        <div className="p-8 text-center text-xs text-on-surface-variant space-y-2">
          <p>No civic organizations found yet.</p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="px-3.5 py-1.5 rounded-xl bg-primary-container text-white text-xs font-semibold cursor-pointer"
          >
            Provision First Organization
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant">
                <th className="py-3 px-4 font-semibold">Organization</th>
                <th className="py-3 px-4 font-semibold">Slug / Code</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {tenants.map((t) => (
                <tr key={t.id} className="hover:bg-surface-container-low/60">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-on-surface">{t.name}</div>
                    <div className="text-[11px] text-on-surface-variant">
                      {t.contactEmail}
                      {t.city ? ` · ${t.city}` : ''}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px]">
                    <div className="text-on-surface font-semibold">{t.code}</div>
                    <div className="text-on-surface-variant">{t.slug}</div>
                  </td>
                  <td className="py-3 px-4 text-on-surface-variant">
                    {ORG_TYPE_LABELS[t.organizationType]}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${STATUS_BADGE[t.status]}`}
                    >
                      {t.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                    {t.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => {
                          selectTenant(t.id);
                          onManageTenant?.(t.id);
                        }}
                        className="px-2.5 py-1 rounded-lg border border-outline-variant text-on-surface hover:bg-surface-container cursor-pointer font-medium"
                      >
                        Manage
                      </button>
                    )}
                    {(t.status === 'PENDING' || t.status === 'SUSPENDED') && (
                      <button
                        type="button"
                        onClick={() => {
                          setReason('');
                          setTransitionError(null);
                          setTransitionTarget({ tenant: t, nextStatus: 'ACTIVE' });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer font-medium"
                      >
                        Activate
                      </button>
                    )}
                    {t.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReason('');
                          setTransitionError(null);
                          setTransitionTarget({ tenant: t, nextStatus: 'SUSPENDED' });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-error-container/60 text-on-error-container border border-error/20 hover:bg-error-container cursor-pointer font-medium"
                      >
                        Suspend
                      </button>
                    )}
                    {t.status !== 'INACTIVE' && (
                      <button
                        type="button"
                        onClick={() => {
                          setReason('');
                          setTransitionError(null);
                          setTransitionTarget({ tenant: t, nextStatus: 'INACTIVE' });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface-variant hover:bg-surface-container-high cursor-pointer font-medium"
                      >
                        Archive
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Organization Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-semibold">Provision Civic Organization</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Organization Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((prev) => ({ ...prev, name }));
                  }}
                  placeholder="Pune Municipal Corporation"
                  className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">URL Slug (immutable)</label>
                  <input
                    required
                    value={form.slug}
                    onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                    placeholder="pune-municipal"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Short Code (immutable)</label>
                  <input
                    required
                    value={form.code}
                    onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
                    placeholder="PMC"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono uppercase"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Organization Type</label>
                  <select
                    value={form.organizationType}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        organizationType: e.target.value as OrganizationType,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                  >
                    {Object.entries(ORG_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Initial Status</label>
                  <select
                    value={form.initialStatus}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        initialStatus: e.target.value as 'PENDING' | 'ACTIVE',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                  >
                    <option value="PENDING">PENDING (awaiting approval)</option>
                    <option value="ACTIVE">ACTIVE (live immediately)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Official Contact Email</label>
                  <input
                    type="email"
                    required
                    value={form.contactEmail}
                    onChange={(e) => setForm((prev) => ({ ...prev, contactEmail: e.target.value }))}
                    placeholder="admin@pmc.gov.in"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Contact Phone</label>
                  <input
                    value={form.contactPhone}
                    onChange={(e) => setForm((prev) => ({ ...prev, contactPhone: e.target.value }))}
                    placeholder="02025501000"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">City</label>
                  <input
                    value={form.city}
                    onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                    placeholder="Pune"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">State</label>
                  <input
                    value={form.state}
                    onChange={(e) => setForm((prev) => ({ ...prev, state: e.target.value }))}
                    placeholder="Maharashtra"
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                </div>
              </div>
              {createError && <p className="text-xs text-error">{createError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {creating ? 'Creating…' : 'Create Organization'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Status Transition Modal */}
      {transitionTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">
              Change status to {transitionTarget.nextStatus}
            </h3>
            <p className="text-xs text-on-surface-variant">
              Organization: <strong>{transitionTarget.tenant.name}</strong> (
              {transitionTarget.tenant.status} → {transitionTarget.nextStatus})
            </p>
            <form onSubmit={handleConfirmTransition} className="space-y-3">
              {(transitionTarget.nextStatus === 'SUSPENDED' ||
                transitionTarget.nextStatus === 'INACTIVE') && (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Reason (required, min 10 characters)
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={10}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explain why this organization is being suspended or archived..."
                    className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
                  />
                </div>
              )}
              {transitionError && <p className="text-xs text-error">{transitionError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTransitionTarget(null)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transitioning}
                  className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {transitioning ? 'Updating…' : `Confirm ${transitionTarget.nextStatus}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
