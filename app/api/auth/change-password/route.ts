import {
  backendUnavailableResponse,
  buildRefreshCookie,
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
      `${getBackendBase()}/api/v1/auth/admin/change-password`,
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

    const { sanitized, refreshToken } = stripRefreshToken(data);
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    if (refreshToken) {
      responseHeaders.append(
        "Set-Cookie",
        buildRefreshCookie(request, refreshToken),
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
