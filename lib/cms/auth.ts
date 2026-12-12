import { RequestError } from "@/lib/cms/error";

const STORAGE_KEY_TOKEN = "ryno_admin_access_token";
const STORAGE_KEY_REFRESH = "ryno_admin_refresh_token";
const STORAGE_KEY_DEVICE = "ryno_cms_device_uuid";

/**
 * In-memory only token held while a newly created or password-reset admin completes the forced
 * password change form. Never persisted to localStorage so a tab reload returns cleanly to Login.
 */
let tempAdminToken: string | null = null;

function getOrCreateDeviceUuid(): string {
  if (typeof window === "undefined") return "cms-web-client";
  const existing = localStorage.getItem(STORAGE_KEY_DEVICE);
  if (existing) return existing;
  const created =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `cms-${crypto.randomUUID()}`
      : `cms-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  localStorage.setItem(STORAGE_KEY_DEVICE, created);
  return created;
}

export function getAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(STORAGE_KEY_TOKEN);
}

export function setAdminSession(accessToken: string, refreshToken?: string) {
  tempAdminToken = null;
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY_TOKEN, accessToken);
  if (refreshToken) localStorage.setItem(STORAGE_KEY_REFRESH, refreshToken);
  else localStorage.removeItem(STORAGE_KEY_REFRESH);
}

export function clearAdminSession() {
  tempAdminToken = null;
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEY_TOKEN);
  localStorage.removeItem(STORAGE_KEY_REFRESH);
  window.dispatchEvent(new Event("ryno:admin_session_cleared"));
}

/** Revokes the session on the backend (`POST /api/v1/auth/logout`), then clears local tokens. */
export async function logoutAdmin(allSessions = false): Promise<void> {
  const token = tempAdminToken ?? getAdminToken();
  if (token && typeof window !== "undefined") {
    try {
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ all_sessions: allSessions }),
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      // Best-effort revocation; always clear client tokens even if network fails.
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

function storeTokens(data: Record<string, unknown>) {
  const body = (data.data as Record<string, unknown> | undefined) ?? data;
  const token = body.access_token as string;
  const refreshToken = body.refresh_token as string | undefined;
  setAdminSession(token, refreshToken);
  return body;
}

/** Email + password sign-in. Resolves with whether the password must be changed first. */
export async function loginWithPassword(
  email: string,
  password: string,
): Promise<{ mustChangePassword: boolean }> {
  const res = await fetch("/api/v1/auth/admin/login", {
    method: "POST",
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
    tempAdminToken = String(body.access_token ?? "");
    return { mustChangePassword: true };
  }
  storeTokens(raw);
  return { mustChangePassword: false };
}

/** Changes the signed-in (or temporary-password) admin's password; returns fresh tokens. */
export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const run = async (token: string | null) =>
    fetch("/api/v1/auth/admin/change-password", {
      method: "POST",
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
  const data = await res.json().catch(() => null);
  if (data && (data.access_token || data.data?.access_token)) {
    storeTokens(data);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("ryno:admin_token_refreshed"));
    }
  }
}

let refreshPromise: Promise<string | null> | null = null;

export async function refreshAdminToken(
  expiredToken: string,
): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  const refresh = async () => {
    // Another request or tab may already have rotated the token while we waited.
    const current = getAdminToken();
    if (!current) return null;
    if (current !== expiredToken) return current;
    const refreshToken = localStorage.getItem(STORAGE_KEY_REFRESH);
    if (!refreshToken) return null;
    const response = await fetch("/api/v1/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok)
      throw new RequestError(
        "Could not renew the session. Please try again.",
        "SESSION_REFRESH_FAILED",
      );
    const data = await response.json();
    const access = data.access_token ?? data.data?.access_token;
    const rotated = data.refresh_token ?? data.data?.refresh_token;
    if (typeof access !== "string" || typeof rotated !== "string") {
      throw new RequestError(
        "Could not renew the session. Please try again.",
        "SESSION_REFRESH_FAILED",
      );
    }
    // Do not restore a session that was signed out or replaced while the request was in flight.
    if (
      getAdminToken() !== expiredToken ||
      localStorage.getItem(STORAGE_KEY_REFRESH) !== refreshToken
    )
      return getAdminToken();
    setAdminSession(access, rotated);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("ryno:admin_token_refreshed"));
    }
    return access as string;
  };
  refreshPromise = (async () =>
    navigator.locks
      ? await navigator.locks.request("ryno-admin-session-refresh", refresh)
      : await refresh())().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

/** The stored admin token, if any. Admins sign in with email and password (phone OTP is disabled). */
export async function ensureAdminToken(): Promise<string | null> {
  return getAdminToken();
}

export const ADMIN_TOKEN_STORAGE_KEY = STORAGE_KEY_TOKEN;
