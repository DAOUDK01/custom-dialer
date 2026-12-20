"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { refreshSession, session } from "@/lib/api-client";
import { loginRequest, logoutRequest } from "./api";
import type { SessionUser } from "./types";

type AuthState =
  | { status: "loading"; user: null }
  | { status: "authenticated"; user: SessionUser }
  | { status: "anonymous"; user: null };

interface AuthContextValue {
  state: AuthState;
  login: (email: string, password: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
  /** Replaces the cached user after the server returns a fresh copy. */
  setUser: (user: SessionUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: "loading", user: null });

  // On page load, the httpOnly refresh cookie (if any) restores the session.
  useEffect(() => {
    let cancelled = false;
    refreshSession<SessionUser>()
      .then((res) => {
        if (cancelled) return;
        setState(res ? { status: "authenticated", user: res.user } : { status: "anonymous", user: null });
      })
      .catch(() => {
        // API unreachable: treat as signed out; the login page shows the error on submit.
        if (!cancelled) setState({ status: "anonymous", user: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // A request needed auth and the session could not be renewed.
  useEffect(() => {
    session.onExpired(() => {
      setState((prev) => {
        if (prev.status === "authenticated") toast.info("Your session has ended. Please sign in again.");
        return { status: "anonymous", user: null };
      });
      queryClient.clear();
    });
    return () => session.onExpired(null);
  }, [queryClient]);

  const login = useCallback(async (email: string, password: string) => {
    const user = await loginRequest(email, password);
    setState({ status: "authenticated", user });
    return user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      queryClient.clear(); // no cached data survives into the next user's session
      setState({ status: "anonymous", user: null });
    }
  }, [queryClient]);

  const setUser = useCallback((user: SessionUser) => setState({ status: "authenticated", user }), []);

  const value = useMemo(() => ({ state, login, logout, setUser }), [state, login, logout, setUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** The signed-in user; only for components rendered inside the (app) layout. */
export function useCurrentUser(): SessionUser {
  const { state } = useAuth();
  if (state.status !== "authenticated") throw new Error("useCurrentUser outside an authenticated area");
  return state.user;
}

export function homePathFor(user: Pick<SessionUser, "role">): string {
  return user.role === "ADMIN" ? "/admin" : "/dashboard";
}
