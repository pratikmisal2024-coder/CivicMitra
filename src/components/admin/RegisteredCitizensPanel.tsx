import React, { useCallback, useEffect, useState } from 'react';
import { useCivic } from '../../context/CivicContext';
import {
  ApiClientError,
  authApi,
  type AccountStatus,
  type AuthUser,
} from '../../services/authApi';

export const RegisteredCitizensPanel: React.FC = () => {
  const { pushToast } = useCivic();

  const [citizens, setCitizens] = useState<AuthUser[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadCitizens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authApi.listCitizens({
        search: search.trim() || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        page: 1,
        pageSize: 25,
      });
      setCitizens(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load registered citizens from the server.'
      );
      setCitizens([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    void loadCitizens();
  }, [loadCitizens]);

  const handleStatusChange = async (citizen: AuthUser, nextStatus: AccountStatus) => {
    setUpdatingId(citizen.id);
    try {
      const res = await authApi.updateCitizenStatus(citizen.id, nextStatus);
      setCitizens((prev) => prev.map((row) => (row.id === citizen.id ? res.user : row)));
      pushToast(
        'Account Status Updated',
        `${citizen.fullName} is now ${nextStatus}.`,
        nextStatus === 'ACTIVE' ? 'success' : 'warning'
      );
    } catch (err) {
      pushToast(
        'Status Update Failed',
        err instanceof ApiClientError ? err.message : 'Unable to update citizen status.',
        'warning'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
      <div className="p-5 border-b border-outline-variant flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="p-2.5 rounded-xl bg-secondary-container text-on-secondary-container material-symbols-outlined">
            groups
          </span>
          <div>
            <h2 className="font-display text-lg font-semibold text-on-surface">
              Registered Citizens
            </h2>
            <p className="text-xs text-on-surface-variant">
              Live database directory managed under server-enforced ADMIN authorization ({total}{' '}
              total).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, mobile..."
            className="px-3 py-1.5 bg-surface-container rounded-xl text-xs border border-outline-variant focus:outline-none focus:border-primary-container w-52"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AccountStatus)}
            className="px-3 py-1.5 bg-surface-container rounded-xl text-xs border border-outline-variant focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <button
            type="button"
            onClick={() => void loadCitizens()}
            className="px-3 py-1.5 rounded-xl border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
          >
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-on-surface-variant">
          Loading citizen directory…
        </div>
      ) : error ? (
        <div className="p-6 text-center space-y-2">
          <p className="text-xs font-medium text-error">{error}</p>
          <button
            type="button"
            onClick={() => void loadCitizens()}
            className="px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : citizens.length === 0 ? (
        <div className="p-8 text-center text-xs text-on-surface-variant">
          No registered citizen accounts match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant">
                <th className="py-3 px-4 font-semibold">Full Name</th>
                <th className="py-3 px-4 font-semibold">Email</th>
                <th className="py-3 px-4 font-semibold">Mobile</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {citizens.map((citizen) => (
                <tr key={citizen.id} className="hover:bg-surface-container-low/60">
                  <td className="py-3 px-4 font-semibold text-on-surface">{citizen.fullName}</td>
                  <td className="py-3 px-4 text-on-surface-variant">{citizen.email}</td>
                  <td className="py-3 px-4 font-mono text-on-surface-variant">
                    +91 {citizen.mobileNumber}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        citizen.accountStatus === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : citizen.accountStatus === 'SUSPENDED'
                          ? 'bg-error-container text-on-error-container'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {citizen.accountStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    {citizen.accountStatus !== 'ACTIVE' ? (
                      <button
                        type="button"
                        disabled={updatingId === citizen.id}
                        onClick={() => void handleStatusChange(citizen, 'ACTIVE')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer font-medium"
                      >
                        Activate
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === citizen.id}
                        onClick={() => void handleStatusChange(citizen, 'SUSPENDED')}
                        className="px-2.5 py-1 rounded-lg bg-error-container/60 text-on-error-container border border-error/20 hover:bg-error-container disabled:opacity-50 cursor-pointer font-medium"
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
    </div>
  );
};
