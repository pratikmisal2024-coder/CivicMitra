import React from 'react';

interface AuthLayoutProps {
  badgeLabel: string;
  badgeIcon: string;
  sideHeading: string;
  sideDescription: string;
  securityNote: string;
  highlights: Array<{ icon: string; title: string; description: string }>;
  variant?: 'citizen' | 'admin';
  children: React.ReactNode;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  badgeLabel,
  badgeIcon,
  sideHeading,
  sideDescription,
  securityNote,
  highlights,
  variant = 'citizen',
  children,
}) => {
  const isAdmin = variant === 'admin';

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col lg:flex-row">
      {/* Institutional Branding Sidebar */}
      <aside
        className={`lg:w-5/12 xl:w-[46%] ${
          isAdmin ? 'bg-[#0b1220]' : 'bg-primary-container'
        } text-on-primary p-8 lg:p-12 flex flex-col justify-between gap-10`}
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-tertiary-fixed">account_balance</span>
          </div>
          <div>
            <h1 className="font-display font-bold text-lg text-white leading-tight">CivicMitra</h1>
            <p className="text-xs text-inverse-primary">
              Municipal Grievance &amp; Public Oversight Platform
            </p>
          </div>
        </div>

        <div className="space-y-6 max-w-md">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-tertiary-fixed text-[11px] font-medium">
            <span className="material-symbols-outlined text-[14px]">{badgeIcon}</span>
            <span>{badgeLabel}</span>
          </span>

          <h2 className="font-display font-bold text-3xl lg:text-4xl text-white leading-tight">
            {sideHeading}
          </h2>

          <p className="text-sm text-inverse-primary leading-relaxed">{sideDescription}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 pt-2">
            {highlights.map((item) => (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-xl bg-white/5 border border-white/10 p-3.5"
              >
                <span className="material-symbols-outlined text-tertiary-fixed text-lg mt-0.5 shrink-0">
                  {item.icon}
                </span>
                <div>
                  <p className="text-xs font-semibold text-white">{item.title}</p>
                  <p className="text-[11px] text-inverse-primary mt-0.5 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-white/10 pt-4 flex items-start gap-2.5 text-[11px] text-inverse-primary/80">
          <span className="material-symbols-outlined text-[15px] text-tertiary-fixed shrink-0 mt-0.5">
            verified_user
          </span>
          <p>{securityNote}</p>
        </div>
      </aside>

      {/* Main Form Area */}
      <main className="flex-1 flex flex-col justify-center items-center p-6 sm:p-10">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
};
