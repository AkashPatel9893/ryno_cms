import { RequestError } from "@/lib/cms/error";

const STORAGE_KEY_TOKEN = "ryno_admin_access_token";
const STORAGE_KEY_REFRESH = "ryno_admin_refresh_token";

export function getAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(STORAGE_KEY_TOKEN);
}

export function setAdminSession(accessToken: string, refreshToken?: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY_TOKEN, accessToken);
  if (refreshToken) localStorage.setItem(STORAGE_KEY_REFRESH, refreshToken);
  else localStorage.removeItem(STORAGE_KEY_REFRESH);
}

export function clearAdminSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(STORAGE_KEY_TOKEN);
  localStorage.removeItem(STORAGE_KEY_REFRESH);
  window.dispatchEvent(new Event("ryno:admin_session_cleared"));
}

function readError(err: { message?: string; code?: string; detail?: unknown }) {
  const detail =
    err.detail && typeof err.detail === "object"
      ? (err.detail as { message?: string; code?: string })
      : null;
  return {
    message:
      err.message ||
      detail?.message ||
      (typeof err.detail === "string" ? err.detail : ""),
    code: err.code || detail?.code || "",
  };
}

const LOGIN_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "Wrong email or password.",
  ACCOUNT_LOCKED: "Too many wrong tries. The account is locked for 15 minutes.",
  LOGIN_RATE_LIMITED: "Too many sign-in attempts. Please wait a few minutes.",
};

const PASSWORD_MESSAGES: Record<string, string> = {
  PASSWORD_TOO_SHORT: "Use at least 10 characters.",
  PASSWORD_TOO_LONG: "That password is too long.",
  PASSWORD_SAME_AS_EMAIL: "The password can't be your email.",
  PASSWORD_TOO_COMMON: "That password is too common. Choose another.",
  PASSWORD_UNCHANGED:
    "The new password must be different from the current one.",
  CURRENT_PASSWORD_INCORRECT: "The current password is wrong.",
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
      device: { device_uuid: "cms-web-client", platform: "WEB" },
    }),
  });
  if (!res.ok) {
    const { message, code } = readError(await res.json().catch(() => ({})));
    throw new RequestError(
      LOGIN_MESSAGES[code] || message || "Sign in failed.",
      code || "LOGIN_FAILED",
    );
  }
  const body = storeTokens(await res.json());
  return { mustChangePassword: Boolean(body.must_change_password) };
}

/** Changes the signed-in admin's password; other sessions are signed out and new tokens returned. */
export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const res = await fetch("/api/v1/auth/admin/change-password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getAdminToken() ?? ""}`,
    },
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword,
    }),
  });
  if (!res.ok) {
    const { message, code } = readError(await res.json().catch(() => ({})));
    throw new RequestError(
      PASSWORD_MESSAGES[code] || message || "Could not change the password.",
      code || "PASSWORD_CHANGE_FAILED",
    );
  }
  const data = await res.json().catch(() => null);
  if (data && (data.access_token || data.data?.access_token)) storeTokens(data);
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
