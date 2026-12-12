import { RequestError } from "@/lib/cms/error";

const LEGACY_STORAGE_KEY_TOKEN = "ryno_admin_access_token";
const LEGACY_STORAGE_KEY_REFRESH = "ryno_admin_refresh_token";
const STORAGE_KEY_DEVICE = "ryno_cms_device_uuid";
const STORAGE_KEY_LOGOUT_SYNC = "ryno_cms_logout_at";

declare global {
  interface Window {
    __RYNO_TEST_TOKEN__?: string;
  }
}

/**
 * Strictly in-memory access token. Never persisted to localStorage or sessionStorage;
 * page reloads restore the session silently via the HttpOnly `ryno_admin_refresh_token` BFF cookie.
 */
let inMemoryAccessToken: string | null = null;

/**
 * In-memory only token held while a newly created or password-reset admin completes the forced
 * password change form. Never persisted to storage or cookie so a tab reload returns cleanly to Login.
 */
let tempAdminToken: string | null = null;

/** Incremented on every sign-out so an in-flight refresh can never resurrect a cleared session. */
let sessionEpoch = 0;

function purgeLegacyStorageTokens() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY_TOKEN);
    localStorage.removeItem(LEGACY_STORAGE_KEY_REFRESH);
  } catch {
    // Ignore storage access restrictions (e.g. strict privacy modes).
  }
}

function getOrCreateDeviceUuid(): string {
  if (typeof window === "undefined") return "cms-web-client";
  try {
    const existing = localStorage.getItem(STORAGE_KEY_DEVICE);
    if (existing) return existing;
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `cms-${crypto.randomUUID()}`
        : `cms-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(STORAGE_KEY_DEVICE, created);
    return created;
  } catch {
    return "cms-web-client";
  }
}

export function getAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  if (inMemoryAccessToken) return inMemoryAccessToken;
  if (
    typeof window.__RYNO_TEST_TOKEN__ === "string" &&
    window.__RYNO_TEST_TOKEN__.length > 0
  ) {
    return window.__RYNO_TEST_TOKEN__;
  }
  return null;
}

export function setAdminSession(accessToken: string) {
  tempAdminToken = null;
  inMemoryAccessToken = accessToken;
  purgeLegacyStorageTokens();
}

/** Clears in-memory tokens without broadcasting a cross-tab storage event (avoids loops). */
export function dropInMemorySession() {
  sessionEpoch += 1;
  tempAdminToken = null;
  inMemoryAccessToken = null;
  if (typeof window !== "undefined") {
    delete window.__RYNO_TEST_TOKEN__;
  }
  purgeLegacyStorageTokens();
}

export function clearAdminSession() {
  dropInMemorySession();
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY_LOGOUT_SYNC, String(Date.now()));
  } catch {
    // Best-effort cross-tab logout broadcast.
  }
  window.dispatchEvent(new Event("ryno:admin_session_cleared"));
}

/** Revokes the session on the backend via BFF (`POST /api/auth/logout`), clears HttpOnly cookie & in-memory token. */
export async function logoutAdmin(allSessions = false): Promise<void> {
  const token = tempAdminToken ?? getAdminToken();
  if (typeof window !== "undefined") {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({ all_sessions: allSessions }),
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      // Best-effort revocation; always clear client session even if network fails.
    }
  }
  clearAdminSession();
}

function readError(err: {
  message?: string;
  code?: string;
  details?: unknown;
  detail?: unknown;
}) {
  const detail =
    err.detail && typeof err.detail === "object"
      ? (err.detail as { message?: string; code?: string; details?: unknown })
      : null;
  return {
    message:
      err.message ||
      detail?.message ||
      (typeof err.detail === "string" ? err.detail : ""),
    code: err.code || detail?.code || "",
    details: err.details ?? detail?.details ?? null,
  };
}

function formatRetryWait(details: unknown): string | null {
  if (!details || typeof details !== "object") return null;
  const secs = Number(
    (details as Record<string, unknown>).retry_after_seconds ?? 0,
  );
  if (!Number.isFinite(secs) || secs <= 0) return null;
  const mins = Math.ceil(secs / 60);
  return mins === 1 ? "1 minute" : `${mins} minutes`;
}

const LOGIN_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "Wrong email or password.",
  ACCOUNT_LOCKED: "Too many wrong tries. The account is temporarily locked.",
  LOGIN_RATE_LIMITED: "Too many sign-in attempts. Please wait a few minutes.",
};

const PASSWORD_MESSAGES: Record<string, string> = {
  PASSWORD_TOO_SHORT: "Use at least 10 characters.",
  PASSWORD_TOO_LONG: "Use at most 128 characters.",
  PASSWORD_SAME_AS_EMAIL: "The password can't be your email.",
  PASSWORD_TOO_COMMON: "That password is too common. Choose another.",
  PASSWORD_UNCHANGED:
    "The new password must be different from the current one.",
  CURRENT_PASSWORD_INCORRECT: "The current password is wrong.",
  PASSWORD_NOT_SET: "This account does not have a password configured yet.",
};

function storeAccessToken(data: Record<string, unknown>) {
  const body = (data.data as Record<string, unknown> | undefined) ?? data;
  const token = body.access_token as string;
  if (typeof token === "string" && token.length > 0) {
    setAdminSession(token);
  }
  return body;
}

/** Email + password sign-in via BFF (`POST /api/auth/login`). Resolves with whether the password must be changed first. */
export async function loginWithPassword(
  email: string,
  password: string,
): Promise<{ mustChangePassword: boolean }> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      device: { device_uuid: getOrCreateDeviceUuid(), platform: "WEB" },
    }),
  });
  if (!res.ok) {
    const { message, code, details } = readError(
      await res.json().catch(() => ({})),
    );
    const wait = formatRetryWait(details);
    const mapped =
      code === "ACCOUNT_LOCKED" && wait
        ? `Too many wrong tries. Try again in ${wait}.`
        : code === "LOGIN_RATE_LIMITED" && wait
          ? `Too many sign-in attempts. Wait ${wait} and try again.`
          : LOGIN_MESSAGES[code];
    throw new RequestError(
      mapped || message || "Sign in failed.",
      code || "LOGIN_FAILED",
      details,
    );
  }
  const raw = (await res.json()) as Record<string, unknown>;
  const body = (raw.data as Record<string, unknown> | undefined) ?? raw;
  const mustChangePassword = Boolean(body.must_change_password);
  if (mustChangePassword) {
    // Keep restricted temporary token only in memory until password is changed.
    inMemoryAccessToken = null;
    tempAdminToken = String(body.access_token ?? "");
    return { mustChangePassword: true };
  }
  storeAccessToken(raw);
  return { mustChangePassword: false };
}

/** Changes the signed-in (or temporary-password) admin's password via BFF (`POST /api/auth/change-password`). */
export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const run = async (token: string | null) =>
    fetch("/api/auth/change-password", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token ?? ""}`,
      },
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });

  const initialToken = tempAdminToken ?? getAdminToken();
  let res = await run(initialToken);
  // If called from an active session with an expired access token, rotate once and retry.
  if (res.status === 401 && !tempAdminToken && initialToken) {
    const refreshed = await refreshAdminToken(initialToken);
    if (refreshed) res = await run(refreshed);
  }
  if (!res.ok) {
    const { message, code, details } = readError(
      await res.json().catch(() => ({})),
    );
    const wait = formatRetryWait(details);
    const mapped =
      code === "ACCOUNT_LOCKED" && wait
        ? `Account temporarily locked. Try again in ${wait}.`
        : PASSWORD_MESSAGES[code];
    throw new RequestError(
      mapped || message || "Could not change the password.",
      code || "PASSWORD_CHANGE_FAILED",
      details,
    );
  }
  const data = (await res.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const inner = (data?.data as Record<string, unknown> | undefined) ?? data;
  if (inner && typeof inner.access_token === "string") {
    storeAccessToken(data ?? {});
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("ryno:admin_token_refreshed"));
    }
  }
}

