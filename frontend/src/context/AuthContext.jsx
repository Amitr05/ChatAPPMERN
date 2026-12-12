import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { api } from "../lib/api.js";

const AuthContext = createContext(null);
const STORAGE_KEY = "chatapp.auth";

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(session?.token));

  useEffect(() => {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  }, [session]);

  // Validate stored token on app boot
  useEffect(() => {
    if (!session?.token) {
      setLoading(false);
      return;
    }
    api("/api/auth/me", { token: session.token })
      .then((data) => {
        setSession((prev) => (prev ? { ...prev, user: data.user } : null));
      })
      .catch(() => {
        setSession(null);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await api("/api/auth/login", { method: "POST", body: { username, password } });
    setSession(data);
    return data;
  }, []);

  const register = useCallback(async (username, password) => {
    const data = await api("/api/auth/register", { method: "POST", body: { username, password } });
    setSession(data);
    return data;
  }, []);

  const logout = useCallback(() => setSession(null), []);

  const value = useMemo(
    () => ({ user: session?.user ?? null, token: session?.token ?? null, loading, login, register, logout }),
    [session, loading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
