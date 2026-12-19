import {
  backendUnavailableResponse,
  getBackendBase,
} from "@/lib/server/backend";

const ALLOWED_FIRST_SEGMENTS = new Set([
  "admin",
  "auth",
  "config",
  "files",
  "payments",
  "trips",
  "vehicle-types",
  "public",
]);

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const ENCODED_TRAVERSAL_RE = /%(?:2e|2f|5c)/i;

type Context = { params: Promise<{ path?: string[] }> };

function validateProxyPath(
  rawPathname: string,
  segments: string[],
): Response | null {
  if (
    !segments.length ||
    CONTROL_CHAR_RE.test(rawPathname) ||
    ENCODED_TRAVERSAL_RE.test(rawPathname) ||
    rawPathname.includes("..") ||
    rawPathname.includes("\\")
  ) {
    return Response.json(
      { code: "INVALID_PATH", message: "Invalid API path." },
      { status: 400 },
    );
  }

  for (const segment of segments) {
    if (
      !segment ||
      segment === "." ||
      segment === ".." ||
      segment.includes("..") ||
      segment.includes("/") ||
      segment.includes("\\") ||
      CONTROL_CHAR_RE.test(segment) ||
      ENCODED_TRAVERSAL_RE.test(segment)
    ) {
      return Response.json(
        { code: "INVALID_PATH", message: "Invalid API path." },
        { status: 400 },
      );
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return Response.json(
        { code: "INVALID_PATH", message: "Invalid API path." },
        { status: 400 },
      );
    }
    if (
      !decoded ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("..") ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      CONTROL_CHAR_RE.test(decoded) ||
      ENCODED_TRAVERSAL_RE.test(decoded)
    ) {
      return Response.json(
        { code: "INVALID_PATH", message: "Invalid API path." },
        { status: 400 },
      );
    }
  }

  if (!ALLOWED_FIRST_SEGMENTS.has(segments[0])) {
    return Response.json(
      { code: "PATH_NOT_ALLOWED", message: "API route is not permitted." },
      { status: 403 },
    );
  }

  return null;
}

async function route(request: Request, context: Context) {
  const { path = [] } = await context.params;
  const requestUrl = new URL(request.url);
  const pathError = validateProxyPath(requestUrl.pathname, path);
  if (pathError) return pathError;

  const encodedPath = path
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const targetUrl = `${getBackendBase()}/api/v1/${encodedPath}${requestUrl.search}`;

  const headers = new Headers(request.headers);
  headers.delete("host");
  // Never leak BFF HttpOnly session cookies to the generic upstream API proxy.
  headers.delete("cookie");

  const init: RequestInit = {
    method: request.method,
    headers,
  };

  if (!["GET", "HEAD"].includes(request.method)) {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const text = await request.text();
      if (text) init.body = text;
    } else {
      init.body = await request.blob();
    }
  }

  try {
    const backendResponse = await fetch(targetUrl, init);
    const responseHeaders = new Headers(backendResponse.headers);
    responseHeaders.delete("content-encoding");
    // fetch may decompress the body, so the upstream byte count is no longer valid.
    responseHeaders.delete("content-length");

    const noBody =
      backendResponse.status === 204 || backendResponse.status === 304;
    return new Response(noBody ? null : backendResponse.body, {
      status: backendResponse.status,
      statusText: backendResponse.statusText,
      headers: responseHeaders,
    });
  } catch {
    return backendUnavailableResponse();
  }
}

export {
  route as GET,
  route as POST,
  route as PATCH,
  route as PUT,
  route as DELETE,
  route as OPTIONS,
};
