import React, { useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useCivic } from '../../context/CivicContext';
import { useLanguage } from '../../context/LanguageContext';
import { SafeImage, StatusLabel } from '../CommonUI';

export const ComplaintTracking: React.FC = () => {
  const { user: authUser } = useAuth();
  const { t, tCategory, tDepartment } = useLanguage();
  const {
    complaints,
    selectedComplaintId,
    setSelectedComplaintId,
    respondClarification,
    markSatisfactory,
    setResidentTab,
    pushToast,
  } = useCivic();

  const [showContactCard, setShowContactCard] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [additionalInfoText, setAdditionalInfoText] = useState('');

  const citizenComplaints = useMemo(() => {
    const myName = authUser?.fullName?.trim();
    return complaints.filter(
      (c) =>
        (myName ? c.submittedBy === myName : false) ||
        c.submittedBy === 'Rajesh Kumar' ||
        c.id.startsWith('#CM-8') ||
        c.id === selectedComplaintId
    );
  }, [complaints, selectedComplaintId, authUser?.fullName]);

  const complaint =
    complaints.find((c) => c.id === selectedComplaintId) ||
    citizenComplaints[0] ||
    complaints[0];

  if (!complaint) {
    return (
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center">
        <p className="text-sm text-on-surface-variant">{t('noComplaintsToTrack')}</p>
        <button
          type="button"
          onClick={() => setResidentTab('report')}
          className="mt-4 px-4 py-2 bg-primary text-on-primary rounded-xl text-xs font-semibold cursor-pointer"
        >
          {t('reportFirstIssue')}
        </button>
      </div>
    );
  }

  const handleAdditionalInfoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!additionalInfoText.trim()) {
      pushToast('Input Required', 'Please enter details to send to the officer.', 'warning');
      return;
    }
    respondClarification(complaint.id, additionalInfoText.trim());
    setAdditionalInfoText('');
    setInfoModalOpen(false);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Ticket Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {citizenComplaints.slice(0, 6).map((item) => {
            const active = item.id === complaint.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedComplaintId(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary-container text-on-primary'
                    : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                {item.id}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setResidentTab('home')}
          className="text-xs font-medium text-on-surface-variant hover:text-primary flex items-center gap-1 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">arrow_back</span>
          <span>{t('dashboard')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Header, Dept Details, Clarification & Actions */}
        <div className="lg:col-span-5 space-y-5">
          {/* Complaint Header Card */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 space-y-4 shadow-sm">
            <div className="flex justify-between items-start gap-3">
              <div>
                <span className="text-[11px] font-medium text-on-surface-variant block">
                  {t('referenceId')}
                </span>
                <h1 className="font-display text-[22px] leading-7 font-semibold text-on-surface font-mono tabular-nums mt-0.5">
                  {complaint.id}
                </h1>
              </div>
              <StatusLabel status={complaint.status} />
            </div>

            <div className="border-t border-outline-variant pt-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
                <span>
                  {t('categoryLabel')}: {tCategory(complaint.category)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {t('submittedLabel')}: {complaint.submittedAt}
                </span>
              </div>
              <h2 className="text-base font-bold text-on-surface">{complaint.title}</h2>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                {complaint.description}
              </p>
              <div className="flex items-center gap-1.5 text-xs text-on-surface-variant pt-1">
                <span className="material-symbols-outlined text-sm">location_on</span>
                <span>{complaint.location}</span>
              </div>
            </div>

            {complaint.evidenceImage && (
              <div className="rounded-lg overflow-hidden border border-outline-variant h-40">
                <SafeImage
                  src={complaint.evidenceImage}
                  alt={complaint.title}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </section>

          {/* Department Details */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-surface-container flex items-center justify-center text-primary shrink-0">
                  <span className="material-symbols-outlined">apartment</span>
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-on-surface truncate">
                    {tDepartment(complaint.department)}
                  </h2>
                  <p className="text-xs text-on-surface-variant truncate">
                    {t('assignedOfficer')}: {complaint.assignedOfficer}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Call Department"
                onClick={() => setShowContactCard((prev) => !prev)}
                className="p-2.5 rounded-lg bg-secondary-container text-on-secondary-container hover:bg-secondary-fixed transition-all cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[20px]">call</span>
              </button>
            </div>

            {showContactCard && (
              <div className="bg-surface-container-low rounded-lg p-3 text-xs flex items-center justify-between border border-outline-variant">
                <div>
                  <p className="font-semibold text-on-surface">Direct Municipal Desk</p>
                  <p className="font-mono text-on-surface-variant mt-0.5 tabular-nums">
                    {complaint.officerPhone || '+91 11 2684 3910'} · Ext. 402
                  </p>
                </div>
                <span className="text-on-tertiary-container font-medium">Mon–Sat 8AM–8PM</span>
              </div>
            )}
          </section>

          {/* Clarification Request Banner */}
          {complaint.clarificationRequest && (
            <section className="bg-error-container/30 border border-error/30 rounded-xl p-4 space-y-2">
              <div className="flex items-start gap-3">
                <span className="material-symbols-outlined text-error mt-0.5">warning</span>
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-on-error-container">
                    {complaint.clarificationRequest.citizenResponse
                      ? t('clarificationSubmitted')
                      : t('clarificationRequested')}
                  </h4>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    {complaint.clarificationRequest.officerName} requested: &ldquo;
                    {complaint.clarificationRequest.message}&rdquo;
                  </p>
                  {complaint.clarificationRequest.citizenResponse && (
                    <div className="mt-2 p-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs text-on-surface">
                      <span className="font-semibold">{t('yourResponse')}: </span>
                      {complaint.clarificationRequest.citizenResponse}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Action Buttons */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setInfoModalOpen(true)}
              className="w-full bg-primary-container text-on-primary text-sm font-medium py-3 px-4 rounded-xl flex items-center justify-center gap-2 hover:opacity-95 transition-all shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">add_comment</span>
              <span>{t('provideAdditionalInfo')}</span>
            </button>
            <button
              type="button"
              disabled={complaint.status === 'Resolved'}
              onClick={() => markSatisfactory(complaint.id)}
              className={`w-full text-sm font-medium py-3 px-4 rounded-xl flex items-center justify-center gap-2 border transition-all ${
                complaint.status === 'Resolved'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-default'
                  : 'bg-surface-container-high text-on-surface hover:bg-surface-container-highest border-outline-variant cursor-pointer'
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">check_circle</span>
              <span>
                {complaint.status === 'Resolved' ? t('markedClosed') : t('markSatisfactory')}
              </span>
            </button>
          </div>
        </div>

        {/* Right Column: Vertical Resolution Timeline */}
        <div className="lg:col-span-7">
          <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-display text-lg font-semibold text-on-surface">
                {t('resolutionTimeline')}
              </h3>
              <span className="text-xs font-mono text-on-surface-variant tabular-nums">
                SLA: {complaint.slaRemainingLabel}
              </span>
            </div>

            <div className="relative pl-6 space-y-7 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-outline-variant">
              {complaint.timeline.map((step) => {
                const isCompleted = step.state === 'completed';
                const isActive = step.state === 'active';
                const isPending = step.state === 'pending';

                return (
                  <div
                    key={step.step}
                    className={`relative flex items-start gap-4 ${isPending ? 'opacity-55' : ''}`}
                  >
                    <div
                      className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-xs ${
                        isCompleted
                          ? 'bg-primary text-on-primary'
                          : isActive
                          ? 'bg-secondary-container text-on-secondary-container ring-4 ring-surface'
                          : 'bg-surface-variant text-on-surface-variant'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {isCompleted ? 'check' : isActive ? 'sync' : 'schedule'}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-on-surface">{step.title}</h4>
                      <p className="text-xs text-on-surface-variant leading-relaxed">
                        {step.detail}
                      </p>
                      <span
                        className={`text-xs block tabular-nums ${
                          isActive ? 'text-primary font-medium' : 'text-outline'
                        }`}
                      >
                        {step.timestamp}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Provide Additional Info Modal */}
      {infoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="additional-info-title"
        >
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl p-6 border border-outline-variant shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="additional-info-title" className="text-lg font-display font-semibold">
                {t('provideAdditionalInfo')}
              </h3>
              <button
                type="button"
                onClick={() => setInfoModalOpen(false)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
            <form onSubmit={handleAdditionalInfoSubmit} className="space-y-4">
              <p className="text-xs text-on-surface-variant">
                Add landmark specifics, pole/valve numbers, or site updates for{' '}
                <span className="font-mono font-semibold text-on-surface">{complaint.id}</span>.
              </p>
              <textarea
                rows={4}
                value={additionalInfoText}
                onChange={(e) => setAdditionalInfoText(e.target.value)}
                placeholder="e.g. Pole #SL-402 right opposite the Sector 21 Milk Booth."
                className="w-full rounded-xl border border-outline-variant bg-surface-container-low p-3 text-sm focus:border-primary focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInfoModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-medium hover:bg-surface-container-low cursor-pointer"
                >
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-primary-container text-on-primary text-xs font-semibold hover:opacity-95 cursor-pointer"
                >
                  {t('sendUpdate')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
