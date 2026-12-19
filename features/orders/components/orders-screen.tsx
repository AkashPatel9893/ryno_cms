"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import {
  api,
  dateTime,
  exportData,
  label,
  number,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Actions,
  type AdminActionEntry,
  type Order,
  type Page,
} from "@/lib/cms/client";
import { clearOpenedRecord, useOpenedRecord } from "@/lib/cms/open-record";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { JsonDiffView } from "@/components/cms/json-diff";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import {
  formatOrderPaymentMethod,
  OrderDetailPanel,
} from "./order-detail-panel";
import {
  statusGroupFor,
  StatusPill,
  TERMINAL_ORDER_STATUSES,
} from "./order-status";
import { RefundQueue } from "./refund-queue";

type Summary = {
  total_count: number;
  counts_by_group: Record<string, number>;
  cancellation_rate_percent: number | null;
};

/** Status cards double as the status filter. */
const groups = [
  { group: "", name: "All orders" },
  { group: "UNASSIGNED", name: "Searching" },
  { group: "CONFIRMED", name: "Driver assigned" },
  { group: "ACTIVE", name: "In transit" },
  { group: "DELIVERED", name: "Delivered" },
  { group: "CANCELLED", name: "Cancelled" },
];
const tabs = ["Order register", "Refunds", "Admin actions"] as const;
type Tab = (typeof tabs)[number];

const EXACT_ORDER_PATTERN = /^ORD-[A-Z0-9-]+$/i;

function readInitialSearchParam(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
}

function readInitialOrderIdParam(): string {
  if (typeof window === "undefined") return "";
  return (
    new URLSearchParams(window.location.search).get("order_id")?.trim() ?? ""
  );
}

type OrderDetailStub = {
  order: {
    id: string;
    order_number?: string;
    market_id?: string;
    status?: string;
    payment_timing?: string;
    currency?: string;
    quoted_amount?: string;
    final_amount?: string | null;
    is_priority?: boolean;
    assigned_driver_id?: string | null;
    created_at: string;
    delivered_at?: string | null;
    stops?: { stop_type?: string; address_line_1?: string }[];
    payment?: {
      method?: string | null;
      status?: string;
      paid_at?: string | null;
    };
    payment_split?: {
      wallet_part?: string;
      cash_part?: string;
      hold_status?: string;
    } | null;
  };
};

const IN_PROGRESS_GROUPS = [
  "UNASSIGNED",
  "AWAITING_PAYMENT",
  "CONFIRMED",
  "ACTIVE",
] as const;
const REGISTER_POLL_MS = 30_000;

