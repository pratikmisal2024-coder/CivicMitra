import React, { useMemo, useState } from 'react';
import { ASSETS } from '../../data/seedData';
import { useCivic } from '../../context/CivicContext';
import { Complaint, IssueCategory } from '../../types/civic';
import { SafeImage, StatusLabel } from '../CommonUI';

const CATEGORY_CARDS: Array<{
  id: IssueCategory;
  label: string;
  icon: string;
}> = [
  { id: 'Water', label: 'Water', icon: 'water_drop' },
  { id: 'Roads', label: 'Roads', icon: 'add_road' },
  { id: 'Electricity', label: 'Electricity', icon: 'bolt' },
  { id: 'Cleanliness', label: 'Cleanliness', icon: 'cleaning_services' },
];

export const ResidentDashboard: React.FC = () => {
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
    return complaints.filter(
      (c) => c.submittedBy === 'Rajesh Kumar' || c.id.startsWith('#CM-8') || c.relativeTime === 'Just now'
    );
  }, [complaints]);

  const activeComplaints = useMemo(() => {
    const base = showAllComplaints
      ? citizenComplaints
      : citizenComplaints.filter((c) => c.status !== 'Resolved');
    if (selectedCategoryFilter === 'All') return base;
    return base.filter((c) => c.category === selectedCategoryFilter);
  }, [citizenComplaints, selectedCategoryFilter, showAllComplaints]);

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
                    Citizen Dashboard
                  </span>
                  <h2 className="text-[22px] leading-7 font-semibold font-display text-on-primary mt-1">
                    Hello, Rajesh Kumar
                  </h2>
                </div>
                <span className="material-symbols-outlined text-inverse-primary text-3xl">
                  verified_user
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-white/15">
                <div className="bg-white/10 rounded-lg p-3">
                  <span className="text-[11px] text-inverse-primary block">Active Complaints</span>
                  <p className="text-[22px] leading-7 font-semibold font-display text-on-primary mt-0.5 tabular-nums">
                    {activeCount}
                  </p>
                </div>
                <div className="bg-white/10 rounded-lg p-3">
                  <span className="text-[11px] text-inverse-primary block">Resolved Issues</span>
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
              <span className="text-sm font-semibold">Report New Issue</span>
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
              <span>Open Full 5-Step Grievance Form</span>
            </button>
          </section>

          {/* Civic Issue Categories */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
            <div className="flex justify-between items-center mb-3">
              <h3 className="text-base font-semibold font-display text-on-surface">Categories</h3>
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter('All')}
                className={`text-xs font-medium cursor-pointer ${
                  selectedCategoryFilter === 'All'
                    ? 'text-primary font-semibold'
                    : 'text-on-surface-variant hover:text-primary'
                }`}
              >
                {selectedCategoryFilter === 'All' ? 'Showing All' : 'View All'}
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
                      {cat.label}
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
                {showAllComplaints ? 'All Citizen Complaints' : 'Active Complaints'}
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {selectedCategoryFilter === 'All'
                  ? 'Tap any ticket to inspect progress or reply to officer queries.'
                  : `Filtered by ${selectedCategoryFilter}`}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-on-surface-variant tabular-nums">
                {activeComplaints.length} {showAllComplaints ? 'Total' : 'Pending'}
              </span>
              <button
                type="button"
                onClick={() => setShowAllComplaints((prev) => !prev)}
                className="text-xs font-medium px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant hover:bg-surface-container-low cursor-pointer"
              >
                {showAllComplaints ? 'Active Only' : 'Show Resolved'}
              </button>
            </div>
          </div>

          {activeComplaints.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center space-y-3">
              <span className="material-symbols-outlined text-3xl text-on-surface-variant">
                task_alt
              </span>
              <div>
                <h4 className="text-sm font-semibold text-on-surface">
                  No complaints match this filter
                </h4>
                <p className="text-xs text-on-surface-variant mt-1">
                  Clear the category filter or submit a new civic grievance.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                {selectedCategoryFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryFilter('All')}
                    className="px-4 py-2 rounded-lg border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
                  >
                    Clear Filter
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
                  Report Issue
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
                        <span>{complaint.category}</span>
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
                Report New Issue
              </h3>
              <button
                type="button"
                onClick={() => setQuickReportOpen(false)}
                aria-label="Close report modal"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface hover:bg-surface-container-high cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
            <form className="space-y-4" onSubmit={handleQuickSubmit}>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Category
                </label>
                <select
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value as IssueCategory)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-on-surface text-sm focus:border-primary focus:outline-none"
                >
                  <option value="Water">Water Supply &amp; Leakage</option>
                  <option value="Roads">Roads &amp; Potholes</option>
                  <option value="Electricity">Electricity &amp; Streetlights</option>
                  <option value="Cleanliness">Garbage &amp; Cleanliness</option>
                  <option value="Public Property">Public Property &amp; Parks</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Location
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={quickLocation}
                    onChange={(e) => setQuickLocation(e.target.value)}
                    placeholder="Enter landmark or auto-detect"
                    className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 pl-10 text-on-surface text-sm focus:border-primary focus:outline-none"
                  />
                  <span className="material-symbols-outlined absolute left-3 top-3.5 text-on-surface-variant text-sm">
                    my_location
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={quickDescription}
                  onChange={(e) => setQuickDescription(e.target.value)}
                  placeholder="Describe the issue in detail..."
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-on-surface text-sm focus:border-primary focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Attach Photo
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
                      <p className="text-xs text-on-surface-variant">Tap to upload photo proof</p>
                    </>
                  )}
                </label>
              </div>
              <button
                type="submit"
                className="w-full bg-primary text-on-primary py-3.5 rounded-xl text-sm font-semibold shadow-md hover:opacity-95 cursor-pointer"
              >
                Submit Complaint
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
                  Complaint Details
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalComplaint(null)}
                aria-label="Close complaint details"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface hover:bg-surface-container-high cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
            <div className="space-y-4">
              <div className="bg-surface-container-low p-3.5 rounded-xl">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs font-medium text-on-surface-variant">
                    Current Status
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
                  Open Full Timeline
                </button>
                <button
                  type="button"
                  onClick={() => setDetailModalComplaint(null)}
                  className="bg-surface-container text-on-surface py-3 rounded-xl text-xs font-semibold hover:bg-surface-container-high cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
