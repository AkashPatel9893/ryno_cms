"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Info,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  AccessDenied,
  dateTime,
  label,
  number,
  post,
  useApi,
  useWorkspace,
  type Actions,
  type OpsAlert,
  type OpsAlertList,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard, KpiRow } from "@/components/cms/ops-ui";
import type { ScreenProps } from "@/components/cms/screen-utils";

type StatusFilter = "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | "ALL";
type SeverityFilter = "ALL" | "CRITICAL" | "WARNING" | "INFO";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "OPEN", label: "Open" },
  { value: "ACKNOWLEDGED", label: "Acknowledged" },
  { value: "RESOLVED", label: "Resolved" },
  { value: "ALL", label: "All" },
];

type DeepLink = { href: string; label: string };

function relatedLinksFor(
  entityType: string | null,
  entityId: string | null,
  details: Record<string, string> | null,
  canAudit: boolean,
): DeepLink[] {
  if (!entityType) return [];
  const normalized = entityType.toLowerCase();
  const links: DeepLink[] = [];

  if (normalized === "order") {
    if (entityId) {
      links.push({
        href: `/orders?order_id=${encodeURIComponent(entityId)}`,
        label: "Open Order",
      });
    } else {
      links.push({ href: "/orders", label: "Open Orders" });
    }
  } else if (normalized === "trip") {
    const orderIdFromDetails = details?.order_id?.trim();
    if (orderIdFromDetails) {
      links.push({
        href: `/orders?order_id=${encodeURIComponent(orderIdFromDetails)}`,
        label: "Open Order",
      });
    } else {
      links.push({ href: "/orders", label: "Open Orders" });
    }
  } else if (
    normalized === "safety_incident" ||
    normalized === "safety" ||
    normalized === "sos" ||
    normalized === "goods_claim"
  ) {
    links.push({ href: "/safety", label: "Open Safety" });
  } else if (
    normalized === "payment" ||
    normalized === "refund" ||
    normalized === "driver_payout" ||
    normalized === "payout"
  ) {
    links.push({ href: "/payments", label: "Open Payments" });
  } else if (normalized === "driver") {
    if (entityId) {
      links.push({
        href: `/partners/drivers/${encodeURIComponent(entityId)}/verification`,
        label: "Open Driver KYC",
      });
    }
    links.push({ href: "/partners", label: "Open Partners" });
  } else if (
    normalized === "vehicle" ||
    normalized === "driver_document" ||
    normalized === "vehicle_document" ||
    normalized === "fleet_company" ||
    normalized === "partner"
  ) {
    links.push({ href: "/partners", label: "Open Partners" });
  } else if (normalized === "support_ticket") {
    links.push({ href: "/support", label: "Open Support" });
  } else if (normalized === "customer" || normalized === "business_account") {
    links.push({ href: "/customers", label: "Open Customers" });
  }

  if (canAudit && entityId) {
    const qs = new URLSearchParams({
      entity_type: entityType,
      entity_id: entityId,
    }).toString();
    links.push({ href: `/audit?${qs}`, label: "View Audit Timeline" });
  }

  return links;
}

function severityPillClass(severity: string): string {
  if (severity === "CRITICAL") return "order-pill bad";
  if (severity === "WARNING") return "order-pill wait";
  return "order-pill live";
}

function statusPillClass(status: string): string {
  if (status === "RESOLVED") return "order-pill good";
  if (status === "ACKNOWLEDGED") return "order-pill live";
  return "order-pill bad";
}

function SeverityIcon({ severity }: { severity: string }) {
  if (severity === "CRITICAL")
    return <ShieldAlert size={12} aria-hidden="true" />;
  if (severity === "WARNING")
    return <AlertTriangle size={12} aria-hidden="true" />;
  return <Info size={12} aria-hidden="true" />;
}

function openAcknowledgeDialog(actions: Actions, alert: OpsAlert) {
  actions.dialog({
    title: "Acknowledge alert",
    body: (
      <div className="stack">
        <p className="muted">
          Mark <strong>{alert.title}</strong> ({alert.alert_type}) as
          acknowledged so other operators know someone is investigating it.
        </p>
      </div>
    ),
    submitLabel: "Acknowledge alert",
    submit: async () => {
      await post<OpsAlert>(`/admin/alerts/${alert.id}/acknowledge`);
      actions.refresh();
      actions.notify("Alert acknowledged.");
    },
  });
}

