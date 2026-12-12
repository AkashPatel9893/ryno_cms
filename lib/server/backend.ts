/**
 * Server-only helpers for Next.js Route Handlers (BFF auth & API proxy).
 * Never import this module from client components.
 */

export const REFRESH_COOKIE_NAME = "ryno_admin_refresh_token";
const REFRESH_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

/**
 * Resolves the upstream FastAPI base URL strictly on the server.
 * Falls back to local FastAPI dev address only when BACKEND_API_URL is unset
 * so no public server IP is ever hardcoded in source or client bundles.
 */
export function getBackendBase(): string {
  return (process.env.BACKEND_API_URL || "http://127.0.0.1:8000").replace(
    /\/+$/,
    "",
  );
}

/**
 * Enforces same-origin CSRF protection on state-changing BFF routes when Origin or Referer is present.
 * Returns a 403 Response if mismatched, or null if allowed.
 */
export function verifySameOrigin(request: Request): Response | null {
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  if (!origin && !referer) return null;

  const allowedHosts = new Set<string>();
  try {
    allowedHosts.add(new URL(request.url).host.toLowerCase());
  } catch {
    // Ignore malformed request URL; rely on Host headers below.
  }
  const hostHeader = request.headers.get("host")?.trim().toLowerCase();
  if (hostHeader) allowedHosts.add(hostHeader);
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedHost) allowedHosts.add(forwardedHost);

  const candidate = origin || referer || "";
  if (candidate === "null") {
    return Response.json(
      {
        code: "CSRF_ORIGIN_MISMATCH",
        message: "Cross-origin request blocked.",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const parsed = new URL(candidate);
    if (!allowedHosts.has(parsed.host.toLowerCase())) {
      return Response.json(
        {
          code: "CSRF_ORIGIN_MISMATCH",
          message: "Cross-origin request blocked.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
  } catch {
    return Response.json(
      { code: "CSRF_ORIGIN_MISMATCH", message: "Invalid request origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  return null;
}

function shouldSetSecureCookie(request: Request): boolean {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) return forwardedProto === "https";
  if (process.env.NODE_ENV === "production") {
    try {
      const url = new URL(request.url);
      if (
        url.protocol === "http:" &&
        (url.hostname === "localhost" || url.hostname === "127.0.0.1")
      ) {
        return false;
      }
    } catch {
      // Default to Secure in production.
    }
    return true;
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/** Serializes the HttpOnly, SameSite=Strict refresh-token cookie scoped to `/api/auth`. */
export function buildRefreshCookie(request: Request, token: string): string {
  const secure = shouldSetSecureCookie(request) ? "; Secure" : "";
  return `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=${REFRESH_COOKIE_MAX_AGE_SECONDS}${secure}`;
}

/** Serializes an expired Set-Cookie directive to clear the refresh-token cookie. */
export function clearRefreshCookie(request: Request): string {
  const secure = shouldSetSecureCookie(request) ? "; Secure" : "";
  return `${REFRESH_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/api/auth; Max-Age=0${secure}`;
}

/** Extracts the HttpOnly refresh token from the incoming request's Cookie header. */
export function readRefreshCookie(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name !== REFRESH_COOKIE_NAME) continue;
    const rawValue = part.slice(idx + 1).trim();
    if (!rawValue) return null;
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Extracts `refresh_token` from a FastAPI auth response payload (top-level or `{ data: ... }`)
 * and returns a sanitized copy that never exposes `refresh_token` to browser JavaScript.
 */
export function stripRefreshToken(payload: unknown): {
  sanitized: Record<string, unknown>;
  refreshToken: string | null;
  mustChangePassword: boolean;
} {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { sanitized: {}, refreshToken: null, mustChangePassword: false };
  }
  const source = payload as Record<string, unknown>;
  const sanitized: Record<string, unknown> = { ...source };
  let refreshToken: string | null = null;
  let mustChangePassword = Boolean(source.must_change_password);

  if (typeof sanitized.refresh_token === "string") {
    refreshToken = sanitized.refresh_token;
  }
  delete sanitized.refresh_token;

  if (
    sanitized.data &&
    typeof sanitized.data === "object" &&
    !Array.isArray(sanitized.data)
  ) {
    const inner = { ...(sanitized.data as Record<string, unknown>) };
    if (typeof inner.refresh_token === "string") {
      refreshToken = refreshToken ?? inner.refresh_token;
    }
    if ("must_change_password" in inner) {
      mustChangePassword = Boolean(inner.must_change_password);
    }
    delete inner.refresh_token;
    sanitized.data = inner;
  }

  return { sanitized, refreshToken, mustChangePassword };
}

/** Builds clean upstream headers for BFF auth calls (no raw browser cookies forwarded). */
export function forwardClientMetaHeaders(request: Request): Headers {
  const headers = new Headers({ "Content-Type": "application/json" });
  const ua = request.headers.get("user-agent");
  if (ua) headers.set("User-Agent", ua);
  const xff = request.headers.get("x-forwarded-for");
  if (xff) headers.set("X-Forwarded-For", xff);
  const auth = request.headers.get("authorization");
  if (auth) headers.set("Authorization", auth);
  return headers;
}

/** Standard non-leaking 503 response when the upstream backend is unreachable. */
export function backendUnavailableResponse(): Response {
  return Response.json(
    {
      message: "Service is temporarily unavailable. Please try again shortly.",
      code: "BACKEND_UNAVAILABLE",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
