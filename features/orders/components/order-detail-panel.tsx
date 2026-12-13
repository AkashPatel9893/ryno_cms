"use client";

import { useEffect, useMemo, useState } from "react";
import {
  api,
  dateTime,
  download,
  label,
  rupees,
  useApi,
  useEach,
  useWorkspace,
  type Actions,
  type AdminActionEntry,
  type Order,
} from "@/lib/cms/client";
import { attempt } from "@/components/cms/screen-utils";
import { DashCard } from "@/components/cms/ops-ui";
import { JsonDiffView } from "@/components/cms/json-diff";
import {
  assignDriverDialog,
  cancelOrderDialog,
  reassignDriverDialog,
  redispatchOrderDialog,
} from "./order-dialogs";
import { StatusPill } from "./order-status";

type Stop = {
  id: string;
  sequence_number: number;
  stop_type: string;
  contact_name: string;
  contact_phone: string;
  address_line_1: string;
  address_line_2?: string | null;
  landmark?: string | null;
  city?: string;
  postal_code?: string;
  instruction?: string | null;
  status: string;
};

type ConsignmentItem = {
  description: string;
  category: string;
  quantity: number;
  weight_kg: string | null;
};

type History = {
  from_status: string | null;
  to_status: string;
  actor_type: string;
  reason: string | null;
  created_at: string;
};

type Assignment = {
  id: string;
  driver_id: string;
  vehicle_id: string;
  source: string;
  status: string;
  assigned_at: string;
  release_reason: string | null;
};

type TripSummary = {
  id: string;
  trip_number: string;
  order_id: string;
  driver_id: string;
  status: string;
  attempt_number: number;
  created_at: string;
};

type TripStopExecution = {
  order_stop_id: string;
  sequence_number: number;
  stop_type: string;
  status: string;
  arrived_at: string | null;
  completed_at: string | null;
  waiting_seconds: number;
  waiting_started_at: string | null;
  waiting_ended_at: string | null;
  free_waiting_until: string | null;
  waiting_rate_per_minute: string | null;
  free_waiting_minutes_total: number | null;
  free_waiting_minutes_used: number | null;
};

type LiveTripDetail = {
  id: string;
  trip_number: string;
  status: string;
  current_stop_sequence: number;
  picked_up_at: string | null;
  completed_at: string | null;
  stops: TripStopExecution[];
};

type PaymentRow = {
  id: string;
  purpose: string;
  status: string;
  amount: string;
  refunded_amount: string;
};

type RefundRecord = {
  id: string;
  refund_reference: string;
  kind: string;
  destination: string;
  amount: string;
  currency: string;
  reason: string;
  status: string;
  requested_at: string;
  processed_at: string | null;
  failure_reason: string | null;
};

type PaymentDetail = {
  id: string;
  payment_reference: string;
  purpose: string;
  payment_method_type: string;
  provider: string;
  amount: string;
  refunded_amount: string;
  currency: string;
  status: string;
  paid_at: string | null;
  refunds: RefundRecord[];
};

type OrderCancellation = {
  fee_amount: string;
  refund_eligible: boolean;
  reason_code: string;
  cancelled_at: string;
};

type OrderDetail = {
  order: {
    id: string;
    status: string;
    payment_timing: string;
    chosen_payment_method?: string;
    currency?: string;
    active_trip_id?: string | null;
    picked_up_at?: string | null;
    delivered_at?: string | null;
    stops: Stop[];
    items?: ConsignmentItem[];
    payment: {
      method: string | null;
      status: string;
      paid_via: string | null;
      paid_at?: string | null;
    };
    cancellation: OrderCancellation | null;
  };
  history: History[];
  assignments?: Assignment[];
  trips?: TripSummary[];
  payments: PaymentRow[];
  admin_actions?: AdminActionEntry[];
};

type Driver = {
  first_name?: string;
  last_name?: string;
  driver_number?: string;
};

const PRESET_REASONS = [
  "Goods damaged",
  "Goods lost",
  "Order not completed",
  "Overcharged",
  "Driver misconduct",
  "Goodwill",
];
const CUSTOM_REASON = "__CUSTOM__";

const OPEN_RESERVING_STATUSES = new Set([
  "PENDING_APPROVAL",
  "REQUESTED",
  "PROCESSING",
  "FAILED",
  "NEEDS_ATTENTION",
]);

