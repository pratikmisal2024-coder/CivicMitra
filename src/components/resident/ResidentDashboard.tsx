import React, { useMemo, useState } from 'react';
import { ASSETS } from '../../data/seedData';
import { useAuth } from '../../context/AuthContext';
import { useCivic } from '../../context/CivicContext';
import { TranslationKey, useLanguage } from '../../context/LanguageContext';
import { Complaint, IssueCategory } from '../../types/civic';
import { SafeImage, StatusLabel } from '../CommonUI';

const CATEGORY_CARDS: Array<{
  id: IssueCategory;
  labelKey: TranslationKey;
  icon: string;
}> = [
  { id: 'Water', labelKey: 'catWater', icon: 'water_drop' },
  { id: 'Roads', labelKey: 'catRoads', icon: 'add_road' },
  { id: 'Electricity', labelKey: 'catElectricity', icon: 'bolt' },
  { id: 'Cleanliness', labelKey: 'catCleanliness', icon: 'cleaning_services' },
];

export const ResidentDashboard: React.FC = () => {
  const { user: authUser } = useAuth();
  const { t, tCategory } = useLanguage();
  const {
    complaints,
    notices,
    dismissNotice,
    setResidentTab,
    setSelectedComplaintId,
    setPreselectedCategory,
    submitComplaint,
    pushToast,
  } = useCivic();

  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<IssueCategory | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllComplaints, setShowAllComplaints] = useState(false);
  const [quickReportOpen, setQuickReportOpen] = useState(false);
  const [detailModalComplaint, setDetailModalComplaint] = useState<Complaint | null>(null);

  // Quick Report Modal state
  const [quickCategory, setQuickCategory] = useState<IssueCategory>('Water');
  const [quickLocation, setQuickLocation] = useState('Sector 21, Urban Estate');
  const [quickDescription, setQuickDescription] = useState(
    'Water is continuously overflowing from the main supply valve since early morning.'
  );
  const [quickPhoto, setQuickPhoto] = useState<string | undefined>(undefined);

  const citizenComplaints = useMemo(() => {
    const myName = authUser?.fullName?.trim();
    return complaints.filter(
      (c) =>
        (myName ? c.submittedBy === myName : false) ||
        c.submittedBy === 'Rajesh Kumar' ||
        c.id.startsWith('#CM-8') ||
        c.relativeTime === 'Just now'
    );
  }, [complaints, authUser?.fullName]);

  const activeComplaints = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const base =
      showAllComplaints || q
        ? citizenComplaints
        : citizenComplaints.filter((c) => c.status !== 'Resolved');
    const byCat =
      selectedCategoryFilter === 'All'
        ? base
        : base.filter((c) => c.category === selectedCategoryFilter);
    if (!q) return byCat;

    const categoryLabelMap: Record<IssueCategory, string> = {
      Water: t('catWater'),
      Roads: t('catRoads'),
      Electricity: t('catElectricity'),
      Cleanliness: t('catCleanliness'),
      'Public Property': t('catPublicProperty'),
    };

    return byCat.filter((c) =>
      [
        c.id,
        c.title,
        c.description,
        c.category,
        categoryLabelMap[c.category] ?? '',
        c.department,
        c.location,
        c.zone,
        c.status,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [citizenComplaints, selectedCategoryFilter, showAllComplaints, searchQuery, t]);

  const activeCount = citizenComplaints.filter((c) => c.status !== 'Resolved').length;
  const resolvedCount = citizenComplaints.filter((c) => c.status === 'Resolved').length + 4;
  const activeNotices = notices.filter((n) => n.active);

  const handleQuickPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQuickPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickDescription.trim()) {
      pushToast('Description Required', 'Please describe the civic issue before submitting.', 'warning');
      return;
    }
    submitComplaint({
      category: quickCategory,
      location: quickLocation,
      description: quickDescription,
      evidenceImage: quickPhoto,
      submittedBy: authUser?.fullName || 'Citizen',
    });
    setQuickReportOpen(false);
    setQuickPhoto(undefined);
  };

  return (
    <div className="space-y-6">
      {/* Broadcast Notices Banner */}
      {activeNotices.length > 0 && (
        <div className="space-y-2">
          {activeNotices.map((notice) => (
            <div
              key={notice.id}
              className={`rounded-xl border px-4 py-3 flex items-start justify-between gap-3 ${
                notice.severity === 'Urgent'
                  ? 'bg-error-container/50 border-error/30 text-on-error-container'
                  : 'bg-secondary-container/50 border-secondary-fixed text-on-secondary-fixed'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined mt-0.5 text-lg">campaign</span>
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span>{notice.title}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-normal opacity-80">{notice.targetZone}</span>
                  </div>
                  <p className="text-xs mt-0.5 opacity-90">{notice.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissNotice(notice.id)}
                aria-label="Dismiss notice"
                className="p-1 rounded-lg hover:bg-black/5 shrink-0"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Responsive Desktop 2-Column Layout / Mobile Single-Column Flow */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Welcome Banner, Primary CTA & Categories */}
        <div className="lg:col-span-5 space-y-6">
          {/* Welcome Banner & Quick Stats */}
          <section className="bg-primary-container text-on-primary rounded-xl p-5 relative overflow-hidden shadow-sm">
            <div className="relative z-10">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <span className="text-[11px] font-medium text-inverse-primary tracking-wide">
                    {t('dashboard')}
                  </span>
                  <h2 className="text-[22px] leading-7 font-semibold font-display text-on-primary mt-1">
                    {t('hello')}, {authUser?.fullName || 'Citizen'}
                  </h2>
                </div>
                <span className="material-symbols-outlined text-inverse-primary text-3xl">
                  verified_user
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-white/15">
                <div className="bg-white/10 rounded-lg p-3">
                  <span className="text-[11px] text-inverse-primary block">
                    {t('activeComplaints')}
                  </span>
                  <p className="text-[22px] leading-7 font-semibold font-display text-on-primary mt-0.5 tabular-nums">
                    {activeCount}
                  </p>
                </div>
                <div className="bg-white/10 rounded-lg p-3">
                  <span className="text-[11px] text-inverse-primary block">
                    {t('resolvedIssues')}
                  </span>
                  <p className="text-[22px] leading-7 font-semibold font-display text-on-primary mt-0.5 tabular-nums">
                    {resolvedCount}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Prominent 'Report New Issue' Action Buttons */}
          <section className="space-y-2.5">
            <button
              type="button"
              onClick={() => setQuickReportOpen(true)}
              className="w-full bg-primary text-on-primary py-4 px-6 rounded-xl flex items-center justify-center gap-3 shadow-md hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer"
            >
              <span className="material-symbols-outlined text-2xl font-bold">add_circle</span>
              <span className="text-sm font-semibold">{t('reportNewIssue')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPreselectedCategory(null);
                setResidentTab('report');
              }}
              className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface py-2.5 px-4 rounded-xl text-xs font-medium hover:bg-surface-container-low transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">assignment</span>
              <span>{t('fullForm')}</span>
            </button>
          </section>

          {/* Civic Issue Categories */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-base font-semibold font-display text-on-surface">
                {t('categories')}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter('All')}
                className={`text-xs font-medium cursor-pointer ${
                  selectedCategoryFilter === 'All'
                    ? 'text-primary font-semibold'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                {selectedCategoryFilter === 'All' ? t('showingAll') : t('viewAll')}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2.5">
              {CATEGORY_CARDS.map((cat) => {
                const isSelected = selectedCategoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setSelectedCategoryFilter((prev) => (prev === cat.id ? 'All' : cat.id))
                    }
                    className={`flex flex-col items-center p-2.5 rounded-xl transition-all group cursor-pointer ${
                      isSelected
                        ? 'bg-secondary-container ring-1 ring-primary/30'
                        : 'bg-surface-container-low hover:bg-surface-container-high'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center mb-2 transition-transform group-hover:scale-105 ${
                        isSelected
                          ? 'bg-primary-container text-on-primary'
                          : 'bg-secondary-container text-on-secondary-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[20px]">{cat.icon}</span>
                    </div>
                    <span className="text-[11px] font-medium text-on-surface text-center leading-tight">
                      {t(cat.labelKey)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column: Active Complaints List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <div>
              <h3 className="text-lg font-semibold font-display text-on-surface">
                {showAllComplaints ? t('allCitizenComplaints') : t('activeComplaints')}
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {selectedCategoryFilter === 'All'
                  ? t('tapTicketHint')
                  : `${t('filteredBy')} ${tCategory(selectedCategoryFilter)}`}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-on-surface-variant tabular-nums">
                {activeComplaints.length} {showAllComplaints ? t('total') : t('pending')}
              </span>
              <button
                type="button"
                onClick={() => setShowAllComplaints((prev) => !prev)}
                className="text-xs font-medium px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant hover:bg-surface-container-low cursor-pointer"
              >
                {showAllComplaints ? t('activeOnly') : t('showResolved')}
              </button>
            </div>
          </div>

          {/* Live Complaint Search Bar */}
          <div className="relative">
            <span className="material-symbols-outlined text-[18px] text-outline absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              className="w-full pl-10 pr-10 py-2.5 bg-surface-container-lowest border border-outline-variant rounded-xl text-sm text-on-surface focus:outline-none focus:border-primary shadow-xs"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>

          {activeComplaints.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center space-y-3">
              <span className="material-symbols-outlined text-3xl text-on-surface-variant">
                {searchQuery ? 'search_off' : 'task_alt'}
              </span>
              <div>
                <h4 className="text-sm font-semibold text-on-surface">{t('noResults')}</h4>
                <p className="text-xs text-on-surface-variant mt-1">
                  Clear the search/filter or submit a new civic grievance.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                {(selectedCategoryFilter !== 'All' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategoryFilter('All');
                      setSearchQuery('');
                    }}
                    className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
                  >
                    {t('clearFilter')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (selectedCategoryFilter !== 'All') {
                      setPreselectedCategory(selectedCategoryFilter);
                    }
                    setResidentTab('report');
                  }}
                  className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-medium hover:opacity-90 cursor-pointer"
                >
                  {t('reportIssue')}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {activeComplaints.map((complaint) => {
                const latestActiveStep =
                  complaint.timeline.find((t) => t.state === 'active') ||
                  complaint.timeline[complaint.timeline.length - 1];

                return (
                  <div
                    key={complaint.id}
                    onClick={() => setDetailModalComplaint(complaint)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setDetailModalComplaint(complaint);
                      }
                    }}
                    className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 shadow-sm hover:border-primary transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <div className="flex justify-between items-start mb-2 gap-3">
                      <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                        <span className="font-mono font-bold text-on-surface tabular-nums">
                          {complaint.id}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{tCategory(complaint.category)}</span>
                      </div>
                      <StatusLabel status={complaint.status} compact />
                    </div>
                    <h4 className="text-base font-bold text-on-surface mb-1">{complaint.title}</h4>
                    <div className="flex items-center gap-1.5 text-on-surface-variant text-xs mb-3">
                      <span className="material-symbols-outlined text-[15px]">location_on</span>
                      <span>{complaint.location}</span>
                    </div>

                    {complaint.clarificationRequest && !complaint.clarificationRequest.citizenResponse && (
                      <div className="mb-3 px-3 py-2 rounded-lg bg-error-container/40 border border-error/25 text-xs text-on-error-container flex items-center gap-2">
                        <span className="material-symbols-outlined text-sm shrink-0">warning</span>
                        <span className="truncate">
                          Clarification requested by {complaint.clarificationRequest.officerName}
                        </span>
                      </div>
                    )}

                    {/* Timeline Preview */}
                    <div className="bg-surface-container-low p-3 rounded-lg flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-[16px] text-primary shrink-0">
                          {complaint.status === 'Resolved' ? 'verified' : 'engineering'}
                        </span>
                        <span className="text-on-surface font-medium truncate">
                          {latestActiveStep?.title.replace(/^\d+\.\s*/, '') || complaint.status}
                        </span>
                      </div>
                      <span className="text-on-surface-variant whitespace-nowrap shrink-0 tabular-nums">
                        {complaint.relativeTime}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Interactive Quick Report Modal (matches Stitch Resident Dashboard modal) */}
      {quickReportOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-report-title"
        >
          <div className="bg-surface-container-lowest w-full max-w-[430px] rounded-t-2xl sm:rounded-2xl p-6 max-h-[85vh] overflow-y-auto shadow-2xl border border-outline-variant">
            <div className="flex justify-between items-center mb-4">
              <h3 id="quick-report-title" className="text-lg font-semibold font-display text-on-surface">
                {t('reportNewIssue')}
              </h3>
              <button
                type="button"
                onClick={() => setQuickReportOpen(false)}
                aria-label={t('close')}
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface hover:bg-surface-container-high cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
            <form className="space-y-4" onSubmit={handleQuickSubmit}>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  {t('categoryLabel')}
                </label>
                <select
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value as IssueCategory)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-on-surface text-sm focus:border-primary focus:outline-none"
                >
                  <option value="Water">{t('catWater')}</option>
                  <option value="Roads">{t('catRoads')}</option>
                  <option value="Electricity">{t('catElectricity')}</option>
                  <option value="Cleanliness">{t('catCleanliness')}</option>
                  <option value="Public Property">{t('catPublicProperty')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  {t('locationLabel')}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={quickLocation}
                    onChange={(e) => setQuickLocation(e.target.value)}
                    placeholder={t('locationPlaceholder')}
                    className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 pl-10 text-on-surface text-sm focus:border-primary focus:outline-none"
                  />
                  <span className="material-symbols-outlined absolute left-3 top-3.5 text-on-surface-variant text-sm">
                    my_location
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  {t('descriptionLabel')}
                </label>
                <textarea
                  rows={3}
                  value={quickDescription}
                  onChange={(e) => setQuickDescription(e.target.value)}
                  placeholder={t('descriptionPlaceholder')}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-on-surface text-sm focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  {t('attachPhoto')}
                </label>
                <label className="block border-2 border-dashed border-outline-variant rounded-xl p-4 text-center hover:bg-surface-container-low transition-all cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleQuickPhotoUpload}
                    className="hidden"
                  />
                  {quickPhoto ? (
                    <div className="space-y-2">
                      <img
                        src={quickPhoto}
                        alt="Uploaded preview"
                        className="h-24 w-full object-cover rounded-lg"
                      />
                      <span className="text-xs text-on-tertiary-container font-medium block">
                        Photo attached · Tap to replace
                      </span>
                    </div>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-on-surface-variant mb-1">
                        photo_camera
                      </span>
                      <p className="text-xs text-on-surface-variant">{t('uploadPhotoProof')}</p>
                    </>
                  )}
                </label>
              </div>
              <button
                type="submit"
                className="w-full bg-primary text-on-primary py-3.5 rounded-xl text-sm font-semibold shadow-md hover:opacity-95 cursor-pointer"
              >
                {t('submitComplaint')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Interactive Complaint Detail Slide-Up Modal (matches Stitch Resident Dashboard detail modal) */}
      {detailModalComplaint && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-modal-title"
        >
          <div className="bg-surface-container-lowest w-full max-w-[430px] rounded-t-2xl sm:rounded-2xl p-6 max-h-[85vh] overflow-y-auto shadow-2xl border border-outline-variant">
            <div className="flex justify-between items-center mb-4">
              <div>
                <span className="text-xs font-mono font-bold text-primary">
                  {detailModalComplaint.id}
                </span>
                <h3
                  id="detail-modal-title"
                  className="text-lg font-semibold font-display text-on-surface"
                >
                  {t('complaintDetails')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalComplaint(null)}
                aria-label={t('close')}
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface hover:bg-surface-container-high cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
            <div className="space-y-4">
              <div className="bg-surface-container-low p-3.5 rounded-xl">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-medium text-on-surface-variant">
                    {t('currentStatus')}
                  </span>
                  <StatusLabel status={detailModalComplaint.status} compact />
                </div>
                <p className="text-sm font-bold text-on-surface">{detailModalComplaint.title}</p>
                <p className="text-xs text-on-surface-variant mt-1">
                  {detailModalComplaint.location}
                </p>
              </div>

              {detailModalComplaint.evidenceImage && (
                <div className="rounded-xl overflow-hidden border border-outline-variant h-36">
                  <SafeImage
                    src={detailModalComplaint.evidenceImage}
                    alt={detailModalComplaint.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              {/* Timeline Steps */}
              <div className="space-y-3 pl-3 border-l border-outline-variant ml-2">
                {detailModalComplaint.timeline.map((step) => (
                  <div key={step.step} className="relative pl-4">
                    <div
                      className={`absolute -left-[21px] top-1 w-3 h-3 rounded-full ${
                        step.state === 'completed' || step.state === 'active'
                          ? 'bg-primary'
                          : 'bg-outline-variant'
                      }`}
                    />
                    <p
                      className={`text-xs ${
                        step.state === 'pending'
                          ? 'font-medium text-on-surface-variant'
                          : 'font-bold text-on-surface'
                      }`}
                    >
                      {step.title.replace(/^\d+\.\s*/, '')}
                    </p>
                    <span className="text-[11px] text-on-surface-variant tabular-nums">
                      {step.timestamp}
                    </span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedComplaintId(detailModalComplaint.id);
                    setDetailModalComplaint(null);
                    setResidentTab('track');
                  }}
                  className="bg-primary text-on-primary py-3 rounded-xl text-xs font-semibold hover:opacity-95 cursor-pointer"
                >
                  {t('openFullTimeline')}
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModalComplaint(null)}
                  className="bg-surface-container text-on-surface py-3 rounded-xl text-xs font-semibold hover:bg-surface-container-high cursor-pointer"
                >
                  {t('close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
