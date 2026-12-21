import React, { useState } from 'react';
import { ASSETS } from '../../data/seedData';
import { useCivic } from '../../context/CivicContext';
import { SafeImage, StatusLabel } from '../CommonUI';
import { ComplaintTracking } from './ComplaintTracking';
import { ReportNewIssue } from './ReportNewIssue';
import { ResidentDashboard } from './ResidentDashboard';

export const ResidentShell: React.FC = () => {
  const {
    residentTab,
    setResidentTab,
    complaints,
    notices,
    setPortal,
    resetDemoData,
    setSelectedComplaintId,
  } = useCivic();

  const [notifOpen, setNotifOpen] = useState(false);

  const pendingClarifications = complaints.filter(
    (c) => c.clarificationRequest && !c.clarificationRequest.citizenResponse
  );
  const activeNotices = notices.filter((n) => n.active);
  const notifCount = pendingClarifications.length + activeNotices.length;

  const citizenHistory = complaints.filter(
    (c) => c.submittedBy === 'Rajesh Kumar' || c.id.startsWith('#CM-8')
  );

  return (
    <div className="min-h-[calc(100vh-2.75rem)] flex flex-col bg-surface pb-20 md:pb-10">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant">
        <div className="max-w-6xl mx-auto px-4 h-16 flex justify-between items-center gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-10 h-10 rounded-full overflow-hidden bg-surface-variant border border-outline-variant shrink-0">
              <SafeImage
                src={ASSETS.citizenAvatar}
                alt="Rajesh Kumar profile portrait"
                fallbackLabel="RK"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <span className="text-[11px] font-medium text-on-surface-variant block leading-tight">
                Welcome back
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
                { id: 'home', label: 'Dashboard' },
                { id: 'report', label: 'Report Issue' },
                { id: 'track', label: 'Track Complaint' },
                { id: 'profile', label: 'Profile' },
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
                    alt="Rajesh Kumar"
                    fallbackLabel="RK"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h2 className="text-xl font-display font-semibold text-on-surface">
                    Rajesh Kumar
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Verified Resident · Ward 14, Sector 21 · Citizen ID #CIT-44902
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPortal('operator')}
                  className="px-3.5 py-2 rounded-xl border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
                >
                  Open Operator Queue
                </button>
                <button
                  type="button"
                  onClick={resetDemoData}
                  className="px-3.5 py-2 rounded-xl bg-surface-container text-xs font-medium hover:bg-surface-container-high cursor-pointer"
                >
                  Reset Demo Data
                </button>
              </div>
            </section>

            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
              <div className="p-4 border-b border-outline-variant flex items-center justify-between">
                <h3 className="text-base font-display font-semibold text-on-surface">
                  My Grievance History
                </h3>
                <span className="text-xs text-on-surface-variant tabular-nums">
                  {citizenHistory.length} Records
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
                        <span>{item.category}</span>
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
            { id: 'home', label: 'Home', icon: 'home' },
            { id: 'report', label: 'Report', icon: 'add_circle' },
            { id: 'track', label: 'Track', icon: 'timeline' },
            { id: 'profile', label: 'Profile', icon: 'person' },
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
