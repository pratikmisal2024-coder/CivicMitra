import React from 'react';
import { useTenant } from '../../context/TenantContext';

export const OrganizationSwitcher: React.FC = () => {
  const { memberships, activeTenantId, selectTenant } = useTenant();

  if (memberships.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center gap-1.5 bg-white/10 rounded-lg px-2 py-1 border border-white/15">
      <span className="material-symbols-outlined text-[14px] text-tertiary-fixed">
        location_city
      </span>
      <select
        aria-label="Active Organization"
        value={activeTenantId ?? ''}
        onChange={(e) => selectTenant(e.target.value)}
        className="bg-transparent text-xs font-medium text-white focus:outline-none max-w-[160px] truncate cursor-pointer"
      >
        {memberships.map((m) => (
          <option
            key={m.membershipId}
            value={m.tenant.id}
            className="text-slate-900 bg-white"
          >
            {m.tenant.name} ({m.tenant.code})
          </option>
        ))}
      </select>
    </div>
  );
};
