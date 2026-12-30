/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AdminConsole } from './components/admin/AdminConsole';
import { AdminLoginPage } from './components/auth/AdminLoginPage';
import { CitizenLoginPage } from './components/auth/CitizenLoginPage';
import { CitizenRegisterPage } from './components/auth/CitizenRegisterPage';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { ToastStack } from './components/CommonUI';
import { OperatorConsole } from './components/operator/OperatorConsole';
import { AcceptInvitePage } from './components/rbac/AcceptInvitePage';
import { ResidentShell } from './components/resident/ResidentShell';
import { OrganizationSwitcher } from './components/tenants/OrganizationSwitcher';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CivicProvider, useCivic } from './context/CivicContext';
import { LanguageCode, LanguageProvider, useLanguage } from './context/LanguageContext';
import { TenantProvider } from './context/TenantContext';
import { usePathname } from './lib/router';

const ADMIN_ROUTES = new Set([
  '/admin/dashboard',
  '/platform/tenants',
  '/admin/organization',
  '/admin/members',
  '/admin/roles',
]);

const KNOWN_ROUTES = new Set([
  '/admin/login',
  '/citizen/register',
  '/citizen/login',
  '/citizen/dashboard',
  '/invite/accept',
  ...ADMIN_ROUTES,
]);

