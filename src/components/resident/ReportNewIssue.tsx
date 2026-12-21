import React, { useEffect, useState } from 'react';
import { ASSETS } from '../../data/seedData';
import { useCivic } from '../../context/CivicContext';
import { IssueCategory } from '../../types/civic';
import { SafeImage } from '../CommonUI';

const CATEGORIES: Array<{ value: IssueCategory; icon: string; spanFull?: boolean }> = [
  { value: 'Water', icon: 'water_drop' },
  { value: 'Roads', icon: 'add_road' },
  { value: 'Electricity', icon: 'bolt' },
  { value: 'Cleanliness', icon: 'cleaning_services' },
  { value: 'Public Property', icon: 'apartment', spanFull: true },
];

export const ReportNewIssue: React.FC = () => {
  const {
    preselectedCategory,
    setPreselectedCategory,
    submitComplaint,
    setResidentTab,
    pushToast,
  } = useCivic();

  const [category, setCategory] = useState<IssueCategory>(preselectedCategory || 'Water');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('Sector 21, MG Road Junction');
  const [gpsStatus, setGpsStatus] = useState<string>('Pin Dropped at Current Region');
  const [detectingGps, setDetectingGps] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<Array<{ name: string; dataUrl: string }>>([]);

  useEffect(() => {
    if (preselectedCategory) {
      setCategory(preselectedCategory);
    }
  }, [preselectedCategory]);

  const handleAutoDetectGps = () => {
    setDetectingGps(true);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(4);
          const lng = pos.coords.longitude.toFixed(4);
          setLocation(`GPS ${lat}, ${lng} · Sector 21 Urban Estate`);
          setGpsStatus(`GPS Locked (${lat}, ${lng})`);
          setDetectingGps(false);
          pushToast('GPS Captured', `Coordinates locked at ${lat}, ${lng}.`, 'success');
        },
        () => {
          setLocation('Sector 21, MG Road Junction (28.6139, 77.2090)');
          setGpsStatus('Pin Dropped at Sector 21 Region');
          setDetectingGps(false);
          pushToast(
            'Regional Pin Set',
            'Browser location unavailable; pinned to Sector 21 municipal grid.',
            'info'
          );
        },
        { timeout: 3500 }
      );
    } else {
      setLocation('Sector 21, MG Road Junction (28.6139, 77.2090)');
      setGpsStatus('Pin Dropped at Sector 21 Region');
      setDetectingGps(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 3 - uploadedFiles.length);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setUploadedFiles((prev) =>
            prev.length < 3 ? [...prev, { name: file.name, dataUrl: reader.result as string }] : prev
          );
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      pushToast(
        'Description Required',
        'Please provide a short description of the civic grievance.',
        'warning'
      );
      return;
    }
    submitComplaint({
      category,
      title,
      description,
      location,
      evidenceImage: uploadedFiles[0]?.dataUrl,
    });
    setPreselectedCategory(null);
    setDescription('');
    setTitle('');
    setUploadedFiles([]);
    setResidentTab('track');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Screen Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-[22px] leading-7 font-semibold font-display text-on-surface">
            Report New Issue
          </h2>
          <p className="text-sm text-on-surface-variant">
            Submit municipal grievances securely and track resolution progress in real time.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setResidentTab('home')}
          className="self-start text-xs font-medium text-on-surface-variant hover:text-primary flex items-center gap-1 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">arrow_back</span>
          <span>Back to Dashboard</span>
        </button>
      </div>

      {/* 5-Step Form */}
      <form className="space-y-6" onSubmit={handleSubmit}>
        {/* Step 1: Category Selector */}
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-on-surface flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center text-xs font-semibold tabular-nums">
                1
              </span>
              <span>Select Category</span>
            </label>
            <span className="text-[11px] font-medium text-error">Required</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CATEGORIES.map((item) => {
              const checked = category === item.value;
              return (
                <label
                  key={item.value}
                  className={`cursor-pointer flex items-center gap-3 p-3 rounded-lg border transition-all ${
                    item.spanFull ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    checked
                      ? 'bg-secondary-container/40 border-primary text-on-surface font-medium'
                      : 'border-outline-variant hover:bg-surface-container-low text-on-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="category"
                    value={item.value}
                    checked={checked}
                    onChange={() => setCategory(item.value)}
                    className="text-primary focus:ring-primary"
                  />
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-secondary text-[20px]">
                      {item.icon}
                    </span>
                    <span className="text-sm">{item.value}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Step 2: Detailed Description */}
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <label
              htmlFor="issue-description"
              className="text-sm font-medium text-on-surface flex items-center gap-2"
            >
              <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center text-xs font-semibold tabular-nums">
                2
              </span>
              <span>Detailed Description</span>
            </label>
            <span className="text-[11px] font-mono text-on-surface-variant tabular-nums">
              {description.length} / 500
            </span>
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            placeholder="Short issue headline (optional, e.g. Broken main supply valve)"
            className="w-full rounded-lg border border-outline-variant bg-surface-container-low text-on-background p-3 text-sm focus:border-primary focus:outline-none"
          />
          <textarea
            id="issue-description"
            rows={4}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Provide clear context, landmark references, or severity of the issue..."
            className="w-full rounded-lg border border-outline-variant bg-surface-container-low text-on-background p-3 text-sm focus:border-primary focus:outline-none resize-none"
          />
        </div>

        {/* Step 3: Location Information */}
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <label className="text-sm font-medium text-on-surface flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center text-xs font-semibold tabular-nums">
                3
              </span>
              <span>Location Information</span>
            </label>
            <button
              type="button"
              onClick={handleAutoDetectGps}
              disabled={detectingGps}
              className="flex items-center gap-1.5 text-xs font-medium text-primary bg-secondary-container px-3 py-1.5 rounded-xl hover:bg-secondary-fixed transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className="material-symbols-outlined text-sm">my_location</span>
              <span>{detectingGps ? 'Detecting...' : 'Auto-Detect GPS'}</span>
            </button>
          </div>
          <div className="space-y-3">
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Enter street address, landmark or area..."
              className="w-full rounded-lg border border-outline-variant bg-surface-container-low text-on-background p-3 text-sm focus:border-primary focus:outline-none"
            />
            <div className="w-full h-36 rounded-lg border border-outline-variant relative overflow-hidden">
              <SafeImage
                src={ASSETS.urbanMap}
                alt="Municipal street map view showing pin location"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-primary-container/10 flex items-center justify-center p-2">
                <span className="bg-surface/95 px-3 py-1.5 rounded-full text-xs font-medium shadow-md text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm text-error">location_on</span>
                  <span>{gpsStatus}</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Step 4: Optional Photo / Evidence Upload */}
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-on-surface flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary flex items-center justify-center text-xs font-semibold tabular-nums">
                4
              </span>
              <span>Photo / Evidence (Optional)</span>
            </label>
            <span className="text-[11px] font-medium text-on-surface-variant tabular-nums">
              {uploadedFiles.length} / 3 files
            </span>
          </div>

          <label className="border-2 border-dashed border-outline-variant rounded-xl p-6 flex flex-col items-center justify-center cursor-pointer hover:bg-surface-container-low transition-all text-center group">
            <div className="w-12 h-12 rounded-full bg-secondary-container flex items-center justify-center text-on-secondary-container mb-2 group-hover:scale-105 transition-transform">
              <span className="material-symbols-outlined">add_a_photo</span>
            </div>
            <span className="text-sm font-medium text-on-surface">
              Tap to upload or drag &amp; drop
            </span>
            <span className="text-xs text-on-surface-variant mt-1">
              SVG, PNG, JPG up to 10MB
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="hidden"
              disabled={uploadedFiles.length >= 3}
            />
          </label>

          {uploadedFiles.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              {uploadedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="relative rounded-lg overflow-hidden border border-outline-variant h-24 bg-surface-container-low"
                >
                  <img
                    src={file.dataUrl}
                    alt={file.name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Remove ${file.name}`}
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-xs">close</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Step 5: Privacy Notice Reminder */}
        <div className="bg-secondary-container/40 border border-secondary-fixed rounded-xl p-4 flex items-start gap-3">
          <span className="material-symbols-outlined text-secondary mt-0.5">verified_user</span>
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-on-secondary-fixed">
              Privacy Notice Reminder
            </h4>
            <p className="text-xs text-on-secondary-fixed-variant leading-relaxed">
              Your personal contact details remain confidential with municipal authorities and are
              only used for official grievance verification updates.
            </p>
          </div>
        </div>

        {/* Submit Action */}
        <button
          type="submit"
          className="w-full bg-primary-container text-on-primary py-4 rounded-xl text-sm font-semibold shadow-md hover:opacity-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined">send</span>
          <span>Submit Complaint</span>
        </button>
      </form>
    </div>
  );
};
