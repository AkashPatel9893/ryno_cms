import {
  backendUnavailableResponse,
  buildRefreshCookie,
  clearRefreshCookie,
  forwardClientMetaHeaders,
  getBackendBase,
  readRefreshCookie,
  stripRefreshToken,
  verifySameOrigin,
} from "@/lib/server/backend";

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const refreshToken = readRefreshCookie(request);
  if (!refreshToken) {
    return Response.json(
      { code: "NO_SESSION", message: "No active session." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const headers = forwardClientMetaHeaders(request);
    // Refresh relies solely on the HttpOnly refresh cookie, never a stale Authorization header.
    headers.delete("Authorization");
    const upstream = await fetch(`${getBackendBase()}/api/v1/auth/refresh`, {
      method: "POST",
      headers,
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });

    const data: unknown = await upstream.json().catch(() => ({}));
    if (upstream.status === 401 || upstream.status === 403) {
      return Response.json(data, {
        status: upstream.status,
        headers: {
          "Cache-Control": "no-store",
          "Set-Cookie": clearRefreshCookie(request),
        },
      });
    }
    if (!upstream.ok) {
      return Response.json(data, {
        status: upstream.status,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const { sanitized, refreshToken: rotated } = stripRefreshToken(data);
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    if (rotated) {
      responseHeaders.append(
        "Set-Cookie",
        buildRefreshCookie(request, rotated),
      );
    }
    return Response.json(sanitized, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return backendUnavailableResponse();
  }
}
