"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import {
  api,
  dateTime,
  exportData,
  label,
  number,
  query,
  rupees,
  useApi,
  type Actions,
  type Order,
  type Page,
} from "@/lib/cms/client";
import { clearOpenedRecord, useOpenedRecord } from "@/lib/cms/open-record";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import { OrderDetailPanel } from "./order-detail-panel";
import { StatusPill } from "./order-status";
import { RefundQueue } from "./refund-queue";

type Summary = {
  total_count: number;
  counts_by_group: Record<string, number>;
  cancellation_rate_percent: number | null;
};
type AdminAction = {
  id: string;
  admin_user_id: string | null;
  admin_name?: string | null;
  action_type: string;
  entity_type: string;
  entity_id: string;
  reason: string | null;
  created_at: string;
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

export function OrdersScreen({ period, actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Order register");
  const [group, setGroup] = useState("");
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("");
  const [business, setBusiness] = useState("");
  const [timing, setTiming] = useState("");
  const [priority, setPriority] = useState("");
  const [tipped, setTipped] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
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
  const cursor = cursors.at(-1) || "";
  const filters = {
    q: search,
    payment_method_type: method,
    customer_type: business,
    payment_timing: timing,
    is_priority: priority,
    has_tip: tipped,
  };
  const reset = () => setCursors([""]);

  const orders = useApi<[Page<Order>]>([
    `/admin/order-register?${query(period, { ...filters, status_group: group, cursor, limit: "12" })}`,
  ]);
  const summary = useApi<[Summary]>([
    `/admin/order-register/summary?${query(period, filters)}`,
  ]);
  const counts = summary.data?.[0];
  const rows = orders.data?.[0];
  // Keep the side panel on a row from the current page; otherwise show the first one.
  const current =
    pinned ??
    rows?.items.find((o) => o.id === selected?.id) ??
    rows?.items[0] ??
    null;

  /** Exact lookup (no date window), then the register row so the usual detail panel opens. */
  async function findByNumber() {
    const wanted = number_.trim();
    if (!wanted || finding) return;
    setFinding(true);
    try {
      const ref = await api<{ id: string; order_number: string }>(
        `/admin/orders/by-number/${encodeURIComponent(wanted)}`,
      );
      // The register only searches within a date range (at most a year), so use the order's own day.
      const detail = await api<{ order: { created_at: string } }>(
        `/admin/orders/${ref.id}`,
      );
      const created = new Date(detail.order.created_at).getTime();
      const day = (offset: number) =>
        new Date(created + offset * 86_400_000).toISOString().slice(0, 10);
      const found = await api<Page<Order>>(
        `/admin/order-register?${new URLSearchParams({ q: ref.order_number, from: day(-1), to: day(1), limit: "5" })}`,
      );
      const row = found.items.find((o) => o.id === ref.id);
      if (!row)
        throw new Error(`Found ${ref.order_number}, but could not load it.`);
      setLooked(row);
      setSelected(row);
      setNumber("");
    } catch (error) {
      actions.notify(
        error instanceof Error && /not found/i.test(error.message)
          ? `No order numbered ${wanted}.`
          : error instanceof Error
            ? error.message
            : "Could not look that order up.",
      );
    } finally {
      setFinding(false);
    }
  }

  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Orders views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="dash-button orders-export"
          onClick={() =>
            attempt(actions, async () => {
              const count = await exportData("order_register", period, {
                ...filters,
                status_group: group,
              });
              actions.notify(`${number(count)} matching orders exported.`);
            })
          }
        >
          <Download size={14} aria-hidden="true" /> Export matching orders
        </button>
      </div>

      {tab === "Order register" && (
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
                onClick={() => {
                  setGroup(g.group);
                  reset();
                }}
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
                  void findByNumber();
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
                  onChange={(e) => {
                    setSearch(e.target.value);
                    reset();
                  }}
                />
                <select
                  aria-label="Customer type"
                  value={business}
                  onChange={(e) => {
                    setBusiness(e.target.value);
                    reset();
                  }}
                >
                  <option value="">B2C + B2B</option>
                  <option value="INDIVIDUAL">B2C · individuals</option>
                  <option value="BUSINESS">B2B · businesses</option>
                </select>
                <select
                  aria-label="Payment method"
                  value={method}
                  onChange={(e) => {
                    setMethod(e.target.value);
                    reset();
                  }}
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
                  onChange={(e) => {
                    setTiming(e.target.value);
                    reset();
                  }}
                >
                  <option value="">Any timing</option>
                  <option value="PRE_DISPATCH">Pay before dispatch</option>
                  <option value="POST_DELIVERY">Pay after delivery</option>
                </select>
                <select
                  aria-label="Priority"
                  value={priority}
                  onChange={(e) => {
                    setPriority(e.target.value);
                    reset();
                  }}
                >
                  <option value="">Priority or normal</option>
                  <option value="true">Priority only</option>
                  <option value="false">Normal only</option>
                </select>
                <select
                  aria-label="Tips"
                  value={tipped}
                  onChange={(e) => {
                    setTipped(e.target.value);
                    reset();
                  }}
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
                        {rows.items.map((o) => (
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
                              )}
                              {Number(o.fare.tip_total) > 0 && (
                                <small>+{rupees(o.fare.tip_total)} tip</small>
                              )}
                            </td>
                            <td>
                              {!o.payment.method || o.payment.method === "NONE"
                                ? "—"
                                : label(o.payment.method)}
                              <small>{label(o.payment.status)}</small>
                            </td>
                            <td>
                              <StatusPill group={o.status_group} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pager
                    count={rows.total_count}
                    cursor={cursor}
                    next={rows.next_cursor}
                    onNext={(next) => setCursors([...cursors, next])}
                    onPrevious={() => setCursors(cursors.slice(0, -1))}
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
              />
            )}
          </div>
        </>
      )}

      {tab === "Refunds" && <RefundQueue actions={actions} />}

      {tab === "Admin actions" && (
        <AdminActions actions={actions} order={current} />
      )}
    </div>
  );
}

/** Every ops action on orders, newest first; scoped to one order when one is selected. */
function AdminActions({
  actions,
  order,
}: {
  actions: Actions;
  order: Order | null;
}) {
  const [scope, setScope] = useState<"order" | "all">(order ? "order" : "all");
  const params = new URLSearchParams({ entity_type: "order", limit: "50" });
  if (scope === "order" && order) params.set("entity_id", order.id);
  const state = useApi<[Page<AdminAction>]>([
    `/admin/admin-actions/feed?${params}`,
  ]);
  return (
    <DashCard
      title={
        scope === "order" && order
          ? `Admin actions · ${order.order_number}`
          : "Admin actions on orders"
      }
      sub="Who changed what, and why."
      action={
        order ? (
          <div className="dash-segmented">
            <button
              type="button"
              className={scope === "order" ? "active" : ""}
              onClick={() => setScope("order")}
            >
              This order
            </button>
            <button
              type="button"
              className={scope === "all" ? "active" : ""}
              onClick={() => setScope("all")}
            >
              All orders
            </button>
          </div>
        ) : undefined
      }
    >
      {!state.data ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : state.data[0].items.length === 0 ? (
        <p className="dash-empty">No admin actions recorded.</p>
      ) : (
        <table className="dash-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Action</th>
              <th>Reason</th>
              <th>By</th>
            </tr>
          </thead>
          <tbody>
            {state.data[0].items.map((a) => (
              <tr key={a.id}>
                <td className="orders-date">{dateTime(a.created_at)}</td>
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
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </DashCard>
  );
}
