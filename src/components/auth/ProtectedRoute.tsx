import React, { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import type { UserRole } from '../../services/authApi';

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  redirectTo: string;
  onNavigate: (path: string, replace?: boolean) => void;
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  allowedRoles,
  redirectTo,
  onNavigate,
  children,
}) => {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      onNavigate(redirectTo, true);
    } else if (!allowedRoles.includes(user.role)) {
      const fallback = user.role === 'ADMIN' ? '/admin/dashboard' : '/citizen/dashboard';
      onNavigate(fallback, true);
    }
  }, [user, loading, allowedRoles, redirectTo, onNavigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3 p-6 text-on-surface-variant">
        <div className="w-8 h-8 rounded-full border-2 border-primary-container border-t-transparent animate-spin" />
        <p className="text-xs font-medium">Verifying your secure session…</p>
      </div>
    );
  }

  if (!user || !allowedRoles.includes(user.role)) {
    return null;
  }

  return <>{children}</>;
};
