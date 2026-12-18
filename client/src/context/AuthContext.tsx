import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ApiClientError, authApi } from "../lib/api";
import type { AuthUser } from "../types/api";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  error: string | null;
  justLoggedOut: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [justLoggedOut, setJustLoggedOut] = useState(false);

  const refreshSession = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      const currentUser = await authApi.me();
      setUser(currentUser);
      setStatus("authenticated");
      setJustLoggedOut(false);
    } catch (err) {
      setUser(null);
      setStatus("unauthenticated");
      if (err instanceof ApiClientError && err.status !== 401) {
        setError(err.message);
      }
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    const signedInUser = await authApi.login(email, password);
    setUser(signedInUser);
    setStatus("authenticated");
    setJustLoggedOut(false);
    return signedInUser;
  }, []);

  const logout = useCallback(async () => {
    setJustLoggedOut(true);
    try {
      await authApi.logout();
    } finally {
      setUser(null);
      setStatus("unauthenticated");
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      error,
      justLoggedOut,
      login,
      logout,
      refreshSession,
    }),
    [user, status, error, justLoggedOut, login, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }
  return ctx;
}
