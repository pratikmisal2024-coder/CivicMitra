import React, { useMemo, useState } from 'react';
import { ASSETS } from '../../data/seedData';
import { useAuth } from '../../context/AuthContext';
import { useCivic } from '../../context/CivicContext';
import { LanguageCode, TranslationKey, useLanguage } from '../../context/LanguageContext';
import { AdminSection, IssueCategory, SlaThreshold, StaffMember } from '../../types/civic';
import { SafeImage } from '../CommonUI';
import { OperatorConsole } from '../operator/OperatorConsole';
import { RbacAccessPanel } from '../rbac/RbacAccessPanel';
import { PlatformTenantsPanel } from '../tenants/PlatformTenantsPanel';
import { TenantMembersPanel } from '../tenants/TenantMembersPanel';
import { TenantSettingsPanel } from '../tenants/TenantSettingsPanel';
import { RegisteredCitizensPanel } from './RegisteredCitizensPanel';

const ZONE_MULTIPLIERS: Record<string, number> = {
  'All Zones (North/South/East)': 1,
  'Zone A - Central Business': 0.38,
  'Zone B - Residential West': 0.34,
  'Zone C - Industrial East': 0.28,
};

const TIMEFRAME_MULTIPLIERS: Record<string, number> = {
  'Last 30 Days': 1,
  'Current Quarter': 2.6,
  'Year to Date': 8.4,
};

