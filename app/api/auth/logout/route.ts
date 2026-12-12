import {
  clearRefreshCookie,
  forwardClientMetaHeaders,
  getBackendBase,
  verifySameOrigin,
} from "@/lib/server/backend";

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const authHeader = request.headers.get("authorization");
  const body = await request.text().catch(() => "");

  if (authHeader) {
    try {
      await fetch(`${getBackendBase()}/api/v1/auth/logout`, {
        method: "POST",
        headers: forwardClientMetaHeaders(request),
        body: body || JSON.stringify({ all_sessions: false }),
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      // Best-effort upstream revocation; always clear the HttpOnly refresh cookie.
    }
  }

  return new Response(null, {
    status: 204,
    headers: {
      "Cache-Control": "no-store",
      "Set-Cookie": clearRefreshCookie(request),
    },
  });
}
