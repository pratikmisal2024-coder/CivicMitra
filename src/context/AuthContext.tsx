import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ApiClientError,
  authApi,
  type AuthUser,
  type CitizenRegisterPayload,
} from '../services/authApi';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  sessionError: string | null;
  refreshSession: () => Promise<AuthUser | null>;
  loginAdmin: (payload: { email: string; password: string; rememberMe: boolean }) => Promise<AuthUser>;
  loginCitizen: (payload: {
    identifier: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<AuthUser>;
  registerCitizen: (payload: CitizenRegisterPayload) => Promise<{ user: AuthUser; message: string }>;
  logout: () => Promise<void>;
  updateProfile: (patch: { fullName?: string; mobileNumber?: string }) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const result = await authApi.getSession();
      setUser(result.user);
      setSessionError(null);
      return result.user;
    } catch (error) {
      setUser(null);
      if (error instanceof ApiClientError && error.status === 401) {
        setSessionError(null);
      } else if (error instanceof Error) {
        setSessionError(error.message);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const loginAdmin = useCallback(
    async (payload: { email: string; password: string; rememberMe: boolean }) => {
      const result = await authApi.loginAdmin(payload);
      setUser(result.user);
      setSessionError(null);
      return result.user;
    },
    []
  );

  const loginCitizen = useCallback(
    async (payload: { identifier: string; password: string; rememberMe: boolean }) => {
      const result = await authApi.loginCitizen(payload);
      setUser(result.user);
      setSessionError(null);
      return result.user;
    },
    []
  );

  const registerCitizen = useCallback(async (payload: CitizenRegisterPayload) => {
    return authApi.registerCitizen(payload);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (patch: { fullName?: string; mobileNumber?: string }) => {
    const result = await authApi.updateCitizenProfile(patch);
    setUser(result.user);
    return result.user;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sessionError,
        refreshSession,
        loginAdmin,
        loginCitizen,
        registerCitizen,
        logout,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