const SessionTopBar: React.FC<{
  onLogout: () => void;
  loggingOut: boolean;
}> = ({ onLogout, loggingOut }) => {
  const { user } = useAuth();
  const { portal, setPortal, setResidentTab, pushToast } = useCivic();
  const { language, setLanguage, languages, t } = useLanguage();
  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';
  const adminTabs: Array<{ id: 'resident' | 'operator' | 'admin'; label: string; icon: string }> = [
    { id: 'resident', label: t('residentPortal'), icon: 'home' },
    { id: 'operator', label: t('operatorQueue'), icon: 'list_alt' },
    { id: 'admin', label: t('adminConsole'), icon: 'admin_panel_settings' },
  ];

  return (
    <div className="bg-primary-container text-on-primary border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 min-h-11 py-1.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs text-inverse-primary whitespace-nowrap shrink-0">
          <span className="material-symbols-outlined text-base text-tertiary-fixed">
            account_balance
          </span>
          <span className="font-display font-semibold text-white">CivicMitra</span>
          <span className="hidden lg:inline text-inverse-primary/70">
            · {isAdmin ? t('administratorPortal') : t('citizenPortal')}
          </span>
        </div>

        {/* Restore full workspace navigation for authenticated ADMIN users */}
        {isAdmin && (
          <div
            className="flex items-center gap-1 overflow-x-auto"
            role="tablist"
            aria-label="Workspace Portal Switcher"
          >
            {adminTabs.map((item) => {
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
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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
        )}

        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-lg px-2 py-0.5 shrink-0">
            <span className="material-symbols-outlined text-[14px] text-inverse-primary">
              translate
            </span>
            <select
              aria-label={t('language')}
              value={language}
              onChange={(e) => {
                const next = e.target.value as LanguageCode;
                setLanguage(next);
                const selected = languages.find((l) => l.code === next);
                pushToast(
                  t('language'),
                  `${t('languageSaved')} (${selected ? selected.nativeLabel : next})`,
                  'success'
                );
              }}
              className="bg-transparent text-white text-xs font-medium focus:outline-none cursor-pointer max-w-[115px]"
            >
              {languages.map((lang) => (
                <option key={lang.code} value={lang.code} className="text-slate-900 bg-white">
                  {lang.nativeLabel} ({lang.label})
                </option>
              ))}
            </select>
          </div>
          <OrganizationSwitcher />
          <span className="hidden xl:inline text-xs text-inverse-primary truncate max-w-[140px]">
            {user.fullName}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-semibold text-tertiary-fixed uppercase tracking-wide shrink-0">
            {user.role}
          </span>
          <button
            type="button"
            disabled={loggingOut}
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-white/20 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">logout</span>
            <span>{loggingOut ? t('signingOut') : t('logout')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const CivicRouter: React.FC = () => {
  const { pathname, navigate } = usePathname();
  const { user, loading, logout } = useAuth();
  const { portal, pushToast, setPortal, setAdminSection } = useCivic();
  const { t } = useLanguage();
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Citizens stay in Resident Portal; Admins land on Admin Console on route entry and can switch tabs freely
  useEffect(() => {
    if (user?.role === 'CITIZEN') {
      setPortal('resident');
    } else if (user?.role === 'ADMIN') {
      if (pathname === '/admin/dashboard') {
        setPortal('admin');
      } else if (pathname === '/platform/tenants') {
        setPortal('admin');
        setAdminSection('organizations');
      } else if (pathname === '/admin/organization') {
        setPortal('admin');
        setAdminSection('organization');
      } else if (pathname === '/admin/members') {
        setPortal('admin');
        setAdminSection('members');
      } else if (pathname === '/admin/roles') {
        setPortal('admin');
        setAdminSection('roles');
      }
    }
  }, [user, pathname, setPortal, setAdminSection]);

  useEffect(() => {
    if (loading) return;

    if (!KNOWN_ROUTES.has(pathname)) {
      if (user?.role === 'ADMIN') navigate('/admin/dashboard', true);
      else if (user?.role === 'CITIZEN') navigate('/citizen/dashboard', true);
      else navigate('/citizen/login', true);
      return;
    }

    if (
      user &&
      (pathname === '/admin/login' ||
        pathname === '/citizen/login' ||
        pathname === '/citizen/register')
    ) {
      navigate(user.role === 'ADMIN' ? '/admin/dashboard' : '/citizen/dashboard', true);
    }
  }, [pathname, user, loading, navigate]);

  const handleLogout = async () => {
    const loginPath = user?.role === 'ADMIN' ? '/admin/login' : '/citizen/login';
    setLoggingOut(true);
    try {
      await logout();
      pushToast('Signed Out', 'Your secure session has been terminated.', 'info');
      navigate(loginPath, true);
    } finally {
      setLoggingOut(false);
    }
  };

  if (pathname === '/invite/accept') {
    return (
      <>
        <AcceptInvitePage onNavigate={navigate} />
        <ToastStack />
      </>
    );
  }

  if (pathname === '/admin/login') {
    return (
      <>
        <AdminLoginPage onNavigate={navigate} />
        <ToastStack />
      </>
    );
  }

  if (pathname === '/citizen/register') {
    return (
      <>
        <CitizenRegisterPage
          onNavigate={navigate}
          onRegistered={(message) => setRegisterSuccess(message)}
        />
        <ToastStack />
      </>
    );
  }

  if (pathname === '/citizen/login') {
    return (
      <>
        <CitizenLoginPage onNavigate={navigate} successBanner={registerSuccess} />
        <ToastStack />
      </>
    );
  }

  if (ADMIN_ROUTES.has(pathname)) {
    return (
      <ProtectedRoute allowedRoles={['ADMIN']} redirectTo="/admin/login" onNavigate={navigate}>
        <div className="min-h-screen bg-surface text-on-surface flex flex-col">
          <SessionTopBar onLogout={() => void handleLogout()} loggingOut={loggingOut} />
          <div className="flex-1">
            {portal === 'resident' && <ResidentShell />}
            {portal === 'operator' && <OperatorConsole />}
            {portal === 'admin' && <AdminConsole />}
          </div>
          <ToastStack />
        </div>
      </ProtectedRoute>
    );
  }

  if (pathname === '/citizen/dashboard') {
    return (
      <ProtectedRoute allowedRoles={['CITIZEN']} redirectTo="/citizen/login" onNavigate={navigate}>
        <div className="min-h-screen bg-surface text-on-surface flex flex-col">
          <SessionTopBar onLogout={() => void handleLogout()} loggingOut={loggingOut} />
          <div className="flex-1">
            <ResidentShell />
          </div>
          <ToastStack />
        </div>
      </ProtectedRoute>
    );
  }

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-6 text-on-surface-variant text-xs">
      {t('loadingApp')}
    </div>
  );
};

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <TenantProvider>
          <CivicProvider>
            <CivicRouter />
          </CivicProvider>
        </TenantProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