export const AdminConsole: React.FC = () => {
  const { user: authUser } = useAuth();
  const { language, setLanguage, languages, t, tStatus, tCategory, tDepartment } = useLanguage();
  const {
    complaints,
    staff,
    auditLogs,
    slaThresholds,
    adminSection,
    setAdminSection,
    setPortal,
    setSelectedComplaintId,
    provisionStaff,
    updateStaffMember,
    broadcastNotice,
    updateSlaThresholds,
    resetDemoData,
    pushToast,
  } = useCivic();

  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [selectedZone, setSelectedZone] = useState('All Zones (North/South/East)');
  const [selectedTimeframe, setSelectedTimeframe] = useState('Last 30 Days');
  const [chartMode, setChartMode] = useState<'volume' | 'risk'>('volume');

  const [staffSearch, setStaffSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All Roles');
  const [staffPage, setStaffPage] = useState(1);

  const [auditFilter, setAuditFilter] = useState('All Actions');
  const [notifOpen, setNotifOpen] = useState(false);

  // Modals
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [slaModalOpen, setSlaModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);

  // Form states
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<StaffMember['role']>('Lead Inspector');
  const [newZoneDept, setNewZoneDept] = useState('Zone A - Sanitation');

  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticeSeverity, setNoticeSeverity] = useState<'Urgent' | 'Advisory'>('Urgent');
  const [noticeZone, setNoticeZone] = useState('All Zones');

  const [draftThresholds, setDraftThresholds] = useState<SlaThreshold[]>(slaThresholds);

  const [editRole, setEditRole] = useState<StaffMember['role']>('Zone Supervisor');
  const [editZoneDept, setEditZoneDept] = useState('');

  const zFactor = ZONE_MULTIPLIERS[selectedZone] ?? 1;
  const tFactor = TIMEFRAME_MULTIPLIERS[selectedTimeframe] ?? 1;

  const openComplaintDelta = complaints.filter((c) => c.status !== 'Resolved').length - 6;
  const totalBacklog = Math.max(12, Math.round(1428 * zFactor * tFactor) + openComplaintDelta);
  const avgResolutionHrs =
    selectedZone === 'All Zones (North/South/East)'
      ? 36.4
      : selectedZone.includes('Zone A')
      ? 31.8
      : selectedZone.includes('Zone B')
      ? 34.2
      : 41.5;
  const slaCompliance =
    selectedZone === 'All Zones (North/South/East)'
      ? 94.8
      : selectedZone.includes('Zone A')
      ? 96.2
      : selectedZone.includes('Zone B')
      ? 95.1
      : 91.4;
  const activeUnits = Math.round(312 * zFactor);
  const totalUnits = Math.round(340 * zFactor);

  const deptWorkload = useMemo(() => {
    const base = [
      {
        name: 'Sanitation & Waste Management',
        tickets: Math.round(452 * zFactor * tFactor),
        share: 32,
        onTrackPct: 65,
        riskPct: 15,
      },
      {
        name: 'Roads & Infrastructure',
        tickets: Math.round(380 * zFactor * tFactor),
        share: 27,
        onTrackPct: 50,
        riskPct: 25,
      },
      {
        name: 'Water & Sewage Supply',
        tickets: Math.round(310 * zFactor * tFactor),
        share: 22,
        onTrackPct: 70,
        riskPct: 10,
      },
      {
        name: 'Public Street Lighting',
        tickets: Math.round(286 * zFactor * tFactor),
        share: 19,
        onTrackPct: 80,
        riskPct: 5,
      },
    ];
    if (chartMode === 'risk') {
      return [...base].sort((a, b) => b.riskPct - a.riskPct);
    }
    return base;
  }, [zFactor, tFactor, chartMode]);

  const filteredStaff = useMemo(() => {
    const query = (staffSearch || globalSearch).toLowerCase().trim();
    return staff.filter((s) => {
      if (roleFilter !== 'All Roles' && s.role !== roleFilter) return false;
      if (!query) return true;
      return (
        s.name.toLowerCase().includes(query) ||
        s.email.toLowerCase().includes(query) ||
        s.zoneDept.toLowerCase().includes(query) ||
        s.role.toLowerCase().includes(query)
      );
    });
  }, [staff, staffSearch, globalSearch, roleFilter]);

  const staffPageSize = 4;
  const staffTotalPages = Math.max(1, Math.ceil(filteredStaff.length / staffPageSize));
  const safeStaffPage = Math.min(staffPage, staffTotalPages);
  const paginatedStaff = filteredStaff.slice(
    (safeStaffPage - 1) * staffPageSize,
    safeStaffPage * staffPageSize
  );

  const filteredLogs = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    return auditLogs.filter((l) => {
      if (auditFilter !== 'All Actions' && l.actionType !== auditFilter) return false;
      if (!q) return true;
      return (
        l.actor.toLowerCase().includes(q) ||
        l.actionType.toLowerCase().includes(q) ||
        l.targetEntity.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditFilter, globalSearch]);

  const uniqueActionTypes = useMemo(() => {
    return ['All Actions', ...Array.from(new Set(auditLogs.map((l) => l.actionType)))];
  }, [auditLogs]);

  const globalSearchResults = useMemo(() => {
    const q = globalSearch.toLowerCase().trim();
    if (!q) {
      return { complaints: [], staff: [], logs: [], categories: [] };
    }

    const categoryMeta: Array<{ id: IssueCategory; labelKey: TranslationKey; icon: string }> = [
      { id: 'Water', labelKey: 'catWater', icon: 'water_drop' },
      { id: 'Roads', labelKey: 'catRoads', icon: 'add_road' },
      { id: 'Electricity', labelKey: 'catElectricity', icon: 'bolt' },
      { id: 'Cleanliness', labelKey: 'catCleanliness', icon: 'cleaning_services' },
      { id: 'Public Property', labelKey: 'catPublicProperty', icon: 'park' },
    ];

    const matchedComplaints = complaints
      .filter((c) =>
        [
          c.id,
          c.title,
          c.description,
          c.category,
          c.department,
          c.location,
          c.zone,
          c.assignedOfficer,
          c.submittedBy,
          c.status,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 5);

    const matchedStaff = staff
      .filter((s) =>
        [s.name, s.email, s.role, s.zoneDept, s.status].join(' ').toLowerCase().includes(q)
      )
      .slice(0, 4);

    const matchedLogs = auditLogs
      .filter((l) =>
        [l.actor, l.actionType, l.targetEntity, l.node].join(' ').toLowerCase().includes(q)
      )
      .slice(0, 4);

    const matchedCategories = categoryMeta.filter((cat) => {
      const translated = t(cat.labelKey).toLowerCase();
      return cat.id.toLowerCase().includes(q) || translated.includes(q);
    });

    return {
      complaints: matchedComplaints,
      staff: matchedStaff,
      logs: matchedLogs,
      categories: matchedCategories,
    };
  }, [globalSearch, complaints, staff, auditLogs, t]);

  const totalSearchHits =
    globalSearchResults.complaints.length +
    globalSearchResults.staff.length +
    globalSearchResults.logs.length +
    globalSearchResults.categories.length;

  const handleExportReport = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      zone: selectedZone,
      timeframe: selectedTimeframe,
      metrics: {
        totalBacklog,
        avgResolutionHrs,
        slaCompliance,
        activeUnits: `${activeUnits}/${totalUnits}`,
      },
      departmentWorkload: deptWorkload,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'civicmitra-oversight-report.json';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Oversight Report Exported', `Saved summary for ${selectedZone}.`, 'success');
  };

  const handleDownloadAuditDump = () => {
    const blob = new Blob([JSON.stringify(auditLogs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'civicmitra-secure-audit-log.json';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Audit Dump Downloaded', `Exported ${auditLogs.length} verified records.`, 'success');
  };

  const navOverview: Array<{ id: AdminSection; label: string; icon: string }> = [
    { id: 'dashboard', label: t('dashboard'), icon: 'dashboard' },
    { id: 'analytics', label: t('analytics'), icon: 'analytics' },
    { id: 'grievances', label: t('grievances'), icon: 'report' },
  ];

  const navAdmin: Array<{ id: AdminSection; label: string; icon: string }> = [
    { id: 'organizations', label: t('organizations'), icon: 'location_city' },
    { id: 'organization', label: t('orgSettings'), icon: 'tune' },
    { id: 'members', label: t('memberships'), icon: 'badge' },
    { id: 'roles', label: t('rolesAccess'), icon: 'admin_panel_settings' },
    { id: 'citizens', label: t('registeredCitizens'), icon: 'groups' },
    { id: 'staff', label: t('staffRoles'), icon: 'group' },
    { id: 'categories', label: t('categories'), icon: 'category' },
    { id: 'audit', label: t('auditLogs'), icon: 'security' },
  ];

  const showAnalytics = adminSection === 'dashboard' || adminSection === 'analytics';
  const showOrganizations = adminSection === 'dashboard' || adminSection === 'organizations';
  const showOrgSettings = adminSection === 'organization';
  const showMembers = adminSection === 'members';
  const showRoles = adminSection === 'roles';
  const showCitizens = adminSection === 'dashboard' || adminSection === 'citizens';
  const showStaff = adminSection === 'dashboard' || adminSection === 'staff';
  const showAudit = adminSection === 'dashboard' || adminSection === 'audit';

  return (
    <div className="min-h-[calc(100vh-2.75rem)] flex flex-col bg-background">
      {/* TopAppBar */}
      <header className="bg-surface text-primary sticky top-0 z-30 border-b border-outline-variant flex justify-between items-center w-full px-4 lg:px-6 h-16">
        <div className="flex items-center gap-3">
          <span className="text-xl lg:text-2xl font-display font-bold text-primary tracking-tight whitespace-nowrap">
            CivicMitra
          </span>
          <span className="hidden md:inline-block text-xs font-medium text-on-surface-variant border-l border-outline-variant pl-3">
            {t('adminConsole')}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative hidden md:block">
            <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-outline pointer-events-none">
              <span className="material-symbols-outlined text-[18px]">search</span>
            </span>
            <input
              type="text"
              value={globalSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => {
                // Delay so click handlers inside dropdown run first
                window.setTimeout(() => setSearchFocused(false), 180);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchFocused(false);
                }
              }}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                setSearchFocused(true);
              }}
              placeholder={t('adminSearchPlaceholder')}
              aria-label={t('adminSearchPlaceholder')}
              className="pl-9 pr-8 py-1.5 bg-surface-container rounded-xl text-xs border border-outline-variant focus:outline-none focus:border-primary w-72"
            />
            {globalSearch && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setGlobalSearch('')}
                className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-outline hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}

            {searchFocused && globalSearch.trim().length > 0 && (
              <div className="absolute right-0 mt-2 w-96 max-h-[420px] overflow-y-auto bg-surface-container-lowest border border-outline-variant rounded-xl shadow-2xl p-2 z-50 space-y-2">
                {totalSearchHits === 0 ? (
                  <div className="p-4 text-center text-xs text-on-surface-variant">
                    <span className="material-symbols-outlined text-2xl block mx-auto mb-1 opacity-60">
                      search_off
                    </span>
                    {t('noResults')}
                  </div>
                ) : (
                  <>
                    {globalSearchResults.complaints.length > 0 && (
                      <div>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-outline">
                          {t('grievances')} ({globalSearchResults.complaints.length})
                        </div>
                        <div className="space-y-0.5">
                          {globalSearchResults.complaints.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setSelectedComplaintId(c.id);
                                setAdminSection('grievances');
                                setSearchFocused(false);
                                pushToast('Complaint Opened', `${c.id} — ${c.title}`, 'info');
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-surface-container-high flex items-start justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-on-surface truncate">
                                  {c.title}
                                </p>
                                <p className="text-[11px] text-on-surface-variant truncate">
                                  {c.id} · {tCategory(c.category)} · {c.location}
                                </p>
                              </div>
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-secondary-container text-on-secondary-container shrink-0">
                                {tStatus(c.status)}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {globalSearchResults.categories.length > 0 && (
                      <div>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-outline">
                          {t('categories')} ({globalSearchResults.categories.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5 px-2 pb-1">
                          {globalSearchResults.categories.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setDraftThresholds(slaThresholds);
                                setSlaModalOpen(true);
                                setSearchFocused(false);
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container hover:bg-secondary-container text-xs font-medium cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                {cat.icon}
                              </span>
                              <span>{t(cat.labelKey)}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {globalSearchResults.staff.length > 0 && (
                      <div>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-outline">
                          {t('staffRoles')} ({globalSearchResults.staff.length})
                        </div>
                        <div className="space-y-0.5">
                          {globalSearchResults.staff.map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setStaffSearch(s.name);
                                setRoleFilter('All Roles');
                                setAdminSection('staff');
                                setSearchFocused(false);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-surface-container-high cursor-pointer"
                            >
                              <p className="text-xs font-semibold text-on-surface">{s.name}</p>
                              <p className="text-[11px] text-on-surface-variant">
                                {s.role} · {s.zoneDept}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {globalSearchResults.logs.length > 0 && (
                      <div>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-outline">
                          {t('auditLogs')} ({globalSearchResults.logs.length})
                        </div>
                        <div className="space-y-0.5">
                          {globalSearchResults.logs.map((l) => (
                            <button
                              key={l.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setAuditFilter('All Actions');
                                setAdminSection('audit');
                                setSearchFocused(false);
                              }}
                              className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-surface-container-high cursor-pointer"
                            >
                              <p className="text-xs font-mono font-semibold text-secondary">
                                {l.actionType}
                              </p>
                              <p className="text-[11px] text-on-surface-variant truncate">
                                {l.actor} → {l.targetEntity}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label={t('language')}
            title={t('chooseLanguage')}
            onClick={() => setLangModalOpen(true)}
            className="p-2 rounded-xl text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
          >
            <span className="material-symbols-outlined">translate</span>
          </button>

          <div className="relative">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="p-2 rounded-xl text-on-surface-variant hover:bg-surface-container-high relative cursor-pointer"
            >
              <span className="material-symbols-outlined">notifications</span>
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-error rounded-full" />
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-surface-container-lowest border border-outline-variant rounded-xl shadow-xl p-3 z-50 space-y-2">
                <div className="text-xs font-semibold border-b border-outline-variant pb-2">
                  {t('oversightAlerts')}
                </div>
                {auditLogs.slice(0, 3).map((l) => (
                  <div key={l.id} className="text-xs p-2 rounded-lg bg-surface-container-low">
                    <p className="font-mono font-semibold text-secondary">{l.actionType}</p>
                    <p className="text-on-surface-variant mt-0.5">{l.targetEntity}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 pl-3 border-l border-outline-variant">
            <div className="w-9 h-9 rounded-full overflow-hidden border border-outline-variant shrink-0">
              <SafeImage
                src={ASSETS.adminAvatar}
                alt="Chief Administrator A. Sharma"
                fallbackLabel="AS"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="hidden lg:block text-left leading-tight">
              <div className="text-xs font-semibold text-on-surface">
                {authUser?.fullName || 'Administrator'}
              </div>
              <div className="text-[11px] text-on-surface-variant">
                {authUser?.email || 'Verified ADMIN'}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex-1 flex flex-col md:flex-row">
        {/* SideNav for Desktop */}
        <aside className="hidden md:flex flex-col w-64 bg-surface border-r border-outline-variant p-4 gap-6 shrink-0">
          <div className="space-y-1">
            <div className="px-3 py-1.5 text-[11px] font-medium text-outline">{t('overview')}</div>
            {navOverview.map((item) => {
              const active = adminSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer text-left ${
                    active
                      ? 'bg-secondary-container text-on-secondary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container-high font-medium'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[20px] ${
                      active ? 'material-symbols-filled' : ''
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <div className="px-3 py-1.5 text-[11px] font-medium text-outline">
              {t('administration')}
            </div>
            {navAdmin.map((item) => {
              const active = adminSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'categories') {
                      setDraftThresholds(slaThresholds);
                      setSlaModalOpen(true);
                    } else {
                      setAdminSection(item.id);
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors cursor-pointer text-left ${
                    active
                      ? 'bg-secondary-container text-on-secondary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container-high font-medium'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[20px] ${
                      active ? 'material-symbols-filled' : ''
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1 mt-auto">
            <div className="px-3 py-1.5 text-[11px] font-medium text-outline">{t('settings')}</div>
            <button
              type="button"
              onClick={() => setLangModalOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-on-surface-variant hover:bg-surface-container-high font-medium cursor-pointer text-left"
            >
              <span className="material-symbols-outlined text-[20px]">translate</span>
              <span>{t('language')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftThresholds(slaThresholds);
                setSlaModalOpen(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-on-surface-variant hover:bg-surface-container-high font-medium cursor-pointer text-left"
            >
              <span className="material-symbols-outlined text-[20px]">settings</span>
              <span>{t('slaSettings')}</span>
            </button>
            <button
              type="button"
              onClick={resetDemoData}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-error hover:bg-error-container/30 font-medium cursor-pointer text-left"
            >
              <span className="material-symbols-outlined text-[20px]">restart_alt</span>
              <span>{t('resetDataset')}</span>
            </button>
          </div>
        </aside>

        {/* Main Canvas Content */}
        <main className="flex-1 p-4 md:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto w-full pb-24 md:pb-8 min-w-0">
          {/* Header & Filter Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-surface-container-lowest p-5 rounded-xl border border-outline-variant shadow-sm">
            <div>
              <h1 className="font-display text-2xl lg:text-[28px] lg:leading-9 font-bold text-on-surface">
                {t('adminHeading')}
              </h1>
              <p className="text-sm text-on-surface-variant mt-0.5">{t('adminSubtitle')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 bg-surface-container-low px-3 py-2 rounded-xl border border-outline-variant">
                <span className="material-symbols-outlined text-sm text-outline">location_on</span>
                <select
                  value={selectedZone}
                  onChange={(e) => setSelectedZone(e.target.value)}
                  className="bg-transparent text-xs font-medium border-none focus:outline-none text-on-surface"
                >
                  <option value="All Zones (North/South/East)">{t('allZones')}</option>
                  <option value="Zone A - Central Business">Zone A - Central Business</option>
                  <option value="Zone B - Residential West">Zone B - Residential West</option>
                  <option value="Zone C - Industrial East">Zone C - Industrial East</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5 bg-surface-container-low px-3 py-2 rounded-xl border border-outline-variant">
                <span className="material-symbols-outlined text-sm text-outline">
                  calendar_today
                </span>
                <select
                  value={selectedTimeframe}
                  onChange={(e) => setSelectedTimeframe(e.target.value)}
                  className="bg-transparent text-xs font-medium border-none focus:outline-none text-on-surface"
                >
                  <option value="Last 30 Days">{t('last30Days')}</option>
                  <option value="Current Quarter">{t('currentQuarter')}</option>
                  <option value="Year to Date">{t('yearToDate')}</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleExportReport}
                className="flex items-center gap-1.5 bg-primary text-on-primary px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-90 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">download</span>
                <span>{t('exportReport')}</span>
              </button>
            </div>
          </div>

          {/* Key Metrics Overview (Bento Grid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('totalBacklog')}
                </span>
                <span className="p-2 rounded-xl bg-error-container text-on-error-container material-symbols-outlined text-[20px]">
                  pending_actions
                </span>
              </div>
              <div className="mt-4">
                <div className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {totalBacklog.toLocaleString()}
                </div>
                <div className="flex items-center gap-1 mt-1 text-xs text-error font-medium">
                  <span className="material-symbols-outlined text-sm">trending_up</span>
                  <span>+4.2% from last week</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('avgResolutionTime')}
                </span>
                <span className="p-2 rounded-xl bg-secondary-container text-on-secondary-container material-symbols-outlined text-[20px]">
                  schedule
                </span>
              </div>
              <div className="mt-4">
                <div className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {avgResolutionHrs} hrs
                </div>
                <div className="flex items-center gap-1 mt-1 text-xs text-on-tertiary-container font-medium">
                  <span className="material-symbols-outlined text-sm">trending_down</span>
                  <span>-8.5% faster vs target</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('slaComplianceRate')}
                </span>
                <span className="p-2 rounded-xl bg-tertiary-fixed-dim text-on-tertiary-fixed font-semibold material-symbols-outlined text-[20px]">
                  verified
                </span>
              </div>
              <div className="mt-4">
                <div className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {slaCompliance}%
                </div>
                <div className="flex items-center gap-1 mt-1 text-xs text-on-tertiary-container font-medium">
                  <span className="material-symbols-outlined text-sm">trending_up</span>
                  <span>+1.1% improvement</span>
                </div>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('activeFieldUnits')}
                </span>
                <span className="p-2 rounded-xl bg-surface-container text-on-surface material-symbols-outlined text-[20px]">
                  badge
                </span>
              </div>
              <div className="mt-4">
                <div className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {activeUnits} / {totalUnits}
                </div>
                <div className="flex items-center gap-1 mt-1 text-xs text-on-surface-variant font-medium">
                  <span className="material-symbols-outlined text-sm">check_circle</span>
                  <span>91.7% operational capacity</span>
                </div>
              </div>
            </div>
          </div>

          {/* Embedded Complaint Queue for verified Admins */}
          {adminSection === 'grievances' && (
            <div className="rounded-xl border border-outline-variant overflow-hidden bg-surface-container-lowest">
              <OperatorConsole />
            </div>
          )}

          {/* M02 Platform Organizations & Lifecycle Control */}
          {showOrganizations && (
            <PlatformTenantsPanel onManageTenant={() => setAdminSection('organization')} />
          )}

          {/* M02 Tenant Profile & Configuration */}
          {showOrgSettings && <TenantSettingsPanel />}

          {/* M02 Tenant Memberships */}
          {showMembers && <TenantMembersPanel />}

          {/* M03 Roles, Permissions & Invitations */}
          {showRoles && <RbacAccessPanel />}

          {/* Live Registered Citizens Directory (M01 RBAC: ADMIN only) */}
          {showCitizens && <RegisteredCitizensPanel />}

          {/* Analytics & Department Workload Grid */}
          {showAnalytics && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Department Workload Distribution */}
              <div className="lg:col-span-2 bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-on-surface">
                      {t('deptWorkloadTitle')}
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      {t('deptWorkloadSubtitle')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-surface-container-low rounded-xl">
                    <button
                      type="button"
                      onClick={() => setChartMode('volume')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        chartMode === 'volume'
                          ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {t('byVolume')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartMode('risk')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        chartMode === 'risk'
                          ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {t('bySlaRisk')}
                    </button>
                  </div>
                </div>

                <div className="space-y-4 my-3">
                  {deptWorkload.map((dept) => (
                    <div key={dept.name}>
                      <div className="flex justify-between text-xs font-medium mb-1.5 gap-2">
                        <span className="text-on-surface">{tDepartment(dept.name)}</span>
                        <span className="font-semibold text-on-surface tabular-nums">
                          {dept.tickets.toLocaleString()} tickets ({dept.share}% · {dept.riskPct}%
                          risk)
                        </span>
                      </div>
                      <div className="w-full bg-surface-container h-3 rounded-full overflow-hidden flex">
                        <div
                          className="bg-primary h-full transition-all"
                          style={{ width: `${dept.onTrackPct}%` }}
                        />
                        <div
                          className="bg-error h-full transition-all"
                          style={{ width: `${dept.riskPct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-outline-variant text-xs text-on-surface-variant">
                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 bg-primary rounded-sm inline-block" />
                      <span>{t('onTrack')}</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 bg-error rounded-sm inline-block" />
                      <span>{t('slaBreachRisk')}</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPortal('operator')}
                    className="text-primary font-medium hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>{t('openQueueBreakdown')}</span>
                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </button>
                </div>
              </div>

              {/* Quick Administrative Actions */}
              <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant flex flex-col justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-on-surface mb-1">
                    {t('quickAdminActions')}
                  </h2>
                  <p className="text-xs text-on-surface-variant mb-4">
                    Execute rapid role escalations and broadcast alerts.
                  </p>
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setProvisionOpen(true)}
                      className="w-full flex items-center justify-between p-3 bg-surface-container-low hover:bg-surface-container rounded-xl border border-outline-variant text-left transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-primary">person_add</span>
                        <div>
                          <div className="text-xs font-semibold text-on-surface">
                            {t('provisionStaff')}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            Add zone inspector or operator
                          </div>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-outline text-base">
                        chevron_right
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBroadcastOpen(true)}
                      className="w-full flex items-center justify-between p-3 bg-surface-container-low hover:bg-surface-container rounded-xl border border-outline-variant text-left transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-primary">campaign</span>
                        <div>
                          <div className="text-xs font-semibold text-on-surface">
                            {t('broadcastNotice')}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            Push warning to citizen portal
                          </div>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-outline text-base">
                        chevron_right
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDraftThresholds(slaThresholds);
                        setSlaModalOpen(true);
                      }}
                      className="w-full flex items-center justify-between p-3 bg-surface-container-low hover:bg-surface-container rounded-xl border border-outline-variant text-left transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-primary">rule</span>
                        <div>
                          <div className="text-xs font-semibold text-on-surface">
                            {t('configureSla')}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            Adjust category resolution times
                          </div>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-outline text-base">
                        chevron_right
                      </span>
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-primary-container text-on-primary rounded-xl flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-tertiary-fixed">shield</span>
                    <div>
                      <div className="text-xs font-bold text-inverse-primary">
                        {t('securityIntegrity')}
                      </div>
                      <div className="text-[11px] text-outline-variant">
                        Role audit trail active
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-tertiary-container text-on-tertiary-container rounded-lg text-[10px] font-bold">
                    VERIFIED
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Staff Role & Category Management Table */}
          {showStaff && (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
              <div className="p-5 border-b border-outline-variant flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-on-surface">
                    Staff Roles &amp; Category Directory
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    Manage municipal operators, zone assignees, and grievance category mappings.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-outline">
                      <span className="material-symbols-outlined text-sm">search</span>
                    </span>
                    <input
                      type="text"
                      value={staffSearch}
                      onChange={(e) => {
                        setStaffSearch(e.target.value);
                        setStaffPage(1);
                      }}
                      placeholder="Filter staff or category..."
                      className="pl-9 pr-4 py-1.5 bg-surface-container rounded-xl text-xs border border-outline-variant focus:outline-none focus:border-primary w-52"
                    />
                  </div>
                  <select
                    value={roleFilter}
                    onChange={(e) => {
                      setRoleFilter(e.target.value);
                      setStaffPage(1);
                    }}
                    className="bg-surface-container border border-outline-variant px-3 py-1.5 rounded-xl text-xs font-medium text-on-surface"
                  >
                    <option>All Roles</option>
                    <option>Zone Supervisor</option>
                    <option>Lead Inspector</option>
                    <option>Department Head</option>
                    <option>Zone Operator</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-container-low text-xs font-semibold text-on-surface-variant border-b border-outline-variant">
                      <th className="py-3 px-4">Staff Member</th>
                      <th className="py-3 px-4">Role &amp; Access Level</th>
                      <th className="py-3 px-4">Assigned Zone / Dept</th>
                      <th className="py-3 px-4">Active Load</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant text-sm text-on-surface">
                    {paginatedStaff.map((member) => (
                      <tr key={member.id} className="hover:bg-surface-container-low transition-colors">
                        <td className="py-3.5 px-4 flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 border border-outline-variant">
                            <SafeImage
                              src={member.avatar}
                              alt={member.name}
                              fallbackLabel={member.initials}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <div className="font-semibold text-xs text-on-surface">
                              {member.name}
                            </div>
                            <div className="text-[11px] text-on-surface-variant">
                              {member.email}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium ${
                              member.role === 'Zone Supervisor'
                                ? 'bg-primary-container text-inverse-primary'
                                : 'bg-secondary-container text-on-secondary-container'
                            }`}
                          >
                            {member.role}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs">{member.zoneDept}</td>
                        <td className="py-3.5 px-4 text-xs font-semibold tabular-nums">
                          {member.activeLoad} tickets
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1 font-medium text-xs ${
                              member.status === 'Active Now'
                                ? 'text-on-tertiary-container'
                                : member.status === 'Suspended'
                                ? 'text-error'
                                : 'text-outline'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[14px]">
                              {member.status === 'Active Now'
                                ? 'check_circle'
                                : member.status === 'Suspended'
                                ? 'block'
                                : 'schedule'}
                            </span>
                            <span>{member.status}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            aria-label={`Edit ${member.name}`}
                            onClick={() => {
                              setEditingStaff(member);
                              setEditRole(member.role);
                              setEditZoneDept(member.zoneDept);
                            }}
                            className="p-1.5 hover:bg-surface-container rounded-lg text-on-surface-variant cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[18px]">edit</span>
                          </button>
                          <button
                            type="button"
                            aria-label={
                              member.status === 'Suspended'
                                ? `Restore ${member.name}`
                                : `Revoke permissions for ${member.name}`
                            }
                            onClick={() =>
                              updateStaffMember(member.id, {
                                status:
                                  member.status === 'Suspended' ? 'Active Now' : 'Suspended',
                              })
                            }
                            className={`p-1.5 hover:bg-surface-container rounded-lg cursor-pointer ${
                              member.status === 'Suspended'
                                ? 'text-on-tertiary-container'
                                : 'text-error'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              {member.status === 'Suspended' ? 'check_circle' : 'block'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-4 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3 text-xs text-on-surface-variant bg-surface-container-low">
                <span className="tabular-nums">
                  Showing {paginatedStaff.length} of {filteredStaff.length} administrative staff
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeStaffPage <= 1}
                    onClick={() => setStaffPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 bg-surface-container rounded-lg text-on-surface disabled:opacity-45 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-semibold text-on-surface tabular-nums">
                    Page {safeStaffPage} of {staffTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeStaffPage >= staffTotalPages}
                    onClick={() => setStaffPage((p) => Math.min(staffTotalPages, p + 1))}
                    className="px-3 py-1 bg-surface-container rounded-lg text-on-surface hover:bg-surface-container-high disabled:opacity-45 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Secure Audit Log Viewer */}
          {showAudit && (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
              <div className="p-5 border-b border-outline-variant flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="p-2.5 rounded-xl bg-primary-container text-inverse-primary material-symbols-outlined">
                    security
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-semibold text-on-surface">
                      Secure Audit Log Viewer
                    </h2>
                    <p className="text-xs text-on-surface-variant">
                      Immutable system logs tracking sensitive administrative actions and permission
                      changes.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={auditFilter}
                    onChange={(e) => setAuditFilter(e.target.value)}
                    className="bg-surface-container border border-outline-variant px-3 py-2 rounded-xl text-xs font-medium text-on-surface"
                  >
                    {uniqueActionTypes.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse font-mono text-xs">
                  <thead>
                    <tr className="bg-surface-container-low text-[11px] font-medium text-outline border-b border-outline-variant font-sans">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Action Type</th>
                      <th className="py-3 px-4">Target Entity</th>
                      <th className="py-3 px-4">Node</th>
                      <th className="py-3 px-4 text-right font-sans">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant text-on-surface">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-surface-container-low transition-colors">
                        <td className="py-3 px-4 text-outline tabular-nums whitespace-nowrap">
                          {log.timestamp}
                        </td>
                        <td className="py-3 px-4 font-sans font-semibold text-on-surface whitespace-nowrap">
                          {log.actor}
                        </td>
                        <td className="py-3 px-4 text-on-secondary-container font-semibold whitespace-nowrap">
                          {log.actionType}
                        </td>
                        <td className="py-3 px-4 font-sans">{log.targetEntity}</td>
                        <td className="py-3 px-4 text-outline whitespace-nowrap">{log.node}</td>
                        <td className="py-3 px-4 text-right">
                          <span className="inline-flex items-center gap-1 text-on-tertiary-container font-sans font-medium text-[11px] bg-tertiary-container px-2 py-0.5 rounded-md">
                            <span className="material-symbols-outlined text-[12px]">verified</span>
                            <span>VERIFIED</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-4 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant bg-surface-container-low">
                <span>Cryptographic ledger verified for {filteredLogs.length} audit events.</span>
                <button
                  type="button"
                  onClick={handleDownloadAuditDump}
                  className="text-primary font-medium hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>{t('downloadAuditDump')}</span>
                  <span className="material-symbols-outlined text-sm">open_in_new</span>
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav for Admin */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 flex justify-around items-center px-2 py-1.5 bg-surface-container-lowest border-t border-outline-variant shadow-lg">
        {(
          [
            { id: 'dashboard', label: t('overview'), icon: 'dashboard' },
            { id: 'organizations', label: t('organizations'), icon: 'location_city' },
            { id: 'roles', label: t('rolesAccess'), icon: 'admin_panel_settings' },
            { id: 'citizens', label: t('registeredCitizens'), icon: 'groups' },
            { id: 'audit', label: t('auditLogs'), icon: 'security' },
          ] as const
        ).map((item) => {
          const active = adminSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setAdminSection(item.id)}
              className={`flex flex-col items-center justify-center rounded-xl px-4 py-1.5 min-h-[44px] cursor-pointer ${
                active
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'text-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
              <span className="text-[10px] font-medium mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Provision Staff Account Modal */}
      {provisionOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">Provision Staff Account</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim() || !newEmail.trim()) return;
                provisionStaff({
                  name: newName.trim(),
                  email: newEmail.trim(),
                  role: newRole,
                  zoneDept: newZoneDept,
                  status: 'Active Now',
                });
                setNewName('');
                setNewEmail('');
                setProvisionOpen(false);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Meenakshi Iyer"
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Official Email
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="meenakshi.iyer@civicmitra.gov"
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Role
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as StaffMember['role'])}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  >
                    <option value="Zone Supervisor">Zone Supervisor</option>
                    <option value="Lead Inspector">Lead Inspector</option>
                    <option value="Department Head">Department Head</option>
                    <option value="Zone Operator">Zone Operator</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Assigned Zone / Dept
                  </label>
                  <input
                    type="text"
                    value={newZoneDept}
                    onChange={(e) => setNewZoneDept(e.target.value)}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProvisionOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Modal */}
      {editingStaff && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-sm rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">Edit {editingStaff.name}</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateStaffMember(editingStaff.id, {
                  role: editRole,
                  zoneDept: editZoneDept,
                });
                setEditingStaff(null);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Role &amp; Access Level
                </label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as StaffMember['role'])}
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                >
                  <option value="Zone Supervisor">Zone Supervisor</option>
                  <option value="Lead Inspector">Lead Inspector</option>
                  <option value="Department Head">Department Head</option>
                  <option value="Zone Operator">Zone Operator</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Assigned Zone / Dept
                </label>
                <input
                  type="text"
                  value={editZoneDept}
                  onChange={(e) => setEditZoneDept(e.target.value)}
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Broadcast Emergency Notice Modal */}
      {broadcastOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">Broadcast Citizen Notice</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!noticeTitle.trim() || !noticeMessage.trim()) return;
                broadcastNotice({
                  title: noticeTitle.trim(),
                  message: noticeMessage.trim(),
                  severity: noticeSeverity,
                  targetZone: noticeZone,
                });
                setNoticeTitle('');
                setNoticeMessage('');
                setBroadcastOpen(false);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Notice Title
                </label>
                <input
                  type="text"
                  required
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="e.g. Emergency Water Line Shutoff — Sector 18"
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Severity
                  </label>
                  <select
                    value={noticeSeverity}
                    onChange={(e) => setNoticeSeverity(e.target.value as 'Urgent' | 'Advisory')}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  >
                    <option value="Urgent">Urgent</option>
                    <option value="Advisory">Advisory</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Target Zone
                  </label>
                  <select
                    value={noticeZone}
                    onChange={(e) => setNoticeZone(e.target.value)}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  >
                    <option>All Zones</option>
                    <option>Zone A - Central Business</option>
                    <option>Zone B - Residential West</option>
                    <option>Zone C - Industrial East</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Broadcast Message
                </label>
                <textarea
                  rows={3}
                  required
                  value={noticeMessage}
                  onChange={(e) => setNoticeMessage(e.target.value)}
                  placeholder="Enter alert details visible immediately on Citizen Dashboard..."
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBroadcastOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Publish Broadcast
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Configure SLA Thresholds Modal */}
      {slaModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">Configure Category SLA Thresholds</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateSlaThresholds(draftThresholds);
                setSlaModalOpen(false);
              }}
              className="space-y-3"
            >
              <div className="divide-y divide-outline-variant border border-outline-variant rounded-xl overflow-hidden">
                {draftThresholds.map((row, idx) => (
                  <div
                    key={row.category}
                    className="p-3 flex flex-wrap items-center justify-between gap-3 bg-surface-container-low/50"
                  >
                    <div>
                      <div className="text-xs font-semibold text-on-surface">{row.category}</div>
                      <div className="text-[11px] text-on-surface-variant">{row.department}</div>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      <label className="flex items-center gap-1.5">
                        <span className="text-on-surface-variant">Target (h):</span>
                        <input
                          type="number"
                          min={2}
                          max={120}
                          value={row.targetHours}
                          onChange={(e) => {
                            const val = Math.max(2, Number(e.target.value) || 2);
                            setDraftThresholds((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, targetHours: val } : item
                              )
                            );
                          }}
                          className="w-16 rounded-lg border border-outline-variant bg-surface px-2 py-1 text-xs tabular-nums"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span className="text-on-surface-variant">Alert (h):</span>
                        <input
                          type="number"
                          min={1}
                          max={48}
                          value={row.escalationHours}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            setDraftThresholds((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, escalationHours: val } : item
                              )
                            );
                          }}
                          className="w-16 rounded-lg border border-outline-variant bg-surface px-2 py-1 text-xs tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSlaModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Save Thresholds
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Language Settings Modal */}
      {langModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-language-title"
        >
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="admin-language-title" className="text-lg font-display font-semibold">
                  {t('chooseLanguage')}
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {languages.length} {t('languagesAvailable')}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setLangModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-high cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[60vh] overflow-y-auto pr-1">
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
                    className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                      active
                        ? 'bg-secondary-container border-primary text-on-secondary-container shadow-xs'
                        : 'bg-surface-container-low border-outline-variant hover:bg-surface-container-high text-on-surface'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{lang.nativeLabel}</div>
                      <div className="text-[11px] opacity-75 truncate">{lang.label}</div>
                    </div>
                    {active && (
                      <span className="material-symbols-outlined text-primary text-lg shrink-0">
                        check_circle
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setLangModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
