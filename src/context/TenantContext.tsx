import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { tenantApi, type UserTenantMembershipSummary } from '../services/tenantApi';
import { useAuth } from './AuthContext';

interface TenantContextValue {
  memberships: UserTenantMembershipSummary[];
  activeTenantId: string | null;
  activeMembership: UserTenantMembershipSummary | null;
  loading: boolean;
  error: string | null;
  selectTenant: (tenantId: string) => void;
  refreshTenants: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | null>(null);

const STORAGE_KEY = 'civicmitra_selected_tenant_id';

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [memberships, setMemberships] = useState<UserTenantMembershipSummary[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(() => {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage.getItem(STORAGE_KEY) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshTenants = useCallback(async () => {
    if (!user) {
      setMemberships([]);
      setActiveTenantId(null);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await tenantApi.listMyTenants();
      setMemberships(res.items);

      setActiveTenantId((prev) => {
        if (prev && res.items.some((m) => m.tenant.id === prev)) {
          return prev;
        }
        const firstActive = res.items.find(
          (m) => m.membershipStatus === 'ACTIVE' && m.tenant.status === 'ACTIVE'
        );
        const fallback = firstActive?.tenant.id ?? res.items[0]?.tenant.id ?? null;
        try {
          if (fallback) window.sessionStorage.setItem(STORAGE_KEY, fallback);
          else window.sessionStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        return fallback;
      });
    } catch (err) {
      setMemberships([]);
      setError(err instanceof Error ? err.message : 'Unable to load organization memberships.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshTenants();
  }, [refreshTenants]);

  const selectTenant = useCallback((tenantId: string) => {
    setActiveTenantId(tenantId);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, tenantId);
    } catch {
      // ignore storage errors
    }
  }, []);

  const activeMembership =
    memberships.find((m) => m.tenant.id === activeTenantId) ?? null;

  return (
    <TenantContext.Provider
      value={{
        memberships,
        activeTenantId,
        activeMembership,
        loading,
        error,
        selectTenant,
        refreshTenants,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant must be used inside TenantProvider');
  }
  return ctx;
}
