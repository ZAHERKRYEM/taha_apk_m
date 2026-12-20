import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AdminApi, ApiException } from './api';
import { AppUser, appUserToJson, hasAppAccess, parseAppUser, userCan } from './appModels';
import { clearOfflineCache } from './cache';
import { resetSyncState } from './sync';

const K_SERVER = 'taha_server_url';
const K_TOKEN = 'taha_token';
const K_USER = 'taha_user';
export const DEFAULT_SERVER_URL = 'https://taha-yas6.onrender.com';

interface AuthContextValue {
  ready: boolean;
  serverUrl: string;
  user: AppUser | null;
  api: AdminApi | null;
  isLoggedIn: boolean;
  can: (cap: string) => boolean;
  login: (server: string, username: string, password: string) => Promise<void>;
  refreshMe: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadCachedUser(): AppUser | null {
  try {
    const raw = window.localStorage.getItem(K_USER);
    if (!raw) return null;
    return parseAppUser(JSON.parse(raw) as Record<string, unknown>);
  } catch {
    return null;
  }
}

function saveUser(u: AppUser): void {
  try {
    window.localStorage.setItem(K_USER, JSON.stringify(appUserToJson(u)));
  } catch {
    // ignore
  }
}

function clearToken(): void {
  try {
    window.localStorage.removeItem(K_TOKEN);
    window.localStorage.removeItem(K_USER);
  } catch {
    // ignore
  }
  void clearOfflineCache();
  resetSyncState();
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [serverUrl, setServerUrl] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(K_SERVER)?.trim();
      return saved ? saved : DEFAULT_SERVER_URL;
    } catch {
      return DEFAULT_SERVER_URL;
    }
  });
  const [user, setUser] = useState<AppUser | null>(null);
  const apiRef = useRef<AdminApi | null>(null);
  const [apiState, setApiState] = useState<AdminApi | null>(null);

  const logout = useCallback(() => {
    apiRef.current = null;
    setApiState(null);
    setUser(null);
    clearToken();
  }, []);

  const makeApi = useCallback(
    (url: string, token: string | null) => {
      const api = new AdminApi(url, token);
      api.onUnauthorized = () => {
        window.queueMicrotask(() => {
          apiRef.current = null;
          setApiState(null);
          setUser(null);
          clearToken();
        });
      };
      return api;
    },
    [],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      let savedServer = DEFAULT_SERVER_URL;
      let token: string | null = null;
      try {
        savedServer = window.localStorage.getItem(K_SERVER)?.trim() || DEFAULT_SERVER_URL;
        token = window.localStorage.getItem(K_TOKEN);
      } catch {
        // ignore
      }
      if (!active) return;
      setServerUrl(savedServer);
      if (!token) {
        setReady(true);
        return;
      }

      const api = makeApi(savedServer, token);
      const cached = loadCachedUser();

      // Offline-first startup: if we have both a token and a valid cached user,
      // open the app IMMEDIATELY without blocking on the network.
      if (cached && hasAppAccess(cached)) {
        apiRef.current = api;
        setApiState(api);
        setUser(cached);
        setReady(true);

        // Silently verify session in background only when online
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          api
            .me()
            .then((me) => {
              if (!active) return;
              if (!hasAppAccess(me)) {
                apiRef.current = null;
                setApiState(null);
                setUser(null);
                clearToken();
              } else {
                setUser(me);
                saveUser(me);
              }
            })
            .catch((e) => {
              if (!active) return;
              if (e instanceof ApiException && e.unauthorized) {
                apiRef.current = null;
                setApiState(null);
                setUser(null);
                clearToken();
              }
              // Keep cached session on any offline / slow / 5xx error
            });
        }
        return;
      }

      // Rare fallback: token exists with no cached user profile yet
      try {
        const me = await api.me();
        if (!active) return;
        if (!hasAppAccess(me)) {
          clearToken();
        } else {
          apiRef.current = api;
          setApiState(api);
          setUser(me);
          saveUser(me);
        }
      } catch (e) {
        if (!active) return;
        if (e instanceof ApiException && e.unauthorized) {
          clearToken();
        }
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [makeApi]);

  const login = useCallback(
    async (server: string, username: string, password: string) => {
      const url = server.trim() || DEFAULT_SERVER_URL;
      const api = new AdminApi(url);
      const r = await api.login(username, password);
      if (!hasAppAccess(r.user)) {
        throw new ApiException(`حسابك (${r.user.roleLabel || 'غير مصرح'}) لا يملك صلاحيات لاستخدام التطبيق.`, 403);
      }
      api.token = r.token;
      api.onUnauthorized = () => {
        window.queueMicrotask(() => {
          apiRef.current = null;
          setApiState(null);
          setUser(null);
          clearToken();
        });
      };
      void clearOfflineCache();
      resetSyncState();
      apiRef.current = api;
      setServerUrl(url);
      setApiState(api);
      setUser(r.user);
      try {
        window.localStorage.setItem(K_SERVER, url);
        window.localStorage.setItem(K_TOKEN, r.token);
      } catch {
        // ignore
      }
      saveUser(r.user);
    },
    [],
  );

  const refreshMe = useCallback(async () => {
    const api = apiRef.current;
    if (!api) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      const me = await api.me();
      if (!hasAppAccess(me)) {
        logout();
        return;
      }
      setUser(me);
      saveUser(me);
    } catch {
      // keep existing capabilities if offline
    }
  }, [logout]);

  const can = useCallback((cap: string) => userCan(user, cap), [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      serverUrl,
      user,
      api: apiState,
      isLoggedIn: !!apiState && !!user,
      can,
      login,
      refreshMe,
      logout,
    }),
    [ready, serverUrl, user, apiState, can, login, refreshMe, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
