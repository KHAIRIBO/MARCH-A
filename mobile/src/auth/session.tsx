import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, createApi, type Api } from "@/api/client";
import { apiUrl } from "@/config";

// The refresh token lives in the device's secure storage; the access token only in memory.
const refreshKey = "marcha.refresh";

export type User = { id: string; email: string; firstName: string | null; lastName: string | null; roles: string[] };
type Tokens = { accessToken: string; refreshToken: string; expiresAt: string };
export type SessionStatus = "loading" | "signedOut" | "signedIn" | "offline";

type Session = {
  status: SessionStatus;
  user: User | null;
  /** True right after signing in with the password (the app lock does not ask again). */
  signedInByPassword: boolean;
  api: Api;
  login(email: string, password: string): Promise<void>;
  register(input: { email: string; password: string; firstName: string; lastName: string }): Promise<{ confirmationRequired: boolean }>;
  logout(): Promise<void>;
  retry(): void;
};

const SessionContext = createContext<Session | null>(null);

/** Calls the API without a session (sign-in, refresh). */
/** The access token (memory only) and the refresh in progress. One session per app, so module scope is enough. */
const tokens: { access: string | null; refreshing: Promise<boolean> | null } = { access: null, refreshing: null };

const publicApi = createApi({ baseUrl: apiUrl, getAccess: () => null, refresh: async () => false, onLoggedOut: () => undefined });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [signedInByPassword, setSignedInByPassword] = useState(false);
  const [bootCount, setBootCount] = useState(0);

  const signOutLocally = useCallback(async () => {
    tokens.access = null;
    setUser(null);
    setStatus("signedOut");
    await SecureStore.deleteItemAsync(refreshKey).catch(() => undefined);
  }, []);

  const store = useCallback(async (next: Tokens) => {
    tokens.access = next.accessToken;
    await SecureStore.setItemAsync(refreshKey, next.refreshToken);
  }, []);

  /** One refresh at a time, even if several requests get 401 together. */
  const refresh = useCallback((): Promise<boolean> => {
    tokens.refreshing ??= (async () => {
      try {
        const refreshToken = await SecureStore.getItemAsync(refreshKey);
        if (!refreshToken) return false;
        await store(await publicApi.post<Tokens>("/api/auth/mobile/refresh", { refreshToken }));
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return false;
        throw error;
      } finally {
        tokens.refreshing = null;
      }
    })();
    return tokens.refreshing;
  }, [store]);

  const api = useMemo(() => createApi({
    baseUrl: apiUrl,
    getAccess: () => tokens.access,
    refresh: () => refresh().catch(() => false),
    onLoggedOut: () => { void signOutLocally(); },
  }), [refresh, signOutLocally]);

  // On start: resume the saved session, if any.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!(await refresh())) {
          if (!cancelled) await signOutLocally();
          return;
        }
        const me = await api.get<{ user: User }>("/api/auth/me");
        if (!cancelled) {
          setSignedInByPassword(false);
          setUser(me.user);
          setStatus("signedIn");
        }
      } catch {
        // No network: keep the saved session and offer to retry.
        if (!cancelled) setStatus("offline");
      }
    })();
    return () => { cancelled = true; };
  }, [api, refresh, signOutLocally, bootCount]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await publicApi.post<Tokens & { user: User }>("/api/auth/mobile/login", { email: email.trim(), password });
    await store(result);
    setSignedInByPassword(true);
    setUser(result.user);
    setStatus("signedIn");
  }, [store]);

  const register = useCallback(async (input: { email: string; password: string; firstName: string; lastName: string }) => {
    const result = await publicApi.post<{ confirmationRequired?: boolean }>("/api/auth/register", { ...input, email: input.email.trim() });
    if (result.confirmationRequired) return { confirmationRequired: true };
    await login(input.email, input.password);
    return { confirmationRequired: false };
  }, [login]);

  const logout = useCallback(async () => {
    await api.post("/api/auth/mobile/logout").catch(() => undefined);
    await signOutLocally();
  }, [api, signOutLocally]);

  const value = useMemo<Session>(() => ({
    status, user, signedInByPassword, api, login, register, logout, retry: () => { setStatus("loading"); setBootCount((count) => count + 1); },
  }), [status, user, signedInByPassword, api, login, register, logout]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside SessionProvider");
  return session;
}