export function OrdersScreen({ period, actions }: ScreenProps) {
  const { activeMarket, loaded, can } = useWorkspace();
  const marketId = activeMarket?.id ?? null;
  const canOrders = !loaded || can("orders.manage");
  const canRefunds = !loaded || can("payments.refund");
  const canAudit = !loaded || can("audit.read");
  const canExport = !loaded || can("data.export");

  const [initialQ] = useState(readInitialSearchParam);
  const [initialOrderId] = useState(readInitialOrderIdParam);

  const [tab, setTab] = useState<Tab>(() =>
    canOrders ? "Order register" : "Refunds",
  );
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState(initialQ);
  const [method, setMethod] = useState("");
  const [business, setBusiness] = useState("");
  const [timing, setTiming] = useState("");
  const [priority, setPriority] = useState("");
  const [tipped, setTipped] = useState("");

  const filterKey = JSON.stringify([
    period.from,
    period.to,
    marketId,
    group,
    search,
    method,
    business,
    timing,
    priority,
    tipped,
  ]);
  const [cursorState, setCursorState] = useState<{
    key: string;
    stack: string[];
  }>({ key: "", stack: [""] });
  const cursors = cursorState.key === filterKey ? cursorState.stack : [""];
  const cursor = cursors.at(-1) || "";

  const [selected, setSelected] = useState<Order | null>(null);
  // An order opened by its exact number, which can be older than the reporting period.
  const [looked, setLooked] = useState<Order | null>(null);
  // An order picked in global search: shown like an exact lookup until another row is picked.
  const opened = useOpenedRecord<Order>("order");
  const pinned = looked ?? opened;
  const unpin = () => {
    setLooked(null);
    clearOpenedRecord();
  };
  const [number_, setNumber] = useState("");
  const [finding, setFinding] = useState(false);

  const filters = {
    q: search,
    payment_method_type: method,
    customer_type: business,
    payment_timing: timing,
    is_priority: priority,
    has_tip: tipped,
  };

  // Only auto-poll the register on unfiltered page 1 when active orders exist so
  // pagination, search typing and status-filtered selections are never disrupted.
  const canAutoPollRegister = !cursor && !group && !search;

  const orders = useApi<[Page<Order>]>(
    [
      `/admin/order-register?${scopeQuery(period, marketId, {
        ...filters,
        status_group: group,
        cursor,
        limit: "12",
      })}`,
    ],
    canOrders && tab === "Order register",
    (data) => {
      if (!canAutoPollRegister) return false;
      const items = data?.[0]?.items ?? [];
      return items.some((o) => !TERMINAL_ORDER_STATUSES.has(o.status))
        ? REGISTER_POLL_MS
        : false;
    },
  );
  const summary = useApi<[Summary]>(
    [`/admin/order-register/summary?${scopeQuery(period, marketId, filters)}`],
    canOrders && tab === "Order register",
    (data) => {
      if (!canAutoPollRegister) return false;
      const countsByGroup = data?.[0]?.counts_by_group;
      if (!countsByGroup) return false;
      return IN_PROGRESS_GROUPS.some((g) => (countsByGroup[g] ?? 0) > 0)
        ? REGISTER_POLL_MS
        : false;
    },
  );
  const counts = summary.data?.[0];
  const rows = orders.data?.[0];
  // Keep the side panel on a row from the current page; otherwise show the first one.
  const current =
    pinned ??
    rows?.items.find((o) => o.id === selected?.id) ??
    rows?.items[0] ??
    null;

  /** Fetches an order by UUID and resolves its register row (falling back to a detail stub). */
  async function fetchOrderRowById(orderIdRaw: string): Promise<Order> {
    const orderId = orderIdRaw.trim();
    const detail = await api<OrderDetailStub>(
      `/admin/orders/${encodeURIComponent(orderId)}`,
    );
    const o = detail.order;
    const created = new Date(o.created_at).getTime();
    let row: Order | undefined;
    if (o.order_number && !Number.isNaN(created)) {
      const day = (offset: number) =>
        new Date(created + offset * 86_400_000).toISOString().slice(0, 10);
      try {
        const found = await api<Page<Order>>(
          `/admin/order-register?${new URLSearchParams({
            q: o.order_number,
            from: day(-1),
            to: day(1),
            limit: "5",
          })}`,
        );
        row = found.items.find((item) => item.id === o.id);
      } catch {
        // Fall back to constructing a register stub from detail.order below.
      }
    }
    if (row) return row;

    const pickup = o.stops?.find((s) => s.stop_type === "PICKUP");
    const drop = [...(o.stops ?? [])]
      .reverse()
      .find((s) => s.stop_type !== "PICKUP");
    return {
      id: o.id,
      order_number: o.order_number || o.id.slice(0, 8),
      market_id: o.market_id || activeMarket?.id || "",
      status: o.status || "UNKNOWN",
      status_group: statusGroupFor(o.status),
      is_priority: o.is_priority,
      created_at: o.created_at,
      completed_at: o.delivered_at ?? null,
      customer: {
        id: "",
        customer_number: "",
        display_name: "Customer",
        customer_type: "INDIVIDUAL",
        phone_masked: "—",
        phone_full: "",
      },
      route: {
        pickup_label: pickup?.address_line_1 || "Pickup",
        drop_label: drop?.address_line_1 || "Drop",
        stop_count: o.stops?.length ?? 2,
      },
      vehicle_type: { id: "", code: "", name: "—" },
      fare: {
        quoted_amount: o.quoted_amount ?? "0.00",
        final_amount: o.final_amount ?? null,
        currency: o.currency || activeMarket?.currency || "INR",
      },
      payment: {
        payment_id: null,
        method: o.payment?.method ?? "NONE",
        timing: o.payment_timing ?? "POST_DELIVERY",
        status: o.payment?.status ?? "PENDING",
        gateway_status: null,
        paid_at: o.payment?.paid_at ?? null,
        refunded_amount: "0.00",
        wallet_part: o.payment_split?.wallet_part,
        cash_part: o.payment_split?.cash_part ?? null,
        hold_status: o.payment_split?.hold_status ?? null,
      },
      assigned_driver_id: o.assigned_driver_id ?? null,
    };
  }

  /** Exact lookup (no date window), then the register row so the usual detail panel opens. */
  async function lookupOrderByNumber(wantedRaw: string, silent = false) {
    const wanted = wantedRaw.trim();
    if (!wanted) return;
    setFinding(true);
    try {
      const ref = await api<{ id: string; order_number: string }>(
        `/admin/orders/by-number/${encodeURIComponent(wanted)}`,
      );
      const row = await fetchOrderRowById(ref.id);
      setLooked(row);
      setSelected(row);
      setNumber("");
    } catch (error) {
      if (!silent) {
        actions.notify(
          error instanceof Error && /not found/i.test(error.message)
            ? `No order numbered ${wanted}.`
            : error instanceof Error
              ? error.message
              : "Could not look that order up.",
        );
      }
    } finally {
      setFinding(false);
    }
  }

  // When navigated from Ops Alerts (`/orders?order_id=...`) or CommandSearch (`/orders?q=ORD-...`),
  // auto-open the exact order across dates. Mark completed only after a non-cancelled resolve so
  // React Strict Mode's initial mount/cleanup/remount cycle never drops the deep link.
  const autoLookedKeyRef = useRef("");
  useEffect(() => {
    if (!canOrders) return;
    const lookupKey = initialOrderId
      ? `id:${initialOrderId}`
      : initialQ && EXACT_ORDER_PATTERN.test(initialQ)
        ? `q:${initialQ}`
        : "";
    if (!lookupKey || autoLookedKeyRef.current === lookupKey) return;
    let cancelled = false;
    void (async () => {
      try {
        const targetId = initialOrderId
          ? initialOrderId
          : (
              await api<{ id: string; order_number: string }>(
                `/admin/orders/by-number/${encodeURIComponent(initialQ)}`,
              )
            ).id;
        const row = await fetchOrderRowById(targetId);
        if (!cancelled) {
          autoLookedKeyRef.current = lookupKey;
          setLooked(row);
          setSelected(row);
        }
      } catch {
        // Silent auto-lookup on deep-link; the register list remains usable.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canOrders, initialOrderId, initialQ]);

  const visibleTabs = tabs.filter((t) => {
    if (t === "Order register") return canOrders;
    if (t === "Refunds") return canRefunds;
    if (t === "Admin actions") return canAudit;
    return true;
  });
  const activeTab: Tab = visibleTabs.includes(tab)
    ? tab
    : (visibleTabs[0] ?? "Order register");

  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Orders views">
          {visibleTabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={activeTab === t}
              className={activeTab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        {canOrders && canExport && (
          <button
            type="button"
            className="dash-button orders-export"
            onClick={() =>
              attempt(actions, async () => {
                const count = await exportData(
                  "order_register",
                  period,
                  {
                    ...filters,
                    status_group: group,
                  },
                  { marketId },
                );
                actions.notify(`${number(count)} matching orders exported.`);
              })
            }
          >
            <Download size={14} aria-hidden="true" /> Export matching orders
          </button>
        )}
      </div>

      {activeTab === "Order register" && (
        <>
          <div className="orders-cards">
            {groups.map((g) => (
              <button
                key={g.name}
                type="button"
                className={
                  "dash-kpi orders-card" + (group === g.group ? " active" : "")
                }
                aria-pressed={group === g.group}
                onClick={() => setGroup(g.group)}
              >
                <span className="dash-kpi-label">{g.name}</span>
                <strong>
                  {counts
                    ? number(
                        g.group
                          ? counts.counts_by_group[g.group]
                          : counts.total_count,
                      )
                    : "…"}
                </strong>
              </button>
            ))}
          </div>

          <div className="orders-body">
            <section className="dash-card orders-list">
              {pinned && (
                <p className="drivers-hint">
                  Showing {pinned.order_number}.{" "}
                  <button type="button" className="zones-link" onClick={unpin}>
                    Back to the list
                  </button>
                </p>
              )}
              <form
                className="orders-filters"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!finding) void lookupOrderByNumber(number_);
                }}
              >
                <input
                  aria-label="Open an order by its number"
                  placeholder="Open an order by exact number, any date"
                  value={number_}
                  onChange={(e) => setNumber(e.target.value)}
                />
                <button
                  type="submit"
                  className="dash-button"
                  disabled={finding}
                >
                  {finding ? "Finding…" : "Open"}
                </button>
              </form>
              <div className="orders-filters">
                <input
                  aria-label="Search orders"
                  placeholder="Search order number, customer or phone"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  aria-label="Customer type"
                  value={business}
                  onChange={(e) => setBusiness(e.target.value)}
                >
                  <option value="">B2C + B2B</option>
                  <option value="INDIVIDUAL">B2C · individuals</option>
                  <option value="BUSINESS">B2B · businesses</option>
                </select>
                <select
                  aria-label="Payment method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  <option value="">All payments</option>
                  {["UPI", "CARD", "CASH", "NETBANKING", "WALLET"].map((m) => (
                    <option key={m} value={m}>
                      {label(m)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Payment timing"
                  value={timing}
                  onChange={(e) => setTiming(e.target.value)}
                >
                  <option value="">Any timing</option>
                  <option value="PRE_DISPATCH">Pay before dispatch</option>
                  <option value="POST_DELIVERY">Pay after delivery</option>
                </select>
                <select
                  aria-label="Priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option value="">Priority or normal</option>
                  <option value="true">Priority only</option>
                  <option value="false">Normal only</option>
                </select>
                <select
                  aria-label="Tips"
                  value={tipped}
                  onChange={(e) => setTipped(e.target.value)}
                >
                  <option value="">With or without tip</option>
                  <option value="true">With a tip</option>
                  <option value="false">No tip</option>
                </select>
              </div>

              {!rows ? (
                <LoadState error={orders.error} retry={actions.refresh} />
              ) : rows.items.length === 0 ? (
                <p className="dash-empty orders-empty">
                  No orders match these filters.
                </p>
              ) : (
                <>
                  <div className="orders-table-wrap">
                    <table className="dash-table orders-table">
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th>Customer</th>
                          <th>Type</th>
                          <th>Vehicle</th>
                          <th>Fare</th>
                          <th>Payment</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.items.map((o) => {
                          const cur =
                            o.fare.currency || activeMarket?.currency || "INR";
                          return (
                            <tr
                              key={o.id}
                              className={current?.id === o.id ? "selected" : ""}
                              aria-selected={current?.id === o.id}
                              tabIndex={0}
                              onClick={() => {
                                unpin();
                                setSelected(o);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  unpin();
                                  setSelected(o);
                                }
                              }}
                            >
                              <td className="orders-number">
                                {o.order_number}
                                {o.is_priority && (
                                  <span className="order-pill live orders-flag">
                                    Priority
                                  </span>
                                )}
                              </td>
                              <td>
                                <strong className="orders-customer">
                                  {o.customer.display_name}
                                </strong>
                              </td>
                              <td>
                                <span
                                  className={
                                    "orders-type " +
                                    (o.customer.customer_type === "BUSINESS"
                                      ? "b2b"
                                      : "b2c")
                                  }
                                >
                                  {o.customer.customer_type === "BUSINESS"
                                    ? "B2B"
                                    : "B2C"}
                                </span>
                              </td>
                              <td className="orders-nowrap">
                                {o.vehicle_type.name}
                              </td>
                              <td className="orders-num">
                                {rupees(
                                  o.fare.final_amount ?? o.fare.quoted_amount,
                                  cur,
                                )}
                                {Number(o.fare.tip_total) > 0 && (
                                  <small>
                                    +{rupees(o.fare.tip_total, cur)} tip
                                  </small>
                                )}
                              </td>
                              <td>
                                {formatOrderPaymentMethod(o.payment) ?? "—"}
                                <small>
                                  {/* A cancelled or failed order never took this payment. */}
                                  {o.payment.status === "PENDING" &&
                                  (o.status_group === "CANCELLED" ||
                                    o.status_group === "FAILED")
                                    ? "Not charged"
                                    : label(o.payment.status)}
                                  {Number(o.payment.wallet_part ?? 0) > 0 &&
                                  o.payment.hold_status
                                    ? ` · Hold ${label(o.payment.hold_status).toLowerCase()}`
                                    : ""}
                                </small>
                              </td>
                              <td>
                                <StatusPill group={o.status_group} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Pager
                    count={rows.total_count}
                    cursor={cursor}
                    next={rows.next_cursor}
                    onNext={(next) =>
                      setCursorState({
                        key: filterKey,
                        stack: [...cursors, next],
                      })
                    }
                    onPrevious={() =>
                      setCursorState({
                        key: filterKey,
                        stack: cursors.length > 1 ? cursors.slice(0, -1) : [""],
                      })
                    }
                  />
                </>
              )}
            </section>

            {current && (
              <OrderDetailPanel
                key={current.id}
                order={current}
                actions={actions}
                onAudit={() => {
                  setSelected(current);
                  setTab("Admin actions");
                }}
                onLiveChange={() => {
                  void summary.refetch();
                  if (!group && !cursor) void orders.refetch();
                }}
              />
            )}
          </div>
        </>
      )}

      {activeTab === "Refunds" && <RefundQueue actions={actions} />}

      {activeTab === "Admin actions" && (
        <AdminActions actions={actions} order={current} />
      )}
    </div>
  );
}

const ENTITY_OPTIONS = [
  { value: "", label: "All entities" },
  { value: "order", label: "Orders" },
  { value: "payment", label: "Payments" },
  { value: "refund", label: "Refunds" },
] as const;

/** Ops admin actions feed with entity type switching, cursor paging and expandable state diffs. */
function AdminActions({
  actions,
  order,
}: {
  actions: Actions;
  order: Order | null;
}) {
  const { activeMarket } = useWorkspace();
  const tz = activeMarket?.timezone || "Asia/Kolkata";
  const [entityType, setEntityType] = useState<string>(order ? "order" : "");
  const [onlySelectedOrder, setOnlySelectedOrder] = useState(Boolean(order));
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const scopedToOrder = Boolean(
    onlySelectedOrder && order && entityType === "order",
  );
  const feedKey = `${entityType}:${scopedToOrder ? order?.id : ""}`;
  const [cursorState, setCursorState] = useState<{
    key: string;
    stack: string[];
  }>({ key: "", stack: [""] });
  const cursors = cursorState.key === feedKey ? cursorState.stack : [""];
  const cursor = cursors.at(-1) || "";

  const params = new URLSearchParams({ limit: "20" });
  if (entityType) params.set("entity_type", entityType);
  if (scopedToOrder && order) params.set("entity_id", order.id);
  if (cursor) params.set("cursor", cursor);

  const state = useApi<[Page<AdminActionEntry>]>([
    `/admin/admin-actions/feed?${params}`,
  ]);
  const page = state.data?.[0];

  return (
    <DashCard
      title={
        scopedToOrder && order
          ? `Admin actions · ${order.order_number}`
          : entityType
            ? `Admin actions · ${label(entityType)}`
            : "Admin actions · All entities"
      }
      sub="Who changed what, and why — click Diff to compare before and after state."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="dash-segmented"
            role="group"
            aria-label="Entity type filter"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <button
                key={opt.value || "all"}
                type="button"
                aria-pressed={entityType === opt.value}
                className={entityType === opt.value ? "active" : ""}
                onClick={() => {
                  setEntityType(opt.value);
                  if (opt.value !== "order") setOnlySelectedOrder(false);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {order && (
            <button
              type="button"
              className={"dash-button" + (scopedToOrder ? " active" : "")}
              aria-pressed={scopedToOrder}
              onClick={() => {
                if (scopedToOrder) {
                  setOnlySelectedOrder(false);
                } else {
                  setEntityType("order");
                  setOnlySelectedOrder(true);
                }
              }}
            >
              {scopedToOrder
                ? `Showing ${order.order_number} (click for all)`
                : `Filter to ${order.order_number}`}
            </button>
          )}
        </div>
      }
    >
      {!page ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : page.items.length === 0 ? (
        <p className="dash-empty">No admin actions recorded.</p>
      ) : (
        <>
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Entity</th>
                  <th>Action</th>
                  <th>Reason</th>
                  <th>By</th>
                  <th aria-label="State diff" />
                </tr>
              </thead>
              <tbody>
                {page.items.map((a) => {
                  const expanded = expandedId === a.id;
                  const hasDiff = Boolean(a.before_state || a.after_state);
                  return (
                    <Fragment key={a.id}>
                      <tr>
                        <td className="orders-date">
                          {dateTime(a.created_at, tz)}
                        </td>
                        <td>
                          <span className="order-pill">
                            {label(a.entity_type)}
                          </span>
                          <small className="font-mono text-[10px]">
                            {a.entity_id.slice(0, 8)}
                          </small>
                        </td>
                        <td>{label(a.action_type)}</td>
                        <td>{a.reason || "—"}</td>
                        <td>
                          <small>
                            {a.admin_name ||
                              (a.admin_user_id
                                ? `Staff ${a.admin_user_id.slice(0, 8)}`
                                : "System")}
                          </small>
                        </td>
                        <td>
                          {hasDiff ? (
                            <button
                              type="button"
                              className="dash-button"
                              aria-expanded={expanded}
                              onClick={() =>
                                setExpandedId(expanded ? null : a.id)
                              }
                            >
                              {expanded ? "Hide diff" : "Diff"}
                            </button>
                          ) : (
                            <small>—</small>
                          )}
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan={6}>
                            <JsonDiffView
                              before={a.before_state}
                              after={a.after_state}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager
            count={page.total_count}
            cursor={cursor}
            next={page.next_cursor}
            onNext={(next) =>
              setCursorState({
                key: feedKey,
                stack: [...cursors, next],
              })
            }
            onPrevious={() =>
              setCursorState({
                key: feedKey,
                stack: cursors.length > 1 ? cursors.slice(0, -1) : [""],
              })
            }
          />
        </>
      )}
    </DashCard>
  );
}
