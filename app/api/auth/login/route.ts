import {
  backendUnavailableResponse,
  buildRefreshCookie,
  clearRefreshCookie,
  forwardClientMetaHeaders,
  getBackendBase,
  stripRefreshToken,
  verifySameOrigin,
} from "@/lib/server/backend";

export async function POST(request: Request) {
  const csrfError = verifySameOrigin(request);
  if (csrfError) return csrfError;

  const body = await request.text();
  try {
    const upstream = await fetch(
      `${getBackendBase()}/api/v1/auth/admin/login`,
      {
        method: "POST",
        headers: forwardClientMetaHeaders(request),
        body,
        cache: "no-store",
      },
    );

    const data: unknown = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return Response.json(data, {
        status: upstream.status,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const { sanitized, refreshToken, mustChangePassword } =
      stripRefreshToken(data);
    const headers = new Headers({ "Cache-Control": "no-store" });
    if (mustChangePassword || !refreshToken) {
      headers.append("Set-Cookie", clearRefreshCookie(request));
    } else {
      headers.append("Set-Cookie", buildRefreshCookie(request, refreshToken));
    }

    return Response.json(sanitized, { status: upstream.status, headers });
  } catch {
    return backendUnavailableResponse();
  }
}