function openResolveDialog(actions: Actions, alert: OpsAlert) {
  actions.dialog({
    title: "Resolve alert",
    body: (
      <p className="muted">
        Close <strong>{alert.title}</strong> ({alert.alert_type}). Record what
        was investigated or fixed (3–2000 characters).
      </p>
    ),
    fields: [
      {
        name: "note",
        label: "Resolution note",
        type: "textarea",
        required: true,
        placeholder:
          "Describe root cause and action taken (min 3, max 2000 chars)…",
      },
    ],
    submitLabel: "Resolve alert",
    submit: async (form) => {
      const note = String(form.get("note") ?? "").trim();
      if (note.length < 3) {
        throw new Error("Resolution note must be at least 3 characters.");
      }
      if (note.length > 2000) {
        throw new Error("Resolution note must be at most 2000 characters.");
      }
      await post<OpsAlert>(`/admin/alerts/${alert.id}/resolve`, { note });
      actions.refresh();
      actions.notify("Alert resolved.");
    },
  });
}

function AlertDetailModal({
  alertId,
  timeZone,
  canAudit,
  actions,
  onClose,
}: {
  alertId: string;
  timeZone: string;
  canAudit: boolean;
  actions: Actions;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const state = useApi<[OpsAlert]>([`/admin/alerts/${alertId}`]);
  const [busy, setBusy] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveNote, setResolveNote] = useState("");
  const [inlineError, setInlineError] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  const alert = state.data?.[0] ?? null;
  const links = alert
    ? relatedLinksFor(
        alert.related_entity_type,
        alert.related_entity_id,
        alert.details,
        canAudit,
      )
    : [];
  const detailEntries = Object.entries(alert?.details ?? {});

  async function handleAcknowledge() {
    if (!alert || busy) return;
    setBusy(true);
    setInlineError("");
    try {
      await post<OpsAlert>(`/admin/alerts/${alert.id}/acknowledge`);
      actions.refresh();
      actions.notify("Alert acknowledged.");
    } catch (err) {
      setInlineError(
        err instanceof Error ? err.message : "Could not acknowledge alert.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleResolve() {
    if (!alert || busy) return;
    const note = resolveNote.trim();
    if (note.length < 3) {
      setInlineError("Resolution note must be at least 3 characters.");
      return;
    }
    if (note.length > 2000) {
      setInlineError("Resolution note must be at most 2000 characters.");
      return;
    }
    setBusy(true);
    setInlineError("");
    try {
      await post<OpsAlert>(`/admin/alerts/${alert.id}/resolve`, { note });
      setResolveOpen(false);
      setResolveNote("");
      actions.refresh();
      actions.notify("Alert resolved.");
    } catch (err) {
      setInlineError(
        err instanceof Error ? err.message : "Could not resolve alert.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={alert ? alert.title : "Alert detail"}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          const bounds = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < bounds.left ||
            e.clientX > bounds.right ||
            e.clientY < bounds.top ||
            e.clientY > bounds.bottom
          ) {
            onClose();
          }
        }
      }}
    >
      <div className="panel-heading modal-heading">
        <h2>{alert ? alert.title : "Operational alert detail"}</h2>
        <button
          type="button"
          className="close"
          aria-label="Close dialog"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {!alert ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : (
        <div className="stack">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`${severityPillClass(alert.severity)} inline-flex items-center gap-1`}
            >
              <SeverityIcon severity={alert.severity} />
              {alert.severity}
            </span>
            <span className={statusPillClass(alert.status)}>
              {label(alert.status)}
            </span>
            <span className="order-pill">
              ×{number(alert.occurrence_count)} occurrences
            </span>
            <code className="rounded bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
              {alert.alert_type}
            </code>
          </div>

          <dl className="record-detail">
            <div>
              <dt>Alert ID</dt>
              <dd className="font-mono text-xs break-all">{alert.id}</dd>
            </div>
            <div>
              <dt>Created at</dt>
              <dd>{dateTime(alert.created_at, timeZone)}</dd>
            </div>
            <div>
              <dt>Last seen at</dt>
              <dd>
                {alert.last_seen_at
                  ? dateTime(alert.last_seen_at, timeZone)
                  : "—"}
              </dd>
            </div>
            {alert.related_entity_type && (
              <div>
                <dt>Related entity</dt>
                <dd className="font-mono text-xs break-all">
                  {alert.related_entity_type}
                  {alert.related_entity_id
                    ? ` · ${alert.related_entity_id}`
                    : ""}
                </dd>
              </div>
            )}
            {alert.acknowledged_at && (
              <div>
                <dt>Acknowledged</dt>
                <dd>
                  {dateTime(alert.acknowledged_at, timeZone)}
                  {alert.acknowledged_by ? (
                    <span className="block font-mono text-[11px] text-[var(--muted)]">
                      by {alert.acknowledged_by}
                    </span>
                  ) : null}
                </dd>
              </div>
            )}
            {alert.resolved_at && (
              <div>
                <dt>Resolved</dt>
                <dd>
                  {dateTime(alert.resolved_at, timeZone)}
                  {alert.resolved_by ? (
                    <span className="block font-mono text-[11px] text-[var(--muted)]">
                      by {alert.resolved_by}
                    </span>
                  ) : null}
                </dd>
              </div>
            )}
            {alert.resolution_note && (
              <div className="record-group">
                <dt>Resolution note</dt>
                <dd className="whitespace-pre-wrap">{alert.resolution_note}</dd>
              </div>
            )}
          </dl>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Details
            </h3>
            {detailEntries.length === 0 ? (
              <p className="muted">No additional details recorded.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    {detailEntries.map(([k, v]) => (
                      <tr
                        key={k}
                        className="border-b border-[var(--line)] last:border-0"
                      >
                        <th className="w-44 bg-[var(--surface-subtle)] px-3 py-2 text-left font-semibold text-[var(--muted)]">
                          {label(k)}
                          <span className="block font-mono text-[10px] font-normal">
                            {k}
                          </span>
                        </th>
                        <td className="px-3 py-2 font-mono text-[11px] break-all">
                          {v}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {links.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {links.map((item) => (
                <Link
                  key={item.href + item.label}
                  href={item.href}
                  onClick={onClose}
                  className="dash-button inline-flex items-center gap-1.5"
                >
                  <ExternalLink size={13} aria-hidden="true" />
                  {item.label}
                </Link>
              ))}
            </div>
          )}

          {inlineError && (
            <p className="inline-error" role="alert">
              {inlineError}
            </p>
          )}

          {alert.status !== "RESOLVED" && (
            <div className="border-t border-[var(--line)] pt-3">
              {!resolveOpen ? (
                <div className="flex flex-wrap items-center gap-2">
                  {alert.status === "OPEN" && (
                    <button
                      type="button"
                      className="dash-button"
                      disabled={busy}
                      onClick={() => void handleAcknowledge()}
                    >
                      {busy ? "Please wait…" : "Acknowledge"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy}
                    onClick={() => {
                      setInlineError("");
                      setResolveOpen(true);
                    }}
                  >
                    <CheckCircle2
                      size={14}
                      aria-hidden="true"
                      className="mr-1.5"
                    />
                    Resolve alert
                  </button>
                </div>
              ) : (
                <div className="stack">
                  <label>
                    Resolution note (3–2000 characters)
                    <textarea
                      className="modal-textarea"
                      rows={4}
                      maxLength={2000}
                      value={resolveNote}
                      disabled={busy}
                      placeholder="Describe root cause and action taken…"
                      onChange={(e) => setResolveNote(e.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <small className="drivers-hint">
                      {resolveNote.trim().length} / 2000 characters
                    </small>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="dash-button"
                        disabled={busy}
                        onClick={() => {
                          setResolveOpen(false);
                          setInlineError("");
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="button primary"
                        disabled={busy || resolveNote.trim().length < 3}
                        onClick={() => void handleResolve()}
                      >
                        {busy ? "Resolving…" : "Confirm resolve"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}

export function AlertsScreen({ actions }: ScreenProps) {
  const { loaded, can, activeMarket } = useWorkspace();
  const canAlerts = can("alerts.manage");
  const canAudit = can("audit.read");
  const timeZone = activeMarket?.timezone || "Asia/Kolkata";

  const [status, setStatus] = useState<StatusFilter>("OPEN");
  const [severity, setSeverity] = useState<SeverityFilter>("ALL");
  const [search, setSearch] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [inspectId, setInspectId] = useState<string | null>(null);

  const currentCursor = cursors.at(-1) || "";
  const queryString = useMemo(() => {
    const params = new URLSearchParams({ limit: "50" });
    if (status !== "ALL") params.set("status", status);
    if (currentCursor) params.set("cursor", currentCursor);
    return params.toString();
  }, [status, currentCursor]);

  const state = useApi<[OpsAlertList]>(
    [`/admin/alerts?${queryString}`],
    loaded && canAlerts,
  );

  const rawItems = useMemo(() => state.data?.[0]?.items ?? [], [state.data]);
  const nextCursor = state.data?.[0]?.next_cursor ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rawItems.filter((item) => {
      if (severity !== "ALL" && item.severity !== severity) return false;
      if (!q) return true;
      const detailsText = Object.values(item.details ?? {})
        .join(" ")
        .toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.alert_type.toLowerCase().includes(q) ||
        (item.related_entity_type ?? "").toLowerCase().includes(q) ||
        (item.resolution_note ?? "").toLowerCase().includes(q) ||
        detailsText.includes(q)
      );
    });
  }, [rawItems, severity, search]);

  if (loaded && !canAlerts) {
    return (
      <AccessDenied
        sectionLabel="Ops alerts"
        requiredPerms={["alerts.manage"]}
      />
    );
  }

  const criticalCount = rawItems.filter(
    (a) => a.severity === "CRITICAL",
  ).length;
  const warningCount = rawItems.filter((a) => a.severity === "WARNING").length;
  const openCount = rawItems.filter((a) => a.status === "OPEN").length;
  const totalOccurrences = rawItems.reduce(
    (sum, a) => sum + (a.occurrence_count || 0),
    0,
  );

  const changeStatus = (nextStatus: StatusFilter) => {
    setStatus(nextStatus);
    setCursors([""]);
  };

  return (
    <div className="orders">
      <KpiRow
        items={[
          {
            label: "Alerts on page",
            value: state.data ? number(rawItems.length) : null,
            note: state.data
              ? status === "ALL"
                ? `${number(openCount)} open on this page`
                : `Filtered to ${label(status)}`
              : null,
          },
          {
            label: "Critical",
            value: state.data ? number(criticalCount) : null,
            note: state.data ? "Immediate attention" : null,
          },
          {
            label: "Warning",
            value: state.data ? number(warningCount) : null,
            note: state.data ? "Needs investigation" : null,
          },
          {
            label: "Total occurrences",
            value: state.data ? number(totalOccurrences) : null,
            note: state.data ? "Deduplicated hits" : null,
          },
        ]}
      />

      <DashCard
        title="Ops alerts center"
        sub="Monitor, acknowledge, inspect and resolve automated operational alerts."
        action={
          <button
            type="button"
            className="dash-button"
            onClick={actions.refresh}
          >
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </button>
        }
      >
        <div className="orders-tabs">
          <div role="tablist" aria-label="Alert status filter">
            {STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={status === opt.value}
                className={status === opt.value ? "active" : ""}
                onClick={() => changeStatus(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="orders-filters">
          <input
            aria-label="Search alerts"
            placeholder="Search alert type, title or entity…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Severity filter"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as SeverityFilter)}
          >
            <option value="ALL">All severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="WARNING">Warning</option>
            <option value="INFO">Info</option>
          </select>
          {(search || severity !== "ALL") && (
            <button
              type="button"
              className="dash-button"
              onClick={() => {
                setSearch("");
                setSeverity("ALL");
              }}
            >
              Clear filters
            </button>
          )}
        </div>

        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : filtered.length === 0 ? (
          <p className="dash-empty orders-empty">
            {rawItems.length === 0
              ? `No ${status === "ALL" ? "" : `${status.toLowerCase()} `}alerts found.`
              : "No alerts on this page match your severity or search filter."}
          </p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table orders-table">
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Alert</th>
                    <th>Count</th>
                    <th>Last seen / Created</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((alert) => (
                    <tr
                      key={alert.id}
                      tabIndex={0}
                      onClick={() => setInspectId(alert.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setInspectId(alert.id);
                        }
                      }}
                    >
                      <td>
                        <span
                          className={`${severityPillClass(alert.severity)} inline-flex items-center gap-1`}
                        >
                          <SeverityIcon severity={alert.severity} />
                          {alert.severity}
                        </span>
                      </td>
                      <td>
                        <strong>{alert.title}</strong>
                        <small className="drivers-hint">
                          <span className="font-mono">{alert.alert_type}</span>
                          {alert.related_entity_type
                            ? ` · ${label(alert.related_entity_type)}`
                            : ""}
                        </small>
                      </td>
                      <td className="orders-num">
                        ×{number(alert.occurrence_count)}
                      </td>
                      <td className="orders-date">
                        <span>
                          {dateTime(
                            alert.last_seen_at || alert.created_at,
                            timeZone,
                          )}
                        </span>
                        <small className="drivers-hint">
                          Created {dateTime(alert.created_at, timeZone)}
                        </small>
                      </td>
                      <td>
                        <span className={statusPillClass(alert.status)}>
                          {label(alert.status)}
                        </span>
                      </td>
                      <td
                        className="staff-row-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() => setInspectId(alert.id)}
                        >
                          <Eye size={13} aria-hidden="true" /> Inspect
                        </button>
                        {alert.status === "OPEN" && (
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() =>
                              openAcknowledgeDialog(actions, alert)
                            }
                          >
                            Acknowledge
                          </button>
                        )}
                        {alert.status !== "RESOLVED" && (
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => openResolveDialog(actions, alert)}
                          >
                            Resolve
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pager
              count={rawItems.length}
              cursor={currentCursor}
              next={nextCursor}
              onPrevious={() => setCursors((c) => c.slice(0, -1))}
              onNext={(next) => setCursors((c) => [...c, next])}
            />
          </>
        )}
      </DashCard>

      {inspectId && (
        <AlertDetailModal
          key={inspectId}
          alertId={inspectId}
          timeZone={timeZone}
          canAudit={canAudit}
          actions={actions}
          onClose={() => setInspectId(null)}
        />
      )}
    </div>
  );
}
