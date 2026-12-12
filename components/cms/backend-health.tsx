"use client";

import { motion } from "motion/react";

import { useQuery } from "@tanstack/react-query";
import { Spinner } from "@/components/ui/spinner";
import { Activity, RefreshCw } from "lucide-react";
import { Popover } from "radix-ui";

type HealthStatus = "healthy" | "degraded" | "unavailable";
type HealthResult = {
  status: HealthStatus;
  checks?: Record<string, string>;
};

async function getHealth(): Promise<HealthResult> {
  const response = await fetch("/api/health", {
    cache: "no-store",
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) return { status: "unavailable" };
  const data: unknown = await response.json();
  if (
    typeof data === "object" &&
    data !== null &&
    "status" in data &&
    (data.status === "healthy" ||
      data.status === "degraded" ||
      data.status === "unavailable")
  ) {
    const rawChecks =
      "checks" in data &&
      typeof data.checks === "object" &&
      data.checks !== null
        ? Object.fromEntries(
            Object.entries(data.checks as Record<string, unknown>).map(
              ([k, v]) => [k, String(v)],
            ),
          )
        : undefined;
    return { status: data.status, checks: rawChecks };
  }
  return { status: "unavailable" };
}

export function BackendHealth() {
  const health = useQuery({
    queryKey: ["backend-health"],
    queryFn: getHealth,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
  const status = health.isError ? "unavailable" : health.data?.status;
  const checks = health.data?.checks;
  const label = !status
    ? "Checking"
    : status === "healthy"
      ? "Healthy"
      : status === "degraded"
        ? "Degraded"
        : "Unavailable";
  const dot = !status
    ? "bg-[#a0a6a0]"
    : status === "healthy"
      ? "bg-[#268251]"
      : status === "degraded"
        ? "bg-[#d88a17]"
        : "bg-[#c53d2a]";

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Backend health: ${label}`}
          className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
        >
          <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
          {/* Phones show only the coloured dot (the label is in aria-label), so the top bar fits 375 px. */}
          <span className="hidden sm:inline">Backend {label}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          asChild
          align="end"
          sideOffset={10}
          collisionPadding={12}
          aria-label="Backend health"
          className="z-[100] w-[280px] max-w-[calc(100vw-24px)] rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-[var(--ink)] shadow-[0_16px_44px_#17181224,0_2px_8px_#1718120a] outline-none"
        >
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--muted)]">
                <Activity size={18} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-semibold">Backend health</h2>
                <p className="mt-1 text-xs text-[var(--muted)]" role="status">
                  {label}
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
              {status === "healthy"
                ? "Backend, database and Redis are ready."
                : status === "degraded"
                  ? "The backend is reachable, but a dependency is unavailable."
                  : status === "unavailable"
                    ? "The backend health check could not be reached."
                    : "Checking backend readiness…"}
            </p>
            {checks && Object.keys(checks).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {Object.entries(checks).map(([key, val]) => {
                  const ok = val.toLowerCase() === "ok";
                  return (
                    <span
                      key={key}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        ok
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "bg-red-500/12 text-red-700 dark:text-red-300"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-600" : "bg-red-600"}`}
                      />
                      {key}: {val}
                    </span>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={() => void health.refetch()}
              disabled={health.isFetching}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-semibold hover:bg-[var(--surface-hover)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-orange-600"
            >
              {health.isFetching ? (
                <Spinner className="h-3.5 w-3.5" />
              ) : (
                <RefreshCw size={14} aria-hidden="true" />
              )}
              {health.isFetching ? "Checking…" : "Refresh status"}
            </button>
          </motion.div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
