"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { ArrowRight, Bell, BellOff, RefreshCw } from "lucide-react";
import { Popover } from "radix-ui";
import { dateTime } from "@/lib/cms/format";
import { post } from "@/lib/cms/api";
import type { OpsAlertList } from "@/lib/cms/types";

type AlertsPopoverProps = {
  alerts: OpsAlertList | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
};

export function AlertsPopover({
  alerts,
  loading,
  error,
  onRefresh,
}: AlertsPopoverProps) {
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolveNote, setResolveNote] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const activeAlerts =
    alerts?.items.filter((alert) => alert.status !== "RESOLVED") ?? [];
  const criticalCount = activeAlerts.filter(
    (a) => a.severity === "CRITICAL",
  ).length;

  async function handleAcknowledge(alertId: string) {
    setActionBusy(true);
    setActionError("");
    try {
      await post(`/admin/alerts/${alertId}/acknowledge`);
      onRefresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResolve(alertId: string) {
    const trimmed = resolveNote.trim();
    if (trimmed.length < 3 || actionBusy) {
      if (trimmed.length < 3) {
        setActionError("Resolution note must be at least 3 characters.");
      }
      return;
    }
    setActionBusy(true);
    setActionError("");
    try {
      await post(`/admin/alerts/${alertId}/resolve`, {
        note: trimmed,
      });
      setResolvingId(null);
      setResolveNote("");
      onRefresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="notification relative rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-600"
          aria-label={`Operational alerts (${activeAlerts.length} open)`}
        >
          <Bell size={20} aria-hidden="true" />
          {activeAlerts.length > 0 && (
            <span
              className={`absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                criticalCount > 0 ? "bg-red-600" : "bg-orange-600"
              }`}
            >
              {activeAlerts.length > 99 ? "99+" : activeAlerts.length}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          asChild
          align="end"
          sideOffset={12}
          collisionPadding={12}
          aria-label="Operational alerts"
          className="z-[100] w-[380px] max-w-[calc(100vw-24px)] overflow-hidden overscroll-contain rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-[0_16px_44px_#17181224,0_2px_8px_#1718120a] outline-none"
        >
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] px-5 py-4">
              <div>
                <h2 className="m-0 text-sm font-semibold">
                  Operational alerts
                </h2>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Open alerts requiring attention
                </p>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                aria-label="Refresh alerts"
                className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-orange-600"
              >
                <RefreshCw size={16} aria-hidden="true" />
              </button>
            </div>
            <div
              className="max-h-[min(360px,50vh)] overflow-y-auto overscroll-contain"
              aria-live="polite"
            >
              {actionError && (
                <p
                  className="px-5 pt-3 text-xs text-[var(--accent-text)]"
                  role="alert"
                >
                  {actionError}
                </p>
              )}
              {loading && !alerts ? (
                <p
                  className="flex items-center justify-center gap-2 px-5 py-8 text-sm text-[var(--muted)]"
                  role="status"
                >
                  <Spinner /> Loading alerts…
                </p>
              ) : error ? (
                <p className="px-5 py-8 text-center text-sm text-[var(--accent-text)]">
                  Couldn’t load alerts. Try refreshing.
                </p>
              ) : activeAlerts.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-9 text-center">
                  <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--muted)]">
                    <BellOff size={18} aria-hidden="true" />
                  </span>
                  <p className="text-sm font-semibold">No open alerts</p>
                  <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                    You’re all caught up on operational alerts.
                  </p>
                </div>
              ) : (
                <ul className="m-0 list-none p-0">
                  {activeAlerts.map((alert) => {
                    const isCritical = alert.severity === "CRITICAL";
                    return (
                      <li
                        key={alert.id}
                        className="border-b border-[var(--line)] px-5 py-4 last:border-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm leading-5 font-semibold">
                            {alert.title || "Operational alert"}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${
                                isCritical
                                  ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
                                  : "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300"
                              }`}
                            >
                              {alert.severity}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {dateTime(alert.last_seen_at || alert.created_at)}
                          {alert.occurrence_count > 1
                            ? ` · ×${alert.occurrence_count}`
                            : ""}
                        </p>

                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {alert.status === "OPEN" && (
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => handleAcknowledge(alert.id)}
                                className="cursor-pointer rounded-md border border-[var(--line)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-hover)]"
                              >
                                Acknowledge
                              </button>
                            )}
                            {resolvingId !== alert.id ? (
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() => {
                                  setActionError("");
                                  setResolvingId(alert.id);
                                  setResolveNote("");
                                }}
                                className="cursor-pointer rounded-md bg-orange-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-orange-700"
                              >
                                Resolve
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {resolvingId === alert.id && (
                          <div className="mt-2.5 flex flex-col gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2">
                            <input
                              type="text"
                              placeholder="Resolution note (min 3 characters)…"
                              value={resolveNote}
                              maxLength={2000}
                              onChange={(e) => setResolveNote(e.target.value)}
                              className="rounded border border-[var(--line)] bg-[var(--surface)] p-1.5 text-xs text-[var(--ink)] focus:ring-1 focus:ring-orange-500 focus:outline-none"
                            />
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setResolvingId(null)}
                                className="cursor-pointer px-2 py-0.5 text-xs text-[var(--muted)]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={
                                  resolveNote.trim().length < 3 || actionBusy
                                }
                                onClick={() => handleResolve(alert.id)}
                                className="cursor-pointer rounded bg-orange-600 px-2 py-0.5 text-xs font-medium text-white disabled:opacity-50"
                              >
                                Confirm resolve
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="border-t border-[var(--line)] px-5 py-3">
              <Link
                href="/alerts"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline"
              >
                Open Ops Alerts Center
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          </motion.div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
