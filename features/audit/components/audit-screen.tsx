"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  History,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  AccessDenied,
  api,
  dateLabel,
  dateTime,
  label,
  number,
  useApi,
  useWorkspace,
  type AdminActionEntry,
  type AuditEntry,
  type Page,
  type Period,
} from "@/lib/cms/client";
import { JsonDiffView } from "@/components/cms/json-diff";
import { LoadState, Pager, Tabs } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import type { ScreenProps } from "@/components/cms/screen-utils";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COMMON_ENTITY_TYPES: { value: string; label: string }[] = [
  { value: "order", label: "Order" },
  { value: "driver", label: "Driver" },
  { value: "driver_document", label: "Driver document" },
  { value: "vehicle", label: "Vehicle" },
  { value: "vehicle_document", label: "Vehicle document" },
  { value: "customer", label: "Customer" },
  { value: "business_account", label: "Business account" },
  { value: "payment", label: "Payment" },
  { value: "refund", label: "Refund" },
  { value: "driver_payout", label: "Driver payout" },
  { value: "payment_option", label: "Payment option" },
  { value: "pricing_plan", label: "Pricing plan" },
  { value: "surge_rule", label: "Surge rule" },
  { value: "zone", label: "Zone" },
  { value: "market", label: "Market" },
  { value: "safety_incident", label: "Safety incident" },
  { value: "goods_claim", label: "Goods claim" },
  { value: "support_ticket", label: "Support ticket" },
  { value: "ops_alert", label: "Ops alert" },
  { value: "campaign", label: "Campaign" },
  { value: "coupon", label: "Coupon" },
  { value: "creative_asset", label: "Creative asset" },
  { value: "content_block", label: "Content block" },
  { value: "incentive_program", label: "Incentive program" },
  { value: "admin_setting", label: "Admin setting" },
  { value: "app_version", label: "App version" },
  { value: "partner_reward", label: "Partner reward" },
  { value: "driver_invitation", label: "Driver invitation" },
  { value: "driver_vehicle_assignment", label: "Driver vehicle assignment" },
  { value: "owner_authorization", label: "Owner authorization" },
  { value: "fleet_driver", label: "Fleet driver" },
  { value: "fleet_driver_invite", label: "Fleet driver invite" },
  { value: "fleet_link_request", label: "Fleet link request" },
  { value: "user_device", label: "User device" },
  { value: "user", label: "User / Staff" },
  { value: "role", label: "Role" },
  { value: "web_enquiry", label: "Web enquiry" },
  { value: "finance_review", label: "Finance review" },
  { value: "fleet_company", label: "Fleet company" },
  { value: "data_import", label: "Data import" },
  { value: "data_export", label: "Data export" },
];

const COMMON_ENTITY_SET = new Set(COMMON_ENTITY_TYPES.map((t) => t.value));
const CUSTOM_ENTITY_OPTION = "__custom__";

type StaffOption = {
  id: string;
  name: string | null;
  email: string | null;
  phone?: string | null;
};

/** Name, else email, else phone: the audit feed sends only an id for staff with no name. */
function staffLabel(
  staff: StaffOption | undefined,
  fallbackName?: string | null,
  id = "",
) {
  return (
    fallbackName ||
    staff?.name ||
    staff?.email ||
    staff?.phone ||
    `Staff ${id.slice(0, 8)}`
  );
}

type TimelineEvent = {
  id: string;
  kind: "ADMIN_ACTION" | "AUDIT_LOG";
  action: string;
  created_at: string;
  actor_name: string | null;
  actor_type: string | null;
  actor_user_id: string | null;
  reason: string | null;
  correlation_id: string | null;
  details: Record<string, unknown> | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
};

function nextIsoDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function tzOffsetFor(timeZone: string, dateYmd: string): string {
  try {
    const probe = new Date(`${dateYmd}T12:00:00Z`);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    }).formatToParts(probe);
    const raw = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    if (raw === "GMT") return "Z";
    const match = raw.match(/^GMT([+-]\d{2}:\d{2})$/);
    if (match) return match[1];
  } catch {
    // Fallback to IST offset
  }
  return "+05:30";
}

