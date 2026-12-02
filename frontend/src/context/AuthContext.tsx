"use client";

import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiClient, setInMemoryCsrfToken } from "@/lib/apiClient";

export interface AuthenticatedUser {
  id: string;
  fullName: string;
  email: string;
  role: "CUSTOMER" | "OWNER";
  emailVerified: boolean;
}

interface AuthContextValue {
  user: AuthenticatedUser | null;
  isLoading: boolean;
  refreshUser: () => Promise<AuthenticatedUser | null>;
  setUser: (user: AuthenticatedUser | null) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async (): Promise<AuthenticatedUser | null> => {
    try {
      const response = await apiClient.get<{
        success: boolean;
        user?: AuthenticatedUser;
      }>("/auth/me");
      const nextUser = response.user ?? null;
      setUser(nextUser);
      return nextUser;
    } catch {
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get<{ success: boolean; user?: AuthenticatedUser }>("/auth/me")
      .then((response) => {
        if (!cancelled) {
          setUser(response.user ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.post("/auth/logout");
    } catch {
      // Session may already be expired/revoked; always clear local auth state safely.
    } finally {
      setUser(null);
      setInMemoryCsrfToken(null, "customer");
    }
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await apiClient.post("/auth/logout-all");
    } catch {
      // Ensure client auth state is cleared cleanly even if session expired remotely.
    } finally {
      setUser(null);
      setInMemoryCsrfToken(null, "customer");
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        refreshUser,
        setUser,
        logout,
        logoutAll,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return ctx;
}
