import React, { useEffect, useState } from 'react';
import { ASSETS } from '../../data/seedData';
import { useAuth } from '../../context/AuthContext';
import { useCivic } from '../../context/CivicContext';
import { LanguageCode, useLanguage } from '../../context/LanguageContext';
import { ApiClientError } from '../../services/authApi';
import { SafeImage, StatusLabel } from '../CommonUI';
import { ComplaintTracking } from './ComplaintTracking';
import { ReportNewIssue } from './ReportNewIssue';
import { ResidentDashboard } from './ResidentDashboard';

export const ResidentShell: React.FC = () => {
  const { user: authUser, updateProfile } = useAuth();
  const { language, setLanguage, languages, t, tCategory } = useLanguage();
  const {
    residentTab,
    setResidentTab,
    complaints,
    notices,
    resetDemoData,
    setSelectedComplaintId,
    pushToast,
  } = useCivic();

  const [notifOpen, setNotifOpen] = useState(false);
  const [profileName, setProfileName] = useState(authUser?.fullName ?? '');
  const [profileMobile, setProfileMobile] = useState(authUser?.mobileNumber ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (authUser) {
      setProfileName(authUser.fullName);
      setProfileMobile(authUser.mobileNumber);
    }
  }, [authUser]);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileSaving(true);
    setProfileError(null);
    try {
      await updateProfile({
        fullName: profileName.trim(),
        mobileNumber: profileMobile.trim(),
      });
      pushToast('Profile Updated', 'Your citizen profile details have been saved.', 'success');
    } catch (err) {
      setProfileError(
        err instanceof ApiClientError ? err.message : 'Unable to update your profile.'
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const pendingClarifications = complaints.filter(
    (c) => c.clarificationRequest && !c.clarificationRequest.citizenResponse
  );
  const activeNotices = notices.filter((n) => n.active);
  const notifCount = pendingClarifications.length + activeNotices.length;

  const initials = (authUser?.fullName || 'CM')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const citizenHistory = complaints.filter((c) => {
    const myName = authUser?.fullName?.trim();
    return (
      (myName ? c.submittedBy === myName : false) ||
      c.submittedBy === 'Rajesh Kumar' ||
      c.id.startsWith('#CM-8')
    );
  });

  return (
    <div className="min-h-[calc(100vh-2.75rem)] flex flex-col bg-surface pb-20 md:pb-10">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-6xl mx-auto px-4 h-16 flex justify-between items-center gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-10 h-10 rounded-full overflow-hidden bg-surface-variant border border-outline-variant shrink-0">
              <SafeImage
                src={ASSETS.citizenAvatar}
                alt={authUser?.fullName || 'CivicMitra user'}
                fallbackLabel={initials || 'CM'}
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <span className="text-[11px] font-medium text-on-surface-variant block leading-tight">
                {t('welcomeBack')}
              </span>
              <h1 className="text-base font-display font-bold text-primary leading-tight">
                CivicMitra
              </h1>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                { id: 'home', label: t('dashboard') },
                { id: 'report', label: t('reportIssue') },
                { id: 'track', label: t('trackComplaint') },
                { id: 'profile', label: t('profile') },
              ] as const
            ).map((nav) => {
              const active = residentTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setResidentTab(nav.id)}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-primary text-primary font-semibold'
                      : 'border-transparent text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Notification Bell */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-surface-container-high transition-colors relative cursor-pointer"
            >
              <span className="material-symbols-outlined text-on-surface">notifications</span>
              {notifCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-error" />
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl p-3 z-50 space-y-2.5">
                <div className="flex items-center justify-between border-b border-outline-variant pb-2">
                  <span className="text-xs font-semibold text-on-surface">Citizen Alerts</span>
                  <span className="text-[11px] text-on-surface-variant tabular-nums">
                    {notifCount} active
                  </span>
                </div>
                {notifCount === 0 ? (
                  <p className="text-xs text-on-surface-variant py-3 text-center">
                    All caught up. No pending alerts.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {pendingClarifications.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedComplaintId(c.id);
                          setResidentTab('track');
                          setNotifOpen(false);
                        }}
                        className="w-full text-left p-2.5 rounded-lg bg-error-container/30 hover:bg-error-container/50 transition-colors cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-on-error-container">
                          Clarification Needed · {c.id}
                        </p>
                        <p className="text-[11px] text-on-surface-variant mt-0.5 line-clamp-2">
                          {c.clarificationRequest?.message}
                        </p>
                      </button>
                    ))}
                    {activeNotices.map((n) => (
                      <div
                        key={n.id}
                        className="p-2.5 rounded-lg bg-secondary-container/40 text-xs"
                      >
                        <p className="font-semibold text-on-secondary-fixed">{n.title}</p>
                        <p className="text-[11px] text-on-secondary-fixed-variant mt-0.5">
                          {n.message}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        {residentTab === 'home' && <ResidentDashboard />}
        {residentTab === 'report' && <ReportNewIssue />}
        {residentTab === 'track' && <ComplaintTracking />}
        {residentTab === 'profile' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full overflow-hidden border border-outline-variant shrink-0">
                  <SafeImage
                    src={ASSETS.citizenAvatar}
                    alt={authUser?.fullName || 'CivicMitra user'}
                    fallbackLabel={initials || 'CM'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h2 className="text-xl font-display font-semibold text-on-surface">
                    {authUser?.fullName || 'Citizen'}
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {authUser ? (
                      <>
                        {authUser.email} · +91 {authUser.mobileNumber} · Role: {authUser.role}
                      </>
                    ) : (
                      'Verified Resident'
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={resetDemoData}
                  className="px-3.5 py-2 rounded-xl bg-surface-container text-xs font-medium hover:bg-surface-container-high cursor-pointer"
                >
                  {t('resetLocalDemo')}
                </button>
              </div>
            </section>

            {authUser && (
              <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5">
                <h3 className="text-base font-display font-semibold text-on-surface mb-3">
                  {t('updateProfileTitle')}
                </h3>
                <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      {t('fullName')}
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-mobile"
                      className="block text-xs font-semibold text-on-surface mb-1"
                    >
                      {t('mobileNumber')}
                    </label>
                    <input
                      id="profile-mobile"
                      type="tel"
                      value={profileMobile}
                      onChange={(e) => setProfileMobile(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-outline-variant bg-surface text-sm font-mono focus:outline-none focus:border-primary-container"
                    />
                  </div>
                  {profileError && (
                    <p className="sm:col-span-2 text-xs text-error">{profileError}</p>
                  )}
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={profileSaving}
                      className="px-4 py-2 rounded-xl bg-primary-container text-white text-xs font-semibold hover:bg-primary disabled:opacity-60 cursor-pointer"
                    >
                      {profileSaving ? t('saving') : t('saveProfile')}
                    </button>
                  </div>
                </form>
              </section>
            )}

            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">translate</span>
                  <div>
                    <h3 className="text-base font-display font-semibold text-on-surface">
                      {t('settings')} · {t('language')}
                    </h3>
                    <p className="text-xs text-on-surface-variant">{t('chooseLanguage')}</p>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-md">
                  {languages.length}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {languages.map((lang) => {
                  const active = language === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => {
                        setLanguage(lang.code as LanguageCode);
                        pushToast(
                          t('language'),
                          `${t('languageSaved')} (${lang.nativeLabel})`,
                          'success'
                        );
                      }}
                      className={`p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        active
                          ? 'bg-secondary-container border-primary text-on-secondary-container shadow-xs'
                          : 'bg-surface-container-low border-outline-variant hover:bg-surface-container-high text-on-surface'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{lang.nativeLabel}</div>
                        <div className="text-[10px] opacity-75 truncate">{lang.label}</div>
                      </div>
                      {active && (
                        <span className="material-symbols-outlined text-primary text-base shrink-0">
                          check_circle
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
              <div className="p-4 border-b border-outline-variant flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-on-surface">
                  {t('myGrievanceHistory')}
                </h3>
                <span className="text-xs text-on-surface-variant tabular-nums">
                  {citizenHistory.length} {t('records')}
                </span>
              </div>
              <div className="divide-y divide-outline-variant">
                {citizenHistory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedComplaintId(item.id);
                      setResidentTab('track');
                    }}
                    className="w-full text-left p-4 hover:bg-surface-container-low transition-colors flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                        <span className="font-mono font-semibold text-on-surface">{item.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tCategory(item.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.submittedAt}</span>
                      </div>
                      <p className="text-sm font-semibold text-on-surface truncate mt-0.5">
                        {item.title}
                      </p>
                    </div>
                    <StatusLabel status={item.status} compact />
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 flex justify-around items-center px-2 py-1.5 bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant shadow-lg"
        aria-label="Resident mobile navigation"
      >
        {(
          [
            { id: 'home', label: t('dashboard'), icon: 'home' },
            { id: 'report', label: t('reportIssue'), icon: 'add_circle' },
            { id: 'track', label: t('trackComplaint'), icon: 'timeline' },
            { id: 'profile', label: t('profile'), icon: 'person' },
          ] as const
        ).map((tab) => {
          const active = residentTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setResidentTab(tab.id)}
              className={`flex flex-col items-center justify-center rounded-xl px-4 py-1.5 min-h-[44px] transition-all cursor-pointer ${
                active
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[22px] ${
                  active ? 'material-symbols-filled' : ''
                }`}
              >
                {tab.icon}
              </span>
              <span className="text-[10px] font-medium mt-0.5">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