let refreshPromise: Promise<string | null> | null = null;

/**
 * Rotates the access token via the HttpOnly refresh cookie (`POST /api/auth/refresh`).
 * Pass `null` for `expiredToken` during initial cold-start session hydration.
 */
export async function refreshAdminToken(
  expiredToken: string | null,
): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (refreshPromise) return refreshPromise;
  const refresh = async (): Promise<string | null> => {
    const startEpoch = sessionEpoch;
    const current = getAdminToken();
    if (expiredToken !== null) {
      if (!current) return null;
      if (current !== expiredToken) return current;
    } else if (current) {
      return current;
    }

    let response: Response;
    try {
      response = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
    } catch {
      if (expiredToken === null) return null;
      throw new RequestError(
        "Could not renew the session. Please try again.",
        "SESSION_REFRESH_FAILED",
      );
    }

    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) {
      if (expiredToken === null) return null;
      throw new RequestError(
        "Could not renew the session. Please try again.",
        "SESSION_REFRESH_FAILED",
      );
    }

    const data = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const inner = (data?.data as Record<string, unknown> | undefined) ?? data;
    const access = inner?.access_token;
    if (typeof access !== "string" || !access) {
      if (expiredToken === null) return null;
      throw new RequestError(
        "Could not renew the session. Please try again.",
        "SESSION_REFRESH_FAILED",
      );
    }

    // Do not restore a session that was signed out or replaced while the request was in flight.
    if (
      sessionEpoch !== startEpoch ||
      (expiredToken !== null && getAdminToken() !== expiredToken)
    ) {
      return getAdminToken();
    }

    setAdminSession(access);
    window.dispatchEvent(new Event("ryno:admin_token_refreshed"));
    return access;
  };

  refreshPromise = (async () =>
    typeof navigator !== "undefined" && navigator.locks
      ? await navigator.locks.request("ryno-admin-session-refresh", refresh)
      : await refresh())().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

/**
 * Returns the active in-memory admin token, or silently hydrates one from the HttpOnly refresh cookie
 * (`POST /api/auth/refresh`) on fresh page loads. Never stores tokens in `localStorage`.
 */
export async function ensureAdminToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  purgeLegacyStorageTokens();
  const existing = getAdminToken();
  if (existing) return existing;
  return refreshAdminToken(null);
}

export const ADMIN_LOGOUT_SYNC_KEY = STORAGE_KEY_LOGOUT_SYNC;
