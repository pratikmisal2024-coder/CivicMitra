import React, { useEffect, useMemo, useState } from 'react';
import { ASSETS } from '../../data/seedData';
import { useCivic } from '../../context/CivicContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  Complaint,
  ComplaintStatus,
  IssueCategory,
  OperatorSection,
  PriorityLevel,
} from '../../types/civic';
import { PriorityLabel, SafeImage, StatusLabel } from '../CommonUI';

const PAGE_SIZE = 4;

export const OperatorConsole: React.FC = () => {
  const { t, tCategory, tStatus } = useLanguage();
  const {
    complaints,
    staff,
    auditLogs,
    operatorSection,
    setOperatorSection,
    submitComplaint,
    reassignComplaint,
    requestClarification,
    updateComplaintStatus,
    pushToast,
  } = useCivic();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All Statuses');
  const [categoryFilter, setCategoryFilter] = useState<string>('All Categories');
  const [breachOnly, setBreachOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string>('#CM-4089');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [notifOpen, setNotifOpen] = useState(false);

  // Action Modals
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState<Complaint | null>(null);
  const [clarifyTarget, setClarifyTarget] = useState<Complaint | null>(null);
  const [statusTarget, setStatusTarget] = useState<Complaint | null>(null);

  // Modal Form States
  const [manualTitle, setManualTitle] = useState('');
  const [manualCategory, setManualCategory] = useState<IssueCategory>('Roads');
  const [manualPriority, setManualPriority] = useState<PriorityLevel>('High');
  const [manualLocation, setManualLocation] = useState('Sector 18 Main Road');
  const [manualCitizen, setManualCitizen] = useState('Walk-in Citizen');
  const [manualDescription, setManualDescription] = useState('');

  const [reassignOfficer, setReassignOfficer] = useState('Officer R. Sharma');
  const [reassignCrew, setReassignCrew] = useState('Crew #4');
  const [clarifyMessage, setClarifyMessage] = useState('');
  const [nextStatus, setNextStatus] = useState<ComplaintStatus>('In Progress');
  const [statusNote, setStatusNote] = useState('');

  // Ensure a valid selectedId exists
  useEffect(() => {
    if (!complaints.some((c) => c.id === selectedId) && complaints.length > 0) {
      setSelectedId(complaints[0].id);
    }
  }, [complaints, selectedId]);

  const filteredComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (operatorSection === 'assigned' && c.assignedOfficer !== 'Officer R. Sharma') {
        return false;
      }
      if (breachOnly && !c.slaBreachingSoon) {
        return false;
      }
      if (statusFilter !== 'All Statuses' && c.status !== statusFilter) {
        return false;
      }
      if (categoryFilter !== 'All Categories' && c.category !== categoryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          c.id.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.location.toLowerCase().includes(q) ||
          c.submittedBy.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [complaints, operatorSection, breachOnly, statusFilter, categoryFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredComplaints.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedComplaints = filteredComplaints.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const selectedComplaint =
    complaints.find((c) => c.id === selectedId) || paginatedComplaints[0] || complaints[0];

  // Dynamic KPIs
  const activeQueueCount = complaints.filter((c) => c.status !== 'Resolved').length;
  const pendingAssignmentCount = complaints.filter((c) => c.status === 'Submitted').length;
  const slaBreachingCount = complaints.filter(
    (c) => c.slaBreachingSoon && c.status !== 'Resolved'
  ).length;
  const resolvedCount = complaints.filter((c) => c.status === 'Resolved').length;

  const handleExportCsv = () => {
    const header = ['Reference ID', 'Title', 'Category', 'Status', 'Priority', 'Location', 'Officer', 'SLA'];
    const rows = filteredComplaints.map((c) => [
      c.id,
      `"${c.title.replace(/"/g, '""')}"`,
      c.category,
      c.status,
      c.priority,
      `"${c.location.replace(/"/g, '""')}"`,
      `"${c.assignedOfficer}"`,
      c.slaRemainingLabel,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'civicmitra-operator-queue.csv';
    link.click();
    URL.revokeObjectURL(url);
    pushToast('CSV Exported', `Downloaded ${filteredComplaints.length} queue records.`, 'success');
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualDescription.trim()) {
      pushToast('Description Required', 'Please enter grievance details.', 'warning');
      return;
    }
    const created = submitComplaint({
      category: manualCategory,
      title: manualTitle,
      description: manualDescription,
      location: manualLocation,
      priority: manualPriority,
      submittedBy: manualCitizen,
    });
    setSelectedId(created.id);
    setDrawerOpen(true);
    setManualEntryOpen(false);
    setManualTitle('');
    setManualDescription('');
  };

  const openStatusModal = (complaint: Complaint) => {
    setStatusTarget(complaint);
    setNextStatus(
      complaint.status === 'Submitted'
        ? 'Assigned'
        : complaint.status === 'Assigned'
        ? 'In Progress'
        : 'Resolved'
    );
    setStatusNote('');
  };

  const openReassignModal = (complaint: Complaint) => {
    setReassignTarget(complaint);
    setReassignOfficer(
      complaint.assignedOfficer && complaint.assignedOfficer !== 'Unassigned'
        ? complaint.assignedOfficer
        : staff[0]?.name || 'Officer R. Sharma'
    );
    setReassignCrew(complaint.assignedCrew || 'Crew #4');
  };

  const openClarifyModal = (complaint: Complaint) => {
    setClarifyTarget(complaint);
    setClarifyMessage('');
  };

  const sidebarItems: Array<{ id: OperatorSection; label: string; icon: string }> = [
    { id: 'dashboard', label: t('dashboard'), icon: 'dashboard' },
    { id: 'queue', label: t('queue'), icon: 'list_alt' },
    { id: 'assigned', label: t('assignedToMe'), icon: 'assignment_ind' },
    { id: 'reports', label: t('reports'), icon: 'bar_chart' },
    { id: 'audit', label: t('auditLogs'), icon: 'history' },
  ];

  return (
    <div className="min-h-[calc(100vh-2.75rem)] flex flex-col bg-background">
      {/* Top App Bar */}
      <header className="bg-surface border-b border-outline-variant flex justify-between items-center w-full px-4 lg:px-6 h-16 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <span className="text-xl lg:text-2xl font-display font-bold text-primary whitespace-nowrap">
            CivicMitra
          </span>
          <span className="hidden sm:inline-block text-xs font-medium text-on-surface-variant border-l border-outline-variant pl-3">
            {t('operatorQueue')}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-all relative cursor-pointer"
            >
              <span className="material-symbols-outlined">notifications</span>
              {slaBreachingCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-error rounded-full" />
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-surface-container-lowest border border-outline-variant rounded-xl shadow-xl p-3 z-50 space-y-2">
                <div className="flex items-center justify-between border-b border-outline-variant pb-2">
                  <span className="text-xs font-semibold">SLA Escalation Alerts</span>
                  <span className="text-[11px] text-error font-medium tabular-nums">
                    {slaBreachingCount} urgent
                  </span>
                </div>
                {complaints
                  .filter((c) => c.slaBreachingSoon && c.status !== 'Resolved')
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(c.id);
                        setDrawerOpen(true);
                        setNotifOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-lg bg-error-container/30 hover:bg-error-container/50 cursor-pointer"
                    >
                      <div className="flex justify-between text-xs font-semibold text-on-error-container">
                        <span className="font-mono">{c.id}</span>
                        <span className="tabular-nums">{c.slaRemainingLabel}</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant truncate mt-0.5">
                        {c.title}
                      </p>
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 pl-3 border-l border-outline-variant">
            <div className="w-9 h-9 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center font-bold text-xs shrink-0">
              OP
            </div>
            <div className="hidden md:block leading-tight">
              <p className="text-xs font-semibold text-on-surface">Officer R. Sharma</p>
              <p className="text-[11px] text-on-surface-variant">Zone 4 Administrator</p>
            </div>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Sidebar Navigation */}
        <aside className="w-64 bg-surface-container-low border-r border-outline-variant hidden md:flex flex-col justify-between p-4 shrink-0">
          <nav className="flex flex-col gap-1" aria-label="Operator Navigation">
            {sidebarItems.map((item) => {
              const active = operatorSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOperatorSection(item.id);
                    setCurrentPage(1);
                  }}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all cursor-pointer text-left ${
                    active
                      ? 'bg-secondary-container text-on-secondary-container font-semibold'
                      : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface font-medium'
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
          </nav>

          <div className="bg-surface-container p-4 rounded-xl border border-outline-variant space-y-1.5">
            <p className="text-[11px] font-medium text-on-surface-variant">Zone 4 Shift Desk</p>
            <p className="text-xs font-semibold text-on-surface tabular-nums">
              {activeQueueCount} Active · {pendingAssignmentCount} Unassigned
            </p>
            <p className="text-[11px] text-on-surface-variant">
              Standard SLA monitoring active across 5 departments.
            </p>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 p-4 lg:p-6 flex flex-col gap-6 pb-20 md:pb-8 min-w-0">
          {/* Page Header & Action Buttons */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h1 className="text-2xl lg:text-[28px] lg:leading-9 font-display font-bold text-on-background">
                {operatorSection === 'assigned'
                  ? t('assignedToMe')
                  : operatorSection === 'reports'
                  ? t('reports')
                  : operatorSection === 'audit'
                  ? t('auditLogs')
                  : t('operatorHeading')}
              </h1>
              <p className="text-sm text-on-surface-variant mt-0.5">{t('operatorSubtitle')}</p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleExportCsv}
                className="bg-surface border border-outline-variant px-3.5 py-2 rounded-xl text-xs font-medium text-on-surface hover:bg-surface-container-high flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">download</span>
                <span>{t('exportCsv')}</span>
              </button>
              <button
                type="button"
                onClick={() => setManualEntryOpen(true)}
                className="bg-primary text-on-primary px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-90 flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
                <span>{t('newManualEntry')}</span>
              </button>
            </div>
          </div>

          {/* Metrics Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('totalActiveQueue')}
                </span>
                <span className="material-symbols-outlined text-primary p-2 bg-secondary-container rounded-lg text-[20px]">
                  inbox
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {activeQueueCount}
                </h3>
                <p className="text-xs text-on-surface-variant mt-1">
                  Live across all municipal zones
                </p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('pendingAssignment')}
                </span>
                <span className="material-symbols-outlined text-amber-700 p-2 bg-amber-100 rounded-lg text-[20px]">
                  pending_actions
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {pendingAssignmentCount}
                </h3>
                <p className="text-xs text-amber-700 mt-1">Requires immediate triage</p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('slaBreachingSoon')}
                </span>
                <span className="material-symbols-outlined text-error p-2 bg-error-container rounded-lg text-[20px]">
                  timer
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {slaBreachingCount}
                </h3>
                <p className="text-xs text-error mt-1">Action required within 2h</p>
              </div>
            </div>

            <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant flex flex-col justify-between">
              <div className="flex justify-between items-start">
                <span className="text-xs font-medium text-on-surface-variant">
                  {t('resolvedToday')}
                </span>
                <span className="material-symbols-outlined text-emerald-700 p-2 bg-emerald-100 rounded-lg text-[20px]">
                  task_alt
                </span>
              </div>
              <div className="mt-4">
                <h3 className="text-[28px] leading-9 font-display font-bold text-on-surface tabular-nums">
                  {resolvedCount}
                </h3>
                <p className="text-xs text-emerald-700 mt-1">94% within standard SLA</p>
              </div>
            </div>
          </div>

          {operatorSection === 'audit' ? (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
              <div className="p-4 border-b border-outline-variant flex items-center justify-between">
                <h2 className="text-base font-display font-semibold">Recent Operator Audit Trail</h2>
                <span className="text-xs text-on-surface-variant tabular-nums">
                  {auditLogs.length} events
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse font-mono text-xs">
                  <thead>
                    <tr className="bg-surface-container-low text-on-surface-variant border-b border-outline-variant font-sans">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Target Entity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {auditLogs.slice(0, 12).map((log) => (
                      <tr key={log.id} className="hover:bg-surface-container-low">
                        <td className="py-3 px-4 text-outline tabular-nums">{log.timestamp}</td>
                        <td className="py-3 px-4 font-sans font-medium">{log.actor}</td>
                        <td className="py-3 px-4 text-secondary font-semibold">{log.actionType}</td>
                        <td className="py-3 px-4 font-sans">{log.targetEntity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : operatorSection === 'reports' ? (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-5 space-y-4">
              <h2 className="text-lg font-display font-semibold">Category Queue Breakdown</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(['Roads', 'Water', 'Cleanliness', 'Electricity', 'Public Property'] as IssueCategory[]).map(
                  (cat) => {
                    const items = complaints.filter((c) => c.category === cat);
                    const open = items.filter((c) => c.status !== 'Resolved').length;
                    const resolved = items.filter((c) => c.status === 'Resolved').length;
                    return (
                      <div
                        key={cat}
                        className="p-4 rounded-xl bg-surface-container-low border border-outline-variant space-y-2"
                      >
                        <div className="flex justify-between items-center">
                          <span className="text-sm font-semibold text-on-surface">{cat}</span>
                          <span className="text-xs font-mono text-on-surface-variant tabular-nums">
                            {items.length} total
                          </span>
                        </div>
                        <div className="text-xs text-on-surface-variant flex justify-between tabular-nums">
                          <span>Open: {open}</span>
                          <span>Resolved: {resolved}</span>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Filter & Search Bar */}
              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  <div className="relative flex-1 min-w-[220px]">
                    <span className="material-symbols-outlined absolute left-3 top-2.5 text-on-surface-variant text-[20px]">
                      search
                    </span>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder={t('operatorSearchPlaceholder')}
                      className="w-full pl-10 pr-4 py-2 bg-surface border border-outline-variant rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="bg-surface border border-outline-variant px-3 py-2 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary"
                  >
                    <option value="All Statuses">{t('allStatuses')}</option>
                    <option value="Submitted">{tStatus('Submitted')}</option>
                    <option value="Assigned">{tStatus('Assigned')}</option>
                    <option value="In Progress">{tStatus('In Progress')}</option>
                    <option value="Resolved">{tStatus('Resolved')}</option>
                  </select>
                  <select
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="bg-surface border border-outline-variant px-3 py-2 rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary"
                  >
                    <option value="All Categories">{t('allCategories')}</option>
                    <option value="Roads">{tCategory('Roads')}</option>
                    <option value="Water">{tCategory('Water')}</option>
                    <option value="Cleanliness">{tCategory('Cleanliness')}</option>
                    <option value="Electricity">{tCategory('Electricity')}</option>
                    <option value="Public Property">{tCategory('Public Property')}</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => setBreachOnly((prev) => !prev)}
                    className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                      breachOnly
                        ? 'bg-error-container text-on-error-container border-error/30'
                        : 'bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container-high'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">tune</span>
                    <span>{t('urgentSlaOnly')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('All Statuses');
                      setCategoryFilter('All Categories');
                      setBreachOnly(false);
                      setCurrentPage(1);
                      pushToast('Queue Refreshed', 'Filters cleared and queue synchronized.', 'info');
                    }}
                    title="Reset & Refresh Queue"
                    className="p-2 bg-surface border border-outline-variant rounded-xl text-on-surface-variant hover:bg-surface-container-high transition-all cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">refresh</span>
                  </button>
                </div>
              </div>

              {/* Comprehensive Data Table & Split View Layout */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                {/* Table Section */}
                <div
                  className={`${
                    drawerOpen ? 'lg:col-span-2' : 'lg:col-span-3'
                  } bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden flex flex-col`}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                          <th className="p-4">{t('referenceAndSubject')}</th>
                          <th className="p-4">{t('categoryLabel')}</th>
                          <th className="p-4">{t('statusLabel')}</th>
                          <th className="p-4">{t('priorityLabel')}</th>
                          <th className="p-4">{t('slaTimer')}</th>
                          <th className="p-4 text-right">{t('actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant text-sm">
                        {paginatedComplaints.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-8 text-center text-on-surface-variant">
                              <p className="font-medium text-on-surface">
                                No grievances match the selected filters
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery('');
                                  setStatusFilter('All Statuses');
                                  setCategoryFilter('All Categories');
                                  setBreachOnly(false);
                                }}
                                className="mt-3 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                              >
                                Clear All Filters
                              </button>
                            </td>
                          </tr>
                        ) : (
                          paginatedComplaints.map((c) => {
                            const isSelected = selectedComplaint?.id === c.id && drawerOpen;
                            return (
                              <tr
                                key={c.id}
                                onClick={() => {
                                  setSelectedId(c.id);
                                  setDrawerOpen(true);
                                }}
                                className={`transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-secondary-container/30 hover:bg-secondary-container/40'
                                    : 'hover:bg-surface-container-high/50'
                                }`}
                              >
                                <td className="p-4">
                                  <div className="font-mono font-bold text-on-surface tabular-nums">
                                    {c.id}
                                  </div>
                                  <div className="text-xs text-on-surface-variant truncate max-w-[210px] mt-0.5">
                                    {c.title}
                                  </div>
                                  <div className="text-[11px] text-secondary mt-0.5 flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[12px]">
                                      location_on
                                    </span>
                                    <span className="truncate max-w-[190px]">{c.location}</span>
                                  </div>
                                </td>
                                <td className="p-4 text-xs text-on-surface whitespace-nowrap">
                                  {tCategory(c.category)}
                                </td>
                                <td className="p-4">
                                  <StatusLabel status={c.status} compact />
                                </td>
                                <td className="p-4">
                                  <PriorityLabel priority={c.priority} />
                                </td>
                                <td className="p-4 whitespace-nowrap">
                                  <div
                                    className={`text-xs font-medium flex items-center gap-1 tabular-nums ${
                                      c.status === 'Resolved'
                                        ? 'text-emerald-700'
                                        : c.slaBreachingSoon
                                        ? 'text-error'
                                        : 'text-on-surface-variant'
                                    }`}
                                  >
                                    <span className="material-symbols-outlined text-[15px]">
                                      {c.status === 'Resolved' ? 'check_circle' : 'timer'}
                                    </span>
                                    <span>{c.slaRemainingLabel}</span>
                                  </div>
                                </td>
                                <td
                                  className="p-4 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center justify-end gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openReassignModal(c)}
                                      title="Assign"
                                      className="p-1.5 hover:bg-surface-container rounded-lg text-on-surface-variant cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined text-[18px]">
                                        person_add
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openStatusModal(c)}
                                      title="Update Status"
                                      className="p-1.5 hover:bg-surface-container rounded-lg text-on-surface-variant cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined text-[18px]">
                                        edit_note
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedId(c.id);
                                        setDrawerOpen(true);
                                      }}
                                      title="View Details"
                                      className="p-1.5 hover:bg-surface-container rounded-lg text-primary cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined text-[18px]">
                                        chevron_right
                                      </span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination Footer */}
                  <div className="p-4 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3 bg-surface-container-low mt-auto">
                    <span className="text-xs text-on-surface-variant tabular-nums">
                      Showing {filteredComplaints.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}
                      –{Math.min(safePage * PAGE_SIZE, filteredComplaints.length)} of{' '}
                      {filteredComplaints.length} grievances
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1 bg-surface border border-outline-variant rounded-lg text-xs disabled:opacity-45 cursor-pointer"
                      >
                        {t('previous')}
                      </button>
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => setCurrentPage(pageNum)}
                          className={`px-3 py-1 rounded-lg text-xs tabular-nums cursor-pointer ${
                            safePage === pageNum
                              ? 'bg-primary text-on-primary font-semibold'
                              : 'bg-surface border border-outline-variant hover:bg-surface-container'
                          }`}
                        >
                          {pageNum}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        className="px-3 py-1 bg-surface border border-outline-variant rounded-lg text-xs disabled:opacity-45 cursor-pointer"
                      >
                        {t('next')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Split View Detail Drawer */}
                {drawerOpen && selectedComplaint && (
                  <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-4 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="flex justify-between items-start pb-4 border-b border-outline-variant">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-display font-bold font-mono text-on-surface">
                              {selectedComplaint.id}
                            </span>
                            <PriorityLabel priority={selectedComplaint.priority} />
                          </div>
                          <p className="text-xs text-on-surface-variant mt-1">
                            Submitted {selectedComplaint.relativeTime} by{' '}
                            {selectedComplaint.submittedBy}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDrawerOpen(false)}
                          title="Close Detail"
                          className="p-1.5 hover:bg-surface-container rounded-lg text-on-surface-variant cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[20px]">close</span>
                        </button>
                      </div>

                      {/* Complaint Image Evidence */}
                      <div className="rounded-xl overflow-hidden border border-outline-variant h-44 relative bg-surface-container-low">
                        <SafeImage
                          src={selectedComplaint.evidenceImage || ASSETS.potholeEvidence}
                          alt={`Evidence for ${selectedComplaint.id}`}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute bottom-2 left-2 bg-black/65 text-white px-2.5 py-1 rounded text-[11px] flex items-center gap-1 backdrop-blur-sm">
                          <span className="material-symbols-outlined text-[14px]">photo_camera</span>
                          <span>{t('attachedEvidence')}</span>
                        </div>
                      </div>

                      {/* Location Map Preview */}
                      <div className="rounded-xl overflow-hidden border border-outline-variant h-28 relative">
                        <SafeImage
                          src={selectedComplaint.mapImage || ASSETS.urbanMap}
                          alt={`Location map for ${selectedComplaint.location}`}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute bottom-2 left-2 bg-surface/95 text-on-surface px-2.5 py-1 rounded text-[11px] flex items-center gap-1 shadow-sm">
                          <span className="material-symbols-outlined text-[14px] text-error">
                            location_on
                          </span>
                          <span>{selectedComplaint.location}</span>
                        </div>
                      </div>

                      {/* Description & Details */}
                      <div>
                        <h4 className="text-xs font-semibold text-on-surface mb-1">
                          {t('grievanceDescription')}
                        </h4>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          {selectedComplaint.description}
                        </p>
                      </div>

                      {/* Lifecycle Timeline */}
                      <div className="pt-3 border-t border-outline-variant">
                        <h4 className="text-xs font-semibold text-on-surface mb-3">
                          {t('lifecycleTimeline')}
                        </h4>
                        <div className="flex flex-col gap-3">
                          {selectedComplaint.timeline.slice(0, 3).map((step) => (
                            <div key={step.step} className="flex items-start gap-2.5">
                              <div
                                className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold mt-0.5 shrink-0 ${
                                  step.state === 'completed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : step.state === 'active'
                                    ? 'bg-secondary-container text-on-secondary-container'
                                    : 'bg-surface-container text-on-surface-variant'
                                }`}
                              >
                                {step.state === 'completed' ? '✓' : step.step}
                              </div>
                              <div>
                                <p className="text-xs font-medium text-on-surface">
                                  {step.title.replace(/^\d+\.\s*/, '')}
                                </p>
                                <p className="text-[11px] text-on-surface-variant">
                                  {step.detail}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Quick Action Buttons Footer in Drawer */}
                    <div className="pt-4 border-t border-outline-variant flex flex-col gap-2">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => openReassignModal(selectedComplaint)}
                          className="bg-surface border border-outline-variant px-3 py-2.5 rounded-xl text-xs font-medium text-on-surface hover:bg-surface-container-high flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">person_add</span>
                          <span>{t('reassign')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openClarifyModal(selectedComplaint)}
                          className="bg-surface border border-outline-variant px-3 py-2.5 rounded-xl text-xs font-medium text-on-surface hover:bg-surface-container-high flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[16px]">chat</span>
                          <span>{t('requestInfo')}</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => openStatusModal(selectedComplaint)}
                        className="w-full bg-primary text-on-primary py-2.5 rounded-xl text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">update</span>
                        <span>{t('updateStatusClose')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav for Operator */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 flex justify-around items-center px-2 py-1.5 bg-surface-container-lowest border-t border-outline-variant shadow-lg">
        {sidebarItems.slice(0, 4).map((item) => {
          const active = operatorSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setOperatorSection(item.id)}
              className={`flex flex-col items-center justify-center rounded-xl px-3 py-1.5 min-h-[44px] cursor-pointer ${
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

      {/* New Manual Entry Modal */}
      {manualEntryOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-display font-semibold">Log Manual Grievance</h3>
              <button
                type="button"
                onClick={() => setManualEntryOpen(false)}
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="e.g. Broken hydrant valve at Sector 12"
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Category
                  </label>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value as IssueCategory)}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  >
                    <option value="Roads">Roads</option>
                    <option value="Water">Water</option>
                    <option value="Cleanliness">Cleanliness</option>
                    <option value="Electricity">Electricity</option>
                    <option value="Public Property">Public Property</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Priority
                  </label>
                  <select
                    value={manualPriority}
                    onChange={(e) => setManualPriority(e.target.value as PriorityLevel)}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Location
                  </label>
                  <input
                    type="text"
                    value={manualLocation}
                    onChange={(e) => setManualLocation(e.target.value)}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Reporter Name
                  </label>
                  <input
                    type="text"
                    value={manualCitizen}
                    onChange={(e) => setManualCitizen(e.target.value)}
                    className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Details
                </label>
                <textarea
                  rows={3}
                  required
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                  placeholder="Enter phone / helpline intake notes..."
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualEntryOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Create Ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reassign Modal */}
      {reassignTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-sm rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">
              Reassign {reassignTarget.id}
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reassignComplaint(reassignTarget.id, reassignOfficer, reassignCrew);
                setReassignTarget(null);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Municipal Officer
                </label>
                <select
                  value={reassignOfficer}
                  onChange={(e) => setReassignOfficer(e.target.value)}
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                >
                  {staff.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({s.zoneDept})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Field Crew Unit
                </label>
                <input
                  type="text"
                  value={reassignCrew}
                  onChange={(e) => setReassignCrew(e.target.value)}
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReassignTarget(null)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Confirm Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Request Info Modal */}
      {clarifyTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-sm rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">
              Request Citizen Clarification · {clarifyTarget.id}
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!clarifyMessage.trim()) return;
                requestClarification(clarifyTarget.id, 'Officer R. Sharma', clarifyMessage.trim());
                setClarifyTarget(null);
              }}
              className="space-y-3"
            >
              <textarea
                rows={3}
                required
                value={clarifyMessage}
                onChange={(e) => setClarifyMessage(e.target.value)}
                placeholder="Ask citizen for landmark, pole ID, or access window..."
                className="w-full rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClarifyTarget(null)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Send Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Status Modal */}
      {statusTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-surface-container-lowest w-full max-w-sm rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <h3 className="text-lg font-display font-semibold">
              Update Status · {statusTarget.id}
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateComplaintStatus(statusTarget.id, nextStatus, statusNote);
                setStatusTarget(null);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Workflow Stage
                </label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as ComplaintStatus)}
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low px-3 py-2 text-sm"
                >
                  <option value="Submitted">Submitted</option>
                  <option value="Assigned">Assigned</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved (Close SLA)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Resolution / Field Note
                </label>
                <textarea
                  rows={3}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Optional inspection note for timeline..."
                  className="w-full rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStatusTarget(null)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Save Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
