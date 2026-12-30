import React, { useCallback, useEffect, useState } from 'react';
import { useCivic } from '../../context/CivicContext';
import { useTenant } from '../../context/TenantContext';
import { ApiClientError } from '../../services/authApi';
import { tenantApi, type TenantWithConfig } from '../../services/tenantApi';

export const TenantSettingsPanel: React.FC = () => {
  const { activeTenantId, refreshTenants } = useTenant();
  const { pushToast } = useCivic();

  const [details, setDetails] = useState<TenantWithConfig | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const [profile, setProfile] = useState({
    name: '',
    contactEmail: '',
    contactPhone: '',
    address: '',
    city: '',
    state: '',
  });
  const [config, setConfig] = useState({
    timezone: 'Asia/Kolkata',
    defaultLocale: 'en-IN',
    complaintRefPrefix: 'CM',
    allowPublicRegistration: true,
    configVersion: 1,
  });

  const loadDetails = useCallback(async () => {
    if (!activeTenantId) {
      setDetails(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await tenantApi.getCurrentTenant(activeTenantId);
      setDetails(res);
      setProfile({
        name: res.tenant.name,
        contactEmail: res.tenant.contactEmail,
        contactPhone: res.tenant.contactPhone ?? '',
        address: res.tenant.address ?? '',
        city: res.tenant.city ?? '',
        state: res.tenant.state ?? '',
      });
      setConfig({
        timezone: res.config.timezone,
        defaultLocale: res.config.defaultLocale,
        complaintRefPrefix: res.config.complaintRefPrefix,
        allowPublicRegistration: res.config.allowPublicRegistration,
        configVersion: res.config.configVersion,
      });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load organization settings.'
      );
      setDetails(null);
    } finally {
      setLoading(false);
    }
  }, [activeTenantId]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  if (!activeTenantId) {
    return (
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-8 text-center text-xs text-on-surface-variant">
        Select an active organization first (or provision one under <strong>Organizations</strong>) to
        configure profile and operational settings.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-8 text-center text-xs text-on-surface-variant">
        Loading organization settings…
      </div>
    );
  }

  if (error || !details) {
    return (
      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-6 text-center space-y-2">
        <p className="text-xs text-error font-medium">{error ?? 'Organization unavailable.'}</p>
        <button
          type="button"
          onClick={() => void loadDetails()}
          className="px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-medium cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await tenantApi.updateTenantProfile(activeTenantId, {
        name: profile.name.trim(),
        contactEmail: profile.contactEmail.trim(),
        contactPhone: profile.contactPhone.trim() || null,
        address: profile.address.trim() || null,
        city: profile.city.trim() || null,
        state: profile.state.trim() || null,
      });
      setDetails((prev) => (prev ? { ...prev, tenant: res.tenant } : prev));
      pushToast('Profile Saved', `Updated ${res.tenant.name}.`, 'success');
      await refreshTenants();
    } catch (err) {
      pushToast(
        'Update Failed',
        err instanceof ApiClientError ? err.message : 'Unable to save organization profile.',
        'warning'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await tenantApi.updateTenantConfig(activeTenantId, {
        configVersion: config.configVersion,
        timezone: config.timezone.trim(),
        defaultLocale: config.defaultLocale.trim(),
        complaintRefPrefix: config.complaintRefPrefix.trim().toUpperCase(),
        allowPublicRegistration: config.allowPublicRegistration,
      });
      setConfig((prev) => ({
        ...prev,
        timezone: res.config.timezone,
        defaultLocale: res.config.defaultLocale,
        complaintRefPrefix: res.config.complaintRefPrefix,
        allowPublicRegistration: res.config.allowPublicRegistration,
        configVersion: res.config.configVersion,
      }));
      pushToast(
        'Configuration Saved',
        `Settings updated to version ${res.config.configVersion}.`,
        'success'
      );
    } catch (err) {
      pushToast(
        'Configuration Conflict',
        err instanceof ApiClientError ? err.message : 'Unable to save configuration.',
        'warning'
      );
      if (err instanceof ApiClientError && err.code === 'CONFIG_VERSION_CONFLICT') {
        void loadDetails();
      }
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <form
        onSubmit={handleSaveProfile}
        className="bg-surface-container-lowest rounded-xl border border-outline-variant p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-outline-variant pb-3">
          <div>
            <h3 className="font-display font-semibold text-base">Organization Profile</h3>
            <p className="text-[11px] font-mono text-on-surface-variant">
              Slug: {details.tenant.slug} · Code: {details.tenant.code} (immutable)
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
            {details.tenant.status}
          </span>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Display Name</label>
            <input
              required
              value={profile.name}
              onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Contact Email</label>
              <input
                type="email"
                required
                value={profile.contactEmail}
                onChange={(e) => setProfile((p) => ({ ...p, contactEmail: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Contact Phone</label>
              <input
                value={profile.contactPhone}
                onChange={(e) => setProfile((p) => ({ ...p, contactPhone: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">City</label>
              <input
                value={profile.city}
                onChange={(e) => setProfile((p) => ({ ...p, city: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">State</label>
              <input
                value={profile.state}
                onChange={(e) => setProfile((p) => ({ ...p, state: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Address</label>
            <textarea
              rows={2}
              value={profile.address}
              onChange={(e) => setProfile((p) => ({ ...p, address: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            {savingProfile ? 'Saving…' : 'Save Profile'}
          </button>
        </div>
      </form>

      <form
        onSubmit={handleSaveConfig}
        className="bg-surface-container-lowest rounded-xl border border-outline-variant p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-outline-variant pb-3">
          <div>
            <h3 className="font-display font-semibold text-base">Tenant Configuration</h3>
            <p className="text-[11px] font-mono text-on-surface-variant">
              Optimistic lock version: v{config.configVersion}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">IANA Timezone</label>
              <input
                required
                value={config.timezone}
                onChange={(e) => setConfig((c) => ({ ...c, timezone: e.target.value }))}
                placeholder="Asia/Kolkata"
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Locale</label>
              <input
                required
                value={config.defaultLocale}
                onChange={(e) => setConfig((c) => ({ ...c, defaultLocale: e.target.value }))}
                placeholder="en-IN"
                className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Complaint Reference Prefix</label>
            <input
              required
              value={config.complaintRefPrefix}
              onChange={(e) =>
                setConfig((c) => ({ ...c, complaintRefPrefix: e.target.value.toUpperCase() }))
              }
              placeholder="PMC"
              className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono uppercase"
            />
          </div>
          <label className="flex items-start gap-2.5 text-xs text-on-surface-variant cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={config.allowPublicRegistration}
              onChange={(e) =>
                setConfig((c) => ({ ...c, allowPublicRegistration: e.target.checked }))
              }
              className="mt-0.5 accent-primary-container"
            />
            <span>
              Allow citizens to discover this organization in the public directory and
              self-register.
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingConfig}
            className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
          >
            {savingConfig ? 'Saving…' : 'Save Configuration'}
          </button>
        </div>
      </form>
    </div>
  );
};
