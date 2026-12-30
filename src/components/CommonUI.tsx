import React, { useState } from 'react';
import { ComplaintStatus, PriorityLevel } from '../types/civic';
import { useCivic } from '../context/CivicContext';
import { useLanguage } from '../context/LanguageContext';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  fallbackIcon?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
  fallbackIcon = 'image',
}) => {
  const [errored, setErrored] = useState(false);

  if (!src || errored) {
    return (
      <div
        className={`flex items-center justify-center bg-secondary-container text-on-secondary-container font-semibold select-none ${className}`}
        aria-label={alt}
      >
        {fallbackLabel ? (
          <span className="text-xs tracking-tight">{fallbackLabel}</span>
        ) : (
          <span className="material-symbols-outlined text-lg">{fallbackIcon}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={className}
    />
  );
};

export const StatusLabel: React.FC<{ status: ComplaintStatus; compact?: boolean }> = ({
  status,
  compact = false,
}) => {
  const { tStatus } = useLanguage();
  const config: Record<
    ComplaintStatus,
    { icon: string; bg: string; text: string }
  > = {
    'In Progress': {
      icon: 'sync',
      bg: 'bg-amber-100',
      text: 'text-amber-800',
    },
    Assigned: {
      icon: 'assignment_ind',
      bg: 'bg-blue-100',
      text: 'text-blue-800',
    },
    Submitted: {
      icon: 'schedule',
      bg: 'bg-surface-container',
      text: 'text-on-surface-variant',
    },
    Resolved: {
      icon: 'check_circle',
      bg: 'bg-emerald-100',
      text: 'text-emerald-800',
    },
  };

  const c = config[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md font-medium whitespace-nowrap shrink-0 ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${c.bg} ${c.text}`}
    >
      <span className="material-symbols-outlined text-[13px]">{c.icon}</span>
      <span>{tStatus(status)}</span>
    </span>
  );
};

export const PriorityLabel: React.FC<{ priority: PriorityLevel }> = ({ priority }) => {
  const { tPriority } = useLanguage();
  const styles: Record<PriorityLevel, string> = {
    High: 'bg-error-container text-on-error-container font-bold',
    Medium: 'bg-surface-container text-on-surface font-medium',
    Low: 'bg-surface-container-low text-on-surface-variant font-medium',
  };
  return (
    <span
      className={`inline-block px-2 py-0.5 rounded text-[11px] whitespace-nowrap shrink-0 ${styles[priority]}`}
    >
      {tPriority(priority)}
    </span>
  );
};

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useCivic();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto bg-primary-container text-on-primary rounded-xl px-4 py-3 shadow-lg border border-outline-variant/20 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-lg mt-0.5 text-tertiary-fixed">
              {toast.tone === 'warning'
                ? 'campaign'
                : toast.tone === 'info'
                ? 'info'
                : 'check_circle'}
            </span>
            <div>
              <p className="text-xs font-semibold text-white">{toast.title}</p>
              <p className="text-xs text-inverse-primary mt-0.5">{toast.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
            className="text-inverse-primary hover:text-white p-1"
          >
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      ))}
    </div>
  );
};

export const PortalSwitcherBar: React.FC = () => {
  const { portal, setPortal, setResidentTab } = useCivic();

  const items: Array<{ id: 'resident' | 'operator' | 'admin'; label: string; icon: string }> = [
    { id: 'resident', label: 'Resident Portal', icon: 'home' },
    { id: 'operator', label: 'Operator Queue', icon: 'list_alt' },
    { id: 'admin', label: 'Admin Console', icon: 'admin_panel_settings' },
  ];

  return (
    <div className="bg-primary-container text-on-primary border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 h-11 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-inverse-primary whitespace-nowrap shrink-0">
          <span className="material-symbols-outlined text-base text-tertiary-fixed">account_balance</span>
          <span className="font-display font-semibold text-white">CivicMitra</span>
          <span className="hidden sm:inline text-inverse-primary/70">· Municipal Workspace</span>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Role Portal Switcher">
          {items.map((item) => {
            const active = portal === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setPortal(item.id);
                  if (item.id === 'resident') {
                    setResidentTab('home');
                  }
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-primary-container shadow-sm'
                    : 'text-inverse-primary hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