function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(rem).padStart(2, "0")}s`;
  return `${rem}s`;
}

function stopTone(status: string) {
  if (status === "COMPLETED") return "good";
  if (status === "FAILED") return "bad";
  if (["ARRIVED", "IN_SERVICE", "CODE_VERIFIED"].includes(status))
    return "live";
  return "wait";
}

function toPaise(amount: string | number) {
  const n = Number(amount);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Selected order: full route, consignment, live trip timers, assignments, audit diffs and refunds. */
export function OrderDetailPanel({
  order,
  actions,
  onAudit,
}: {
  order: Order;
  actions: Actions;
  onAudit: () => void;
}) {
  const { loaded, can, activeMarket } = useWorkspace();
  const currency = order.fare.currency || activeMarket?.currency || "INR";
  const tz = activeMarket?.timezone || "Asia/Kolkata";

  const state = useApi<[OrderDetail]>([`/admin/orders/${order.id}`]);
  const canDrivers = loaded && can("drivers.manage");
  const canOrders = !loaded || can("orders.manage");
  const canDispatch = !loaded || can("dispatch.manage");
  const canPaymentsRead = loaded && can("payments.read");
  const canRefund = !loaded || can("payments.refund");

  const driver = useApi<[Driver]>(
    [`/admin/drivers/${order.assigned_driver_id}`],
    Boolean(order.assigned_driver_id) &&
      !order.assigned_driver_name &&
      canDrivers,
  );
  const detail = state.data?.[0];
  const d = driver.data?.[0];

  const activeTripId =
    detail?.order.active_trip_id ?? detail?.trips?.at(-1)?.id ?? null;
  const terminal = ["DELIVERED", "CANCELLED", "FAILED"].includes(
    order.status_group,
  );

  // Fetch live trip execution timestamps & waiting timers whenever a trip exists.
  const tripState = useApi<[LiveTripDetail]>(
    activeTripId ? [`/trips/${activeTripId}`] : [],
    Boolean(activeTripId) && canOrders,
    terminal ? undefined : 15_000,
  );
  const liveTrip = tripState.data?.[0] ?? null;

  const hasLiveWaiting = Boolean(
    liveTrip?.stops.some((s) => s.waiting_started_at && !s.waiting_ended_at),
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!hasLiveWaiting) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasLiveWaiting]);

  // Fetch full payment detail (method, provider, open reserving refunds) for paid payments.
  const paidPayments = useMemo(
    () =>
      (detail?.payments ?? []).filter(
        (p) => p.status === "SUCCESS" || p.status === "PARTIALLY_REFUNDED",
      ),
    [detail?.payments],
  );
  const paymentDetails = useEach<PaymentDetail>(
    canPaymentsRead ? paidPayments.map((p) => `/payments/${p.id}`) : [],
  );
  const paymentDetailById = useMemo(
    () => new Map((paymentDetails ?? []).map((p) => [p.id, p])),
    [paymentDetails],
  );

  const [expandedActionId, setExpandedActionId] = useState<string | null>(null);

  const driverName = !order.assigned_driver_id
    ? "Not assigned"
    : order.assigned_driver_name
      ? order.assigned_driver_name
      : d
        ? [d.first_name, d.last_name].filter(Boolean).join(" ") ||
          d.driver_number ||
          "Assigned"
        : canDrivers
          ? "Loading…"
          : `Driver ${order.assigned_driver_id.slice(0, 8)}`;

  // Assignments and trips carry only ids; the assigned driver's name is known, so use it.
  const driverLabel = (id: string) =>
    id === order.assigned_driver_id && driverName !== "Loading…"
      ? driverName
      : `Driver ${id.slice(0, 8)}`;

  const stops = useMemo(
    () =>
      [...(detail?.order.stops ?? [])].sort(
        (a, b) => a.sequence_number - b.sequence_number,
      ),
    [detail?.order.stops],
  );
  const tripStopById = useMemo(
    () => new Map((liveTrip?.stops ?? []).map((s) => [s.order_stop_id, s])),
    [liveTrip?.stops],
  );
  const drops = stops.filter((s) => s.stop_type !== "PICKUP").length;

  // P0 Reassign Guard: backend strictly allows DRIVER_ASSIGNED / DRIVER_ARRIVED_AT_PICKUP (CONFIRMED), never ACTIVE.
  const canReassign =
    order.status_group === "CONFIRMED" &&
    (order.status === "DRIVER_ASSIGNED" ||
      order.status === "DRIVER_ARRIVED_AT_PICKUP");
  const canRedispatch =
    (order.status_group === "UNASSIGNED" && canDispatch) ||
    (canReassign && canOrders);

  // P0 Partial Refund & Cash Guard
  const refundInfo = (() => {
    if (!detail) return null;
    const isOrderCash =
      order.payment.method === "CASH" ||
      detail.order.payment.method === "CASH" ||
      detail.order.payment.paid_via === "cash";

    let sawCashPayment = false;
    for (const p of paidPayments) {
      const pd = paymentDetailById.get(p.id);
      const isCash =
        pd?.payment_method_type === "CASH" ||
        pd?.provider === "cash" ||
        (!pd && isOrderCash);
      if (isCash) {
        sawCashPayment = true;
        continue;
      }
      const openReservingPaise = (pd?.refunds ?? [])
        .filter(
          (r) =>
            r.kind !== "DUPLICATE_CAPTURE" &&
            OPEN_RESERVING_STATUSES.has(r.status),
        )
        .reduce((sum, r) => sum + toPaise(r.amount), 0);
      const totalPaise = toPaise(p.amount);
      const refundedPaise = toPaise(p.refunded_amount);
      const leftPaise = Math.max(
        0,
        totalPaise - refundedPaise - openReservingPaise,
      );
      return {
        kind: "online" as const,
        payment: p,
        paymentDetail: pd ?? null,
        leftPaise,
        openReservingPaise,
      };
    }

    if (sawCashPayment || (isOrderCash && order.payment.status === "PAID")) {
      return { kind: "cash" as const };
    }
    return null;
  })();

  const items = detail?.order.items ?? [];
  const assignments = detail?.assignments ?? [];
  const trips = detail?.trips ?? [];
  const adminActions = detail?.admin_actions ?? [];
  const cancellation = detail?.order.cancellation ?? null;

  return (
    <div className="order-side">
      <DashCard
        title={order.order_number}
        sub={`Status: ${label(order.status)}`}
        action={<StatusPill group={order.status_group} />}
      >
        <dl className="order-facts">
          <dt>Booked</dt>
          <dd>{dateTime(order.created_at, tz)}</dd>
          <dt>Customer</dt>
          <dd>
            {order.customer.display_name}
            <small>
              {order.customer.customer_type === "BUSINESS" ? "B2B" : "B2C"} ·{" "}
              {order.customer.phone_full ? (
                <a
                  href={`tel:${order.customer.phone_full}`}
                  className="underline decoration-dotted"
                >
                  {order.customer.phone_full}
                </a>
              ) : (
                order.customer.phone_masked
              )}
            </small>
          </dd>
          <dt>Route</dt>
          <dd>
            {order.route.pickup_label} → {order.route.drop_label}
            {drops > 1 && <small>{drops} drops</small>}
          </dd>
          <dt>Vehicle</dt>
          <dd>{order.vehicle_type.name}</dd>
          <dt>Driver</dt>
          <dd>{driverName}</dd>
          <dt>Fare</dt>
          <dd>
            {rupees(
              order.fare.final_amount ?? order.fare.quoted_amount,
              currency,
            )}
            {order.fare.final_amount &&
              order.fare.final_amount !== order.fare.quoted_amount && (
                <small>
                  Quoted {rupees(order.fare.quoted_amount, currency)}
                </small>
              )}
            {order.is_priority && (
              <small>
                Priority booking
                {Number(order.fare.priority_amount) > 0
                  ? ` · +${rupees(order.fare.priority_amount, currency)} in base fare`
                  : ""}
              </small>
            )}
            {Number(order.fare.tip_total) > 0 && (
              <small>
                Customer tip {rupees(order.fare.tip_total, currency)}
              </small>
            )}
          </dd>
          <dt>Payment</dt>
          <dd>
            {paymentLabel(order)}
            <small>
              {order.payment.timing === "POST_DELIVERY"
                ? "Pay after delivery"
                : "Pay before dispatch"}
              {detail?.order.chosen_payment_method
                ? ` · Chosen at booking: ${label(detail.order.chosen_payment_method)}`
                : ""}
            </small>
          </dd>
        </dl>

        <div className="order-actions">
          {order.status_group === "UNASSIGNED" && canOrders && (
            <button
              type="button"
              className="dash-button"
              onClick={() => assignDriverDialog(actions, order)}
            >
              Assign
            </button>
          )}
          {canReassign && canOrders && (
            <button
              type="button"
              className="dash-button"
              onClick={() => reassignDriverDialog(actions, order)}
            >
              Reassign
            </button>
          )}
          {canRedispatch && (
            <button
              type="button"
              className="dash-button"
              onClick={() => redispatchOrderDialog(actions, order)}
            >
              Re-dispatch
            </button>
          )}
          {!terminal && canOrders && (
            <button
              type="button"
              className="dash-button"
              onClick={() => cancelOrderDialog(actions, order)}
            >
              Cancel order
            </button>
          )}
          {order.status_group === "DELIVERED" && canOrders && (
            <button
              type="button"
              className="dash-button"
              onClick={() =>
                attempt(actions, async () => {
                  try {
                    await download(
                      `/admin/orders/${order.id}/invoice`,
                      `invoice-${order.order_number}.pdf`,
                    );
                  } catch {
                    throw new Error(
                      "No invoice for this order yet. Try again in a minute.",
                    );
                  }
                })
              }
            >
              Invoice PDF
            </button>
          )}
          <button type="button" className="dash-button" onClick={onAudit}>
            Audit
          </button>
        </div>
      </DashCard>

      {cancellation && (
        <DashCard title="Cancellation">
          <dl className="order-facts">
            <dt>Reason</dt>
            <dd>{label(cancellation.reason_code)}</dd>
            <dt>Fee</dt>
            <dd>{rupees(cancellation.fee_amount, currency)}</dd>
            <dt>Refundable</dt>
            <dd>
              {cancellation.refund_eligible ? "Eligible" : "Not eligible"}
            </dd>
            <dt>Cancelled at</dt>
            <dd>{dateTime(cancellation.cancelled_at, tz)}</dd>
          </dl>
        </DashCard>
      )}

      {detail && stops.length > 0 && (
        <DashCard
          title="Stops & trip execution"
          sub={
            liveTrip
              ? `Trip ${liveTrip.trip_number} · ${label(liveTrip.status)}`
              : `${stops.length} stop${stops.length === 1 ? "" : "s"}`
          }
        >
          <ol className="space-y-3">
            {stops.map((s) => {
              const exec = tripStopById.get(s.id);
              const isWaitingNow = Boolean(
                exec?.waiting_started_at && !exec.waiting_ended_at,
              );
              const liveWaitSeconds = isWaitingNow
                ? Math.max(
                    0,
                    Math.floor(
                      (now - new Date(exec!.waiting_started_at!).getTime()) /
                        1000,
                    ),
                  )
                : (exec?.waiting_seconds ?? 0);
              const billableNow =
                isWaitingNow &&
                exec?.free_waiting_until != null &&
                now > new Date(exec.free_waiting_until).getTime();

              return (
                <li
                  key={s.id}
                  className="rounded-lg border border-[var(--line)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      #{s.sequence_number} {label(s.stop_type)}
                    </span>
                    <span
                      className={
                        "order-pill " + stopTone(exec?.status ?? s.status)
                      }
                    >
                      {label(exec?.status ?? s.status)}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] font-medium">
                    {s.address_line_1}
                  </p>
                  {(s.address_line_2 ||
                    s.landmark ||
                    s.city ||
                    s.postal_code) && (
                    <small>
                      {[s.address_line_2, s.landmark, s.city, s.postal_code]
                        .filter(Boolean)
                        .join(", ")}
                    </small>
                  )}
                  <small className="mt-1">
                    Contact: {s.contact_name} ·{" "}
                    <a
                      href={`tel:${s.contact_phone}`}
                      className="underline decoration-dotted"
                    >
                      {s.contact_phone}
                    </a>
                  </small>
                  {s.instruction && (
                    <p className="mt-1.5 rounded bg-[var(--soft)] px-2 py-1 text-[11px]">
                      <strong>Instructions:</strong> {s.instruction}
                    </p>
                  )}
                  {exec && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
                      {exec.arrived_at && (
                        <span>Arrived: {dateTime(exec.arrived_at, tz)}</span>
                      )}
                      {exec.completed_at && (
                        <span>
                          Completed: {dateTime(exec.completed_at, tz)}
                        </span>
                      )}
                      {(isWaitingNow || liveWaitSeconds > 0) && (
                        <span
                          className={
                            billableNow
                              ? "font-semibold text-amber-700 dark:text-amber-300"
                              : ""
                          }
                        >
                          {isWaitingNow ? "Waiting now: " : "Waited: "}
                          {formatDuration(liveWaitSeconds)}
                          {exec.free_waiting_until && isWaitingNow
                            ? billableNow
                              ? ` · billable (${rupees(exec.waiting_rate_per_minute, currency)}/min)`
                              : ` · free until ${dateTime(exec.free_waiting_until, tz)}`
                            : ""}
                        </span>
                      )}
                      {exec.free_waiting_minutes_total != null && (
                        <span>
                          Free pool: {exec.free_waiting_minutes_used ?? 0}/
                          {exec.free_waiting_minutes_total} min used before stop
                        </span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </DashCard>
      )}

      {detail && items.length > 0 && (
        <DashCard
          title="Consignment"
          sub={`${items.length} item${items.length === 1 ? "" : "s"}`}
        >
          <ul className="dash-list">
            {items.map((item, idx) => (
              <li key={`${item.description}-${idx}`}>
                <span>
                  <strong>{item.description}</strong>
                  <small>{label(item.category)}</small>
                </span>
                <span className="orders-num">
                  ×{item.quantity}
                  {item.weight_kg != null && (
                    <small>{Number(item.weight_kg)} kg</small>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </DashCard>
      )}

      <DashCard title="Proof of delivery">
        <p className="dash-empty">
          Coming soon — POD photo and signature viewer will appear here once an
          admin POD media endpoint is available.
        </p>
      </DashCard>

      {detail && (assignments.length > 0 || trips.length > 0) && (
        <DashCard title="Assignments & trips">
          {assignments.length > 0 && (
            <div className="mb-3">
              <small className="mb-1.5 font-semibold uppercase tracking-wide">
                Driver assignments ({assignments.length})
              </small>
              <ul className="dash-list">
                {assignments.map((a) => (
                  <li key={a.id}>
                    <span>
                      <strong>{label(a.source)}</strong>
                      <small>
                        {driverLabel(a.driver_id)} · Vehicle ID{" "}
                        {a.vehicle_id.slice(0, 8)} ·{" "}
                        {dateTime(a.assigned_at, tz)}
                      </small>
                      {a.release_reason && (
                        <small>Released: {a.release_reason}</small>
                      )}
                    </span>
                    <span
                      className={
                        "order-pill " +
                        (a.status === "ACTIVE" ? "good" : "wait")
                      }
                    >
                      {label(a.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {trips.length > 0 && (
            <div>
              <small className="mb-1.5 font-semibold uppercase tracking-wide">
                Trip attempts ({trips.length})
              </small>
              <ul className="dash-list">
                {trips.map((t) => (
                  <li key={t.id}>
                    <span>
                      <strong>
                        {t.trip_number} (Attempt #{t.attempt_number})
                      </strong>
                      <small>
                        {driverLabel(t.driver_id)} · Started{" "}
                        {dateTime(t.created_at, tz)}
                      </small>
                      {liveTrip?.id === t.id &&
                        (liveTrip.picked_up_at || liveTrip.completed_at) && (
                          <small>
                            {liveTrip.picked_up_at
                              ? `Picked up ${dateTime(liveTrip.picked_up_at, tz)}`
                              : ""}
                            {liveTrip.picked_up_at && liveTrip.completed_at
                              ? " · "
                              : ""}
                            {liveTrip.completed_at
                              ? `Completed ${dateTime(liveTrip.completed_at, tz)}`
                              : ""}
                          </small>
                        )}
                    </span>
                    <span className="order-pill live">{label(t.status)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DashCard>
      )}

      <DashCard title="Timeline">
        {!detail ? (
          <p className="dash-empty">{state.error ?? "Loading…"}</p>
        ) : (
          <ol className="order-timeline">
            {detail.history.map((h) => (
              <li key={h.created_at + h.to_status}>
                <span className="order-timeline-title">
                  {label(h.to_status)}
                </span>
                <span className="order-timeline-meta">
                  {dateTime(h.created_at, tz)} ·{" "}
                  {label(h.actor_type).toLowerCase()}
                  {h.reason ? ` · ${h.reason}` : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </DashCard>

      {detail && adminActions.length > 0 && (
        <DashCard
          title="Order admin actions"
          sub={`${adminActions.length} audited intervention${adminActions.length === 1 ? "" : "s"}`}
        >
          <ul className="space-y-2">
            {adminActions.map((a) => {
              const expanded = expandedActionId === a.id;
              const hasDiff = Boolean(a.before_state || a.after_state);
              return (
                <li
                  key={a.id}
                  className="rounded-lg border border-[var(--line)] p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <strong>{label(a.action_type)}</strong>{" "}
                      <span className="order-pill">{label(a.entity_type)}</span>
                      <small>
                        {dateTime(a.created_at, tz)} ·{" "}
                        {a.admin_name || `Staff ${a.admin_user_id.slice(0, 8)}`}
                      </small>
                      {a.reason && <p className="mt-1">{a.reason}</p>}
                    </div>
                    {hasDiff && (
                      <button
                        type="button"
                        className="dash-button"
                        aria-expanded={expanded}
                        onClick={() =>
                          setExpandedActionId(expanded ? null : a.id)
                        }
                      >
                        {expanded ? "Hide diff" : "Diff"}
                      </button>
                    )}
                  </div>
                  {expanded && (
                    <div className="mt-2">
                      <JsonDiffView
                        before={a.before_state}
                        after={a.after_state}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </DashCard>
      )}

      {canRefund && refundInfo?.kind === "cash" && (
        <DashCard title="Refund">
          <p className="dash-empty">
            Cash orders are refunded offline. No online gateway refund can be
            issued for cash collections.
          </p>
        </DashCard>
      )}

      {canRefund && refundInfo?.kind === "online" && (
        <RefundCard
          key={`${refundInfo.payment.id}:${refundInfo.leftPaise}`}
          payment={refundInfo.payment}
          paymentDetail={refundInfo.paymentDetail}
          leftPaise={refundInfo.leftPaise}
          openReservingPaise={refundInfo.openReservingPaise}
          currency={currency}
          actions={actions}
          orderId={order.id}
          orderNumber={order.order_number}
        />
      )}
    </div>
  );
}

function paymentLabel(order: Order) {
  const method =
    !order.payment.method || order.payment.method === "NONE"
      ? "No method yet"
      : order.payment.method;
  if (order.payment.gateway_status === "REFUNDED")
    return `Refunded · ${method}`;
  if (order.payment.gateway_status === "PARTIALLY_REFUNDED")
    return `Partially refunded · ${method}`;
  return `${label(order.payment.status)} · ${method}`;
}

/** Full or partial refund of one captured online payment, subtracting processed & open reserving refunds. */
function RefundCard({
  payment,
  paymentDetail,
  leftPaise,
  openReservingPaise,
  currency,
  actions,
  orderId,
  orderNumber,
}: {
  payment: PaymentRow;
  paymentDetail: PaymentDetail | null;
  leftPaise: number;
  openReservingPaise: number;
  currency: string;
  actions: Actions;
  orderId: string;
  orderNumber: string;
}) {
  const left = leftPaise / 100;
  const openReserving = openReservingPaise / 100;
  const [mode, setMode] = useState<"full" | "partial">("full");
  const [amount, setAmount] = useState(left.toFixed(2));
  const [reasonChoice, setReasonChoice] = useState(PRESET_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [destination, setDestination] = useState<"" | "SOURCE" | "WALLET">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One key per refund attempt: a retry after a network error can't create a second refund.
  const [key, setKey] = useState(() => crypto.randomUUID());

  const parsedAmount = mode === "full" ? left : Number(amount);
  const roundedPaise =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? Math.round(parsedAmount * 100)
      : 0;
  const formattedValue = (roundedPaise / 100).toFixed(2);
  const amountInvalid =
    roundedPaise < 1 ||
    roundedPaise > leftPaise ||
    Number(formattedValue) > Number(left.toFixed(2));

  const effectiveReason =
    reasonChoice === CUSTOM_REASON
      ? customReason.trim()
      : `${reasonChoice} (${orderNumber})`;
  const maxReasonLen = destination ? 255 : 500;
  const reasonInvalid =
    effectiveReason.length < 3 || effectiveReason.length > maxReasonLen;
  const invalid = leftPaise <= 0 || amountInvalid || reasonInvalid;

  const subParts = [
    `${rupees(left.toFixed(2), currency)} refundable of ${rupees(payment.amount, currency)}`,
  ];
  if (Number(payment.refunded_amount) > 0) {
    subParts.push(
      `${rupees(payment.refunded_amount, currency)} already refunded`,
    );
  }
  if (openReservingPaise > 0) {
    subParts.push(
      `${rupees(openReserving.toFixed(2), currency)} reserved in open refunds`,
    );
  }

  return (
    <DashCard title="Refund" sub={subParts.join(" · ")}>
      {leftPaise <= 0 ? (
        <p className="dash-empty">
          No refundable balance remaining.
          {openReservingPaise > 0
            ? ` ${rupees(openReserving.toFixed(2), currency)} is currently reserved by open refunds (manage in Orders → Refunds).`
            : ""}
        </p>
      ) : (
        <>
          <div
            className="dash-segmented"
            role="radiogroup"
            aria-label="Refund type"
          >
            {(["full", "partial"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                className={mode === m ? "active" : ""}
                onClick={() => setMode(m)}
              >
                {m === "full" ? "Full" : "Partial"}
              </button>
            ))}
          </div>

          <div className="order-refund-fields">
            <label>
              <span>Amount ({currency})</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                max={left.toFixed(2)}
                value={mode === "full" ? left.toFixed(2) : amount}
                disabled={mode === "full"}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label>
              <span>Reason</span>
              <select
                value={reasonChoice}
                onChange={(e) => setReasonChoice(e.target.value)}
              >
                {PRESET_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value={CUSTOM_REASON}>Custom reason…</option>
              </select>
            </label>
            {reasonChoice === CUSTOM_REASON && (
              <label style={{ gridColumn: "1 / -1" }}>
                <span>Custom reason (3–{maxReasonLen} chars)</span>
                <input
                  type="text"
                  maxLength={maxReasonLen}
                  placeholder="Explain why this refund is being issued"
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                />
              </label>
            )}
            <label style={{ gridColumn: "1 / -1" }}>
              <span>Destination</span>
              <select
                value={destination}
                onChange={(e) =>
                  setDestination(e.target.value as "" | "SOURCE" | "WALLET")
                }
              >
                <option value="">Customer preference (default)</option>
                <option value="SOURCE">Original payment source (SOURCE)</option>
                <option value="WALLET">Customer RYNO wallet (WALLET)</option>
              </select>
            </label>
          </div>

          {paymentDetail?.refunds && paymentDetail.refunds.length > 0 && (
            <div className="mt-2">
              <small>
                Existing refunds on this payment:{" "}
                {paymentDetail.refunds
                  .map(
                    (r) =>
                      `${rupees(r.amount, r.currency)} (${label(r.status)})`,
                  )
                  .join(", ")}
              </small>
            </div>
          )}

          {error && (
            <p className="order-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="button"
            className="button primary order-refund-submit"
            disabled={busy || invalid}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                if (destination) {
                  const res = await api<RefundRecord>(
                    `/payments/${payment.id}/refunds`,
                    {
                      method: "POST",
                      headers: { "Idempotency-Key": key },
                      body: JSON.stringify({
                        ...(mode === "partial"
                          ? { amount: formattedValue }
                          : {}),
                        reason: effectiveReason,
                        destination,
                      }),
                    },
                  );
                  setKey(crypto.randomUUID());
                  actions.refresh();
                  actions.notify(
                    res.status === "PENDING_APPROVAL"
                      ? `Refund of ${rupees(formattedValue, currency)} to ${label(destination)} sent for approval (Orders → Refunds).`
                      : `Refund of ${rupees(formattedValue, currency)} to ${label(destination)} requested (${res.refund_reference}).`,
                  );
                } else {
                  const res = await api<{
                    approval_required: boolean;
                    your_limit: string | null;
                  }>(`/admin/orders/${orderId}/refunds`, {
                    method: "POST",
                    headers: { "Idempotency-Key": key },
                    body: JSON.stringify({
                      ...(mode === "partial" ? { amount: formattedValue } : {}),
                      reason: effectiveReason,
                    }),
                  });
                  setKey(crypto.randomUUID());
                  actions.refresh();
                  actions.notify(
                    res.approval_required
                      ? `${rupees(formattedValue, currency)} is above your limit${res.your_limit ? ` of ${rupees(res.your_limit, currency)}` : ""}. Sent for approval (Orders → Refunds).`
                      : `Refund of ${rupees(formattedValue, currency)} requested for ${orderNumber}.`,
                  );
                }
              } catch (e) {
                setError(e instanceof Error ? e.message : "Refund failed.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy
              ? "Requesting…"
              : `Issue ${rupees(roundedPaise > 0 ? formattedValue : "0", currency)} refund`}
          </button>
        </>
      )}
    </DashCard>
  );
}