function periodToAwareRange(
  period: Period,
  timeZone: string,
): { from: string; to: string } {
  const fromOffset = tzOffsetFor(timeZone, period.from);
  const nextToDay = nextIsoDay(period.to);
  const toOffset = tzOffsetFor(timeZone, nextToDay);
  return {
    from: `${period.from}T00:00:00${fromOffset}`,
    to: `${nextToDay}T00:00:00${toOffset}`,
  };
}

function hasStateDiff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): boolean {
  return (
    (before !== null &&
      before !== undefined &&
      Object.keys(before).length > 0) ||
    (after !== null && after !== undefined && Object.keys(after).length > 0)
  );
}

/**
 * Merges `/admin/audit` and `/admin/admin-actions` for one entity so admin actions
 * (which backend writes to both tables in the same transaction) never appear twice,
 * while preserving `correlation_id`, `details`, `reason`, and `before_state`/`after_state`.
 */
function mergeAndDedupeTimeline(
  auditRows: AuditEntry[],
  adminRows: AdminActionEntry[],
): TimelineEvent[] {
  const matchedAuditIds = new Set<string>();
  const events: TimelineEvent[] = [];

  for (const aa of adminRows) {
    const aaTime = Date.parse(aa.created_at);
    let bestMatch: AuditEntry | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const au of auditRows) {
      if (matchedAuditIds.has(au.id)) continue;
      if (au.actor_type !== "ADMIN") continue;
      if (au.actor_user_id !== aa.admin_user_id) continue;
      if (au.action !== aa.action_type) continue;
      const delta = Math.abs(Date.parse(au.created_at) - aaTime);
      if (delta > 5000) continue;
      const reasonMatches =
        typeof au.details?.reason === "string" &&
        aa.reason !== null &&
        au.details.reason === aa.reason;
      const score = delta - (reasonMatches ? 10_000 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestMatch = au;
      }
    }

    if (bestMatch) matchedAuditIds.add(bestMatch.id);

    events.push({
      id: `admin-${aa.id}`,
      kind: "ADMIN_ACTION",
      action: aa.action_type,
      created_at: aa.created_at,
      actor_name: aa.admin_name ?? bestMatch?.actor_name ?? null,
      actor_type: "ADMIN",
      actor_user_id: aa.admin_user_id,
      reason: aa.reason,
      correlation_id: bestMatch?.correlation_id ?? null,
      details: bestMatch?.details ?? null,
      before_state: aa.before_state,
      after_state: aa.after_state,
    });
  }

  for (const au of auditRows) {
    if (matchedAuditIds.has(au.id)) continue;
    const detailReason =
      typeof au.details?.reason === "string" ? au.details.reason : null;
    events.push({
      id: `audit-${au.id}`,
      kind: "AUDIT_LOG",
      action: au.action,
      created_at: au.created_at,
      actor_name: au.actor_name ?? null,
      actor_type: au.actor_type,
      actor_user_id: au.actor_user_id,
      reason: detailReason,
      correlation_id: au.correlation_id,
      details: au.details,
      before_state: null,
      after_state: null,
    });
  }

  return events.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function readInitialParams(): {
  adminUserId: string;
  entityType: string;
  entityId: string;
} {
  if (typeof window === "undefined") {
    return { adminUserId: "", entityType: "", entityId: "" };
  }
  const sp = new URLSearchParams(window.location.search);
  return {
    adminUserId: (sp.get("admin_user_id") ?? "").trim(),
    entityType: (sp.get("entity_type") ?? "").trim(),
    entityId: (sp.get("entity_id") ?? "").trim(),
  };
}

