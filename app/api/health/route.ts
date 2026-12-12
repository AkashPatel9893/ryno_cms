const backendBase = (
  process.env.BACKEND_API_URL || "https://54-252-167-25.sslip.io"
).replace(/\/+$/, "");

export async function GET() {
  try {
    const response = await fetch(`${backendBase}/health/ready`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const data: unknown = await response.json();
    if (typeof data !== "object" || data === null || !("status" in data))
      throw new Error("Invalid health response");
    const checks =
      "checks" in data &&
      typeof data.checks === "object" &&
      data.checks !== null
        ? (data.checks as Record<string, unknown>)
        : undefined;
    if (response.ok && data.status === "ok")
      return Response.json(
        { status: "healthy", checks },
        { headers: { "Cache-Control": "no-store" } },
      );
    if (response.status === 503 && data.status === "degraded")
      return Response.json(
        { status: "degraded", checks },
        { headers: { "Cache-Control": "no-store" } },
      );
    throw new Error("Unexpected health response");
  } catch {
    return Response.json(
      { status: "unavailable" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