function ActionDetailModal({
  entry,
  staff,
  timeZone,
  onClose,
  onOpenTimeline,
}: {
  entry: AdminActionEntry;
  staff?: StaffOption;
  timeZone: string;
  onClose: () => void;
  onOpenTimeline: (entityType: string, entityId: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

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

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={`Action ${entry.action_type}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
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
        <h2>{label(entry.action_type)}</h2>
        <button
          type="button"
          className="close"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="stack">
        <dl className="record-detail">
          <div>
            <dt>Action type</dt>
            <dd className="font-mono text-xs">{entry.action_type}</dd>
          </div>
          <div>
            <dt>Admin</dt>
            <dd>
              {staffLabel(staff, entry.admin_name, entry.admin_user_id)}
              <span className="block font-mono text-[11px] text-[var(--muted)]">
                {entry.admin_user_id}
              </span>
            </dd>
          </div>
          <div>
            <dt>Entity</dt>
            <dd>
              <span>{label(entry.entity_type)}</span>
              <span className="block font-mono text-[11px] text-[var(--muted)] break-all">
                {entry.entity_type} · {entry.entity_id}
              </span>
            </dd>
          </div>
          <div>
            <dt>Timestamp</dt>
            <dd>{dateTime(entry.created_at, timeZone)}</dd>
          </div>
          <div className="record-group">
            <dt>Reason</dt>
            <dd className="whitespace-pre-wrap">{entry.reason || "—"}</dd>
          </div>
        </dl>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Before / After state diff
          </h3>
          <JsonDiffView before={entry.before_state} after={entry.after_state} />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] pt-3">
          <button
            type="button"
            className="dash-button inline-flex items-center gap-1.5"
            onClick={() => {
              onClose();
              onOpenTimeline(entry.entity_type, entry.entity_id);
            }}
          >
            <History size={14} aria-hidden="true" />
            Open entity timeline
          </button>
          <button type="button" className="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}

function DetailsBadges({
  details,
  omitReason,
}: {
  details: Record<string, unknown> | null;
  omitReason: boolean;
}) {
  if (!details) return null;
  const entries = Object.entries(details).filter(
    ([key, val]) =>
      val !== undefined &&
      val !== null &&
      !(omitReason && key === "reason" && typeof val === "string"),
  );
  if (entries.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {entries.map(([key, val]) => (
        <span
          key={key}
          className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px]"
        >
          <span className="font-medium text-[var(--muted)]">{label(key)}:</span>
          <span className="font-mono text-[var(--ink)] break-all">
            {typeof val === "object" ? JSON.stringify(val) : String(val)}
          </span>
        </span>
      ))}
    </div>
  );
}

export function AuditScreen({ period, actions }: ScreenProps) {
  const { loaded, can, activeMarket } = useWorkspace();
  const canAudit = can("audit.read");
  const canStaff = can("staff.manage");
  const canOrders = can("orders.manage");
  const timeZone = activeMarket?.timezone || "Asia/Kolkata";

  const initial = useMemo(() => readInitialParams(), []);
  const hasInitialEntity = Boolean(initial.entityType && initial.entityId);

  const [tab, setTab] = useState<number>(hasInitialEntity ? 1 : 0);

  // ---- Tab 1: Admin action feed state ----
  const [entitySelect, setEntitySelect] = useState<string>(
    initial.entityType && !hasInitialEntity
      ? COMMON_ENTITY_SET.has(initial.entityType)
        ? initial.entityType
        : CUSTOM_ENTITY_OPTION
      : "",
  );
  const [customEntityType, setCustomEntityType] = useState<string>(
    initial.entityType &&
      !hasInitialEntity &&
      !COMMON_ENTITY_SET.has(initial.entityType)
      ? initial.entityType
      : "",
  );
  const [actionType, setActionType] = useState("");
  const [adminUserId, setAdminUserId] = useState(initial.adminUserId);
  const [entityId, setEntityId] = useState(
    !hasInitialEntity ? initial.entityId : "",
  );
  const [usePeriodFilter, setUsePeriodFilter] = useState<boolean>(
    !initial.adminUserId,
  );
  const [cursors, setCursors] = useState<string[]>([""]);
  const [selectedAction, setSelectedAction] = useState<AdminActionEntry | null>(
    null,
  );

  const effectiveEntityType =
    entitySelect === CUSTOM_ENTITY_OPTION
      ? customEntityType.trim()
      : entitySelect;
  const trimmedEntityId = entityId.trim();
  const trimmedAdminId = adminUserId.trim();
  const entityIdValid = !trimmedEntityId || UUID_RE.test(trimmedEntityId);
  const adminIdValid = !trimmedAdminId || UUID_RE.test(trimmedAdminId);
  const currentCursor = cursors.at(-1) || "";

  const resetPaging = () => setCursors([""]);

  // Load staff options only when the admin holds `staff.manage`.
  const staffState = useApi<[Page<StaffOption>]>(
    ["/admin/staff?limit=200"],
    loaded && canAudit && canStaff,
  );
  const staffList = staffState.data?.[0]?.items ?? [];

  const feedQuery = useMemo(() => {
    const params = new URLSearchParams({ limit: "50" });
    if (effectiveEntityType) params.set("entity_type", effectiveEntityType);
    if (actionType.trim()) params.set("action_type", actionType.trim());
    if (trimmedAdminId && UUID_RE.test(trimmedAdminId)) {
      params.set("admin_user_id", trimmedAdminId);
    }
    if (trimmedEntityId && UUID_RE.test(trimmedEntityId)) {
      params.set("entity_id", trimmedEntityId);
    }
    if (usePeriodFilter) {
      const range = periodToAwareRange(period, timeZone);
      params.set("from", range.from);
      params.set("to", range.to);
    }
    if (currentCursor) params.set("cursor", currentCursor);
    return params.toString();
  }, [
    effectiveEntityType,
    actionType,
    trimmedAdminId,
    trimmedEntityId,
    usePeriodFilter,
    period,
    timeZone,
    currentCursor,
  ]);

  const feedReady =
    loaded && canAudit && tab === 0 && entityIdValid && adminIdValid;
  const feedState = useApi<[Page<AdminActionEntry>]>(
    [`/admin/admin-actions/feed?${feedQuery}`],
    feedReady,
  );

  // ---- Tab 2: Entity timeline state ----
  const [tlEntitySelect, setTlEntitySelect] = useState<string>(
    initial.entityType
      ? COMMON_ENTITY_SET.has(initial.entityType)
        ? initial.entityType
        : CUSTOM_ENTITY_OPTION
      : "order",
  );
  const [tlCustomType, setTlCustomType] = useState<string>(
    initial.entityType && !COMMON_ENTITY_SET.has(initial.entityType)
      ? initial.entityType
      : "",
  );
  const [tlEntityId, setTlEntityId] = useState<string>(initial.entityId);
  const [tlLoading, setTlLoading] = useState(false);
  const [tlError, setTlError] = useState("");
  const [tlResult, setTlResult] = useState<{
    entityType: string;
    entityId: string;
    displayRef: string;
    events: TimelineEvent[];
  } | null>(null);
  const [collapsedDiffs, setCollapsedDiffs] = useState<Record<string, boolean>>(
    {},
  );

  const effectiveTlEntityType =
    tlEntitySelect === CUSTOM_ENTITY_OPTION
      ? tlCustomType.trim()
      : tlEntitySelect;

  const runEntityLookup = useCallback(
    async (rawType: string, rawId: string) => {
      const entityTypeClean = rawType.trim();
      let idClean = rawId.trim();
      let displayRef = idClean;
      if (!entityTypeClean) {
        setTlError("Choose or enter an entity type.");
        return;
      }
      if (!idClean) {
        setTlError("Enter an entity UUID.");
        return;
      }
      setTlLoading(true);
      setTlError("");
      setTlResult(null);
      try {
        if (entityTypeClean === "order" && !UUID_RE.test(idClean)) {
          if (!canOrders) {
            throw new Error(
              "Paste the order UUID (resolving by order number requires orders.manage).",
            );
          }
          const foundOrder = await api<{ id: string; order_number: string }>(
            `/admin/orders/by-number/${encodeURIComponent(idClean.toUpperCase())}`,
          ).catch(() => {
            throw new Error(`No order numbered ${idClean}.`);
          });
          idClean = foundOrder.id;
          displayRef = `${foundOrder.order_number} (${foundOrder.id})`;
        } else if (!UUID_RE.test(idClean)) {
          throw new Error("Entity ID must be a valid UUID.");
        }

        const qs = new URLSearchParams({
          entity_type: entityTypeClean,
          entity_id: idClean,
        }).toString();
        const [auditRows, adminRows] = await Promise.all([
          api<AuditEntry[]>(`/admin/audit?${qs}`),
          api<AdminActionEntry[]>(`/admin/admin-actions?${qs}`),
        ]);
        const merged = mergeAndDedupeTimeline(auditRows, adminRows);
        setCollapsedDiffs({});
        setTlResult({
          entityType: entityTypeClean,
          entityId: idClean,
          displayRef,
          events: merged,
        });
      } catch (err) {
        setTlError(
          err instanceof Error ? err.message : "Could not load timeline.",
        );
      } finally {
        setTlLoading(false);
      }
    },
    [canOrders],
  );

  // Auto-run Tab 2 lookup once if deep-linked via ?entity_type=...&entity_id=...
  const initialLookupRan = useRef(false);
  useEffect(() => {
    if (loaded && canAudit && hasInitialEntity && !initialLookupRan.current) {
      initialLookupRan.current = true;
      void runEntityLookup(initial.entityType, initial.entityId);
    }
  }, [loaded, canAudit, hasInitialEntity, initial, runEntityLookup]);

  const openEntityTimeline = (eType: string, eId: string) => {
    if (COMMON_ENTITY_SET.has(eType)) {
      setTlEntitySelect(eType);
      setTlCustomType("");
    } else {
      setTlEntitySelect(CUSTOM_ENTITY_OPTION);
      setTlCustomType(eType);
    }
    setTlEntityId(eId);
    setTab(1);
    void runEntityLookup(eType, eId);
  };

  if (loaded && !canAudit) {
    return (
      <AccessDenied sectionLabel="Audit log" requiredPerms={["audit.read"]} />
    );
  }

  const feedPage = feedState.data?.[0] ?? null;
  const hasActiveFeedFilters = Boolean(
    effectiveEntityType ||
    actionType.trim() ||
    trimmedAdminId ||
    trimmedEntityId,
  );

  return (
    <div className="orders">
      <Tabs
        items={["Admin action feed", "Entity timeline"]}
        value={tab}
        onChange={setTab}
      />

      {tab === 0 ? (
        <DashCard
          title="Admin action feed"
          sub="Every audited admin write across the workspace, newest first. Click any row to inspect the state diff."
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
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select
              aria-label="Entity type"
              className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
              value={entitySelect}
              onChange={(e) => {
                setEntitySelect(e.target.value);
                resetPaging();
              }}
            >
              <option value="">All entity types</option>
              {COMMON_ENTITY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label} ({t.value})
                </option>
              ))}
              <option value={CUSTOM_ENTITY_OPTION}>Custom entity type…</option>
            </select>

            {entitySelect === CUSTOM_ENTITY_OPTION && (
              <input
                aria-label="Custom entity type"
                className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
                placeholder="e.g. partner_reward"
                value={customEntityType}
                onChange={(e) => {
                  setCustomEntityType(e.target.value);
                  resetPaging();
                }}
              />
            )}

            <input
              aria-label="Action type"
              className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
              placeholder="Action type (e.g. STAFF_UPDATED)"
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                resetPaging();
              }}
            />

            {canStaff ? (
              <select
                aria-label="Admin staff member"
                className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
                value={adminUserId}
                onChange={(e) => {
                  setAdminUserId(e.target.value);
                  resetPaging();
                }}
              >
                <option value="">All staff members</option>
                {adminUserId &&
                  !staffList.some((s) => s.id === adminUserId) && (
                    <option value={adminUserId}>
                      Staff {adminUserId.slice(0, 8)}…
                    </option>
                  )}
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {staffLabel(s, null, s.id)}
                    {s.name && s.email ? ` (${s.email})` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label="Admin user ID"
                className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
                placeholder="Admin user UUID"
                value={adminUserId}
                onChange={(e) => {
                  setAdminUserId(e.target.value);
                  resetPaging();
                }}
              />
            )}

            <input
              aria-label="Entity ID"
              className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
              placeholder="Entity UUID"
              value={entityId}
              onChange={(e) => {
                setEntityId(e.target.value);
                resetPaging();
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="pricing-check text-xs text-[var(--ink)]">
              <input
                type="checkbox"
                checked={usePeriodFilter}
                onChange={(e) => {
                  setUsePeriodFilter(e.target.checked);
                  resetPaging();
                }}
              />
              <Calendar
                size={13}
                aria-hidden="true"
                className="text-[var(--muted)]"
              />
              <span>
                Filter by reporting period:{" "}
                <strong>{dateLabel(period, timeZone)}</strong>
              </span>
            </label>

            {hasActiveFeedFilters && (
              <button
                type="button"
                className="dash-button"
                onClick={() => {
                  setEntitySelect("");
                  setCustomEntityType("");
                  setActionType("");
                  setAdminUserId("");
                  setEntityId("");
                  resetPaging();
                }}
              >
                Clear filters
              </button>
            )}
          </div>

          {!entityIdValid && (
            <p className="inline-error" role="alert">
              Entity ID must be a valid UUID (e.g.
              123e4567-e89b-12d3-a456-426614174000).
            </p>
          )}
          {!adminIdValid && (
            <p className="inline-error" role="alert">
              Admin user ID must be a valid UUID.
            </p>
          )}

          {!entityIdValid || !adminIdValid ? null : !feedPage ? (
            <LoadState error={feedState.error} retry={actions.refresh} />
          ) : feedPage.items.length === 0 ? (
            <p className="dash-empty orders-empty">
              No admin actions match these filters.
            </p>
          ) : (
            <>
              <div className="orders-table-wrap">
                <table className="dash-table orders-table">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Admin</th>
                      <th>Action</th>
                      <th>Entity</th>
                      <th>Reason</th>
                      <th>Diff</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feedPage.items.map((item) => {
                      const diffPresent = hasStateDiff(
                        item.before_state,
                        item.after_state,
                      );
                      return (
                        <tr
                          key={item.id}
                          tabIndex={0}
                          onClick={() => setSelectedAction(item)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedAction(item);
                            }
                          }}
                        >
                          <td className="orders-date">
                            {dateTime(item.created_at, timeZone)}
                          </td>
                          <td>
                            <strong>
                              {staffLabel(
                                staffList.find(
                                  (s) => s.id === item.admin_user_id,
                                ),
                                item.admin_name,
                                item.admin_user_id,
                              )}
                            </strong>
                            <small className="drivers-hint font-mono">
                              {item.admin_user_id.slice(0, 8)}…
                            </small>
                          </td>
                          <td>
                            <strong>{label(item.action_type)}</strong>
                            <small className="drivers-hint font-mono">
                              {item.action_type}
                            </small>
                          </td>
                          <td>
                            <span>{label(item.entity_type)}</span>
                            <small className="drivers-hint font-mono">
                              {item.entity_id.slice(0, 8)}…
                            </small>
                          </td>
                          <td className="max-w-[280px] truncate">
                            {item.reason || "—"}
                          </td>
                          <td>
                            <span
                              className={
                                diffPresent ? "order-pill live" : "order-pill"
                              }
                            >
                              {diffPresent ? "View diff" : "Details"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pager
                count={feedPage.total_count}
                cursor={currentCursor}
                next={feedPage.next_cursor}
                onPrevious={() => setCursors((c) => c.slice(0, -1))}
                onNext={(next) => setCursors((c) => [...c, next])}
              />
            </>
          )}
        </DashCard>
      ) : (
        <DashCard
          title="Entity timeline"
          sub="Combined audit log and admin actions for a single record, deduplicated and ordered newest first."
        >
          <form
            className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(180px,240px)_minmax(220px,1fr)_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              void runEntityLookup(effectiveTlEntityType, tlEntityId);
            }}
          >
            <select
              aria-label="Entity type"
              className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
              value={tlEntitySelect}
              onChange={(e) => setTlEntitySelect(e.target.value)}
            >
              {COMMON_ENTITY_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label} ({t.value})
                </option>
              ))}
              <option value={CUSTOM_ENTITY_OPTION}>Custom entity type…</option>
            </select>

            <input
              aria-label="Entity ID"
              className="h-[38px] rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
              placeholder={
                effectiveTlEntityType === "order" && canOrders
                  ? "Order UUID or ORD-… number"
                  : "Entity UUID"
              }
              value={tlEntityId}
              onChange={(e) => setTlEntityId(e.target.value)}
            />

            <button
              type="submit"
              className="button primary"
              disabled={tlLoading}
            >
              <Search size={14} aria-hidden="true" className="mr-1.5" />
              {tlLoading ? "Loading…" : "Look up"}
            </button>
          </form>

          {tlEntitySelect === CUSTOM_ENTITY_OPTION && (
            <div className="max-w-sm">
              <input
                aria-label="Custom entity type"
                className="h-[38px] w-full rounded-[9px] border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-[13px] text-[var(--ink)]"
                placeholder="Enter exact backend entity_type (e.g. partner_reward)"
                value={tlCustomType}
                onChange={(e) => setTlCustomType(e.target.value)}
              />
            </div>
          )}

          {tlError && (
            <p className="inline-error" role="alert">
              {tlError}
            </p>
          )}

          {tlResult && (
            <div className="stack">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2">
                <div>
                  <strong>
                    {label(tlResult.entityType)} ·{" "}
                    <span className="font-mono text-xs">
                      {tlResult.displayRef}
                    </span>
                  </strong>
                  <small className="drivers-hint">
                    {number(tlResult.events.length)} deduplicated timeline{" "}
                    {tlResult.events.length === 1 ? "event" : "events"}
                  </small>
                </div>
                <button
                  type="button"
                  className="dash-button"
                  disabled={tlLoading}
                  onClick={() =>
                    void runEntityLookup(tlResult.entityType, tlResult.entityId)
                  }
                >
                  <RefreshCw size={13} aria-hidden="true" /> Refresh
                </button>
              </div>

              {tlResult.events.length === 0 ? (
                <p className="dash-empty orders-empty">
                  No audit or admin action records found for this entity.
                </p>
              ) : (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {tlResult.events.map((ev) => {
                    const diffPresent = hasStateDiff(
                      ev.before_state,
                      ev.after_state,
                    );
                    const isCollapsed = Boolean(collapsedDiffs[ev.id]);
                    const actorLabel = ev.actor_name
                      ? ev.actor_name
                      : ev.actor_user_id
                        ? `${label(ev.actor_type || "user")} ${ev.actor_user_id.slice(0, 8)}`
                        : label(ev.actor_type || "system");

                    return (
                      <li
                        key={ev.id}
                        className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <strong>{label(ev.action)}</strong>
                              <code className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10.5px] text-[var(--muted)]">
                                {ev.action}
                              </code>
                              <span
                                className={
                                  ev.kind === "ADMIN_ACTION"
                                    ? "order-pill live"
                                    : "order-pill"
                                }
                              >
                                {ev.kind === "ADMIN_ACTION"
                                  ? "Admin action"
                                  : "Audit event"}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
                              <span>
                                Actor:{" "}
                                <strong className="text-[var(--ink)]">
                                  {actorLabel}
                                </strong>
                                {ev.actor_type
                                  ? ` (${label(ev.actor_type)})`
                                  : ""}
                              </span>
                              {ev.correlation_id && (
                                <span className="font-mono text-[11px]">
                                  corr: {ev.correlation_id}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="orders-date text-xs text-[var(--muted)]">
                            {dateTime(ev.created_at, timeZone)}
                          </span>
                        </div>

                        {ev.reason && (
                          <p className="mt-2 rounded-lg bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs">
                            <span className="font-semibold text-[var(--muted)]">
                              Reason:{" "}
                            </span>
                            {ev.reason}
                          </p>
                        )}

                        <DetailsBadges
                          details={ev.details}
                          omitReason={Boolean(ev.reason)}
                        />

                        {diffPresent && (
                          <div className="mt-3">
                            <button
                              type="button"
                              className="text-button mb-2"
                              onClick={() =>
                                setCollapsedDiffs((prev) => ({
                                  ...prev,
                                  [ev.id]: !prev[ev.id],
                                }))
                              }
                            >
                              {isCollapsed ? (
                                <>
                                  <ChevronDown size={14} aria-hidden="true" />
                                  Show state diff
                                </>
                              ) : (
                                <>
                                  <ChevronUp size={14} aria-hidden="true" />
                                  Hide state diff
                                </>
                              )}
                            </button>
                            {!isCollapsed && (
                              <JsonDiffView
                                before={ev.before_state}
                                after={ev.after_state}
                              />
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </DashCard>
      )}

      {selectedAction && (
        <ActionDetailModal
          key={selectedAction.id}
          entry={selectedAction}
          staff={staffList.find((s) => s.id === selectedAction.admin_user_id)}
          timeZone={timeZone}
          onClose={() => setSelectedAction(null)}
          onOpenTimeline={openEntityTimeline}
        />
      )}
    </div>
  );
}
