"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  api,
  createIdempotencyKey,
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
import {
  statusGroupFor,
  StatusPill,
  TERMINAL_ORDER_STATUSES,
} from "./order-status";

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
  payment_method_type?: string | null;
  status: string;
  amount: string;
  refunded_amount: string;
};

export type PaymentSplit = {
  total: string;
  wallet_part: string;
  cash_part: string;
  hold_status: string;
  payment_split_mode: string | null;
};

type WalletHold = {
  amount: string;
  status: string;
  captured_amount: string | null;
  released_amount: string;
  release_reason: string | null;
  captured_at: string | null;
  released_at: string | null;
  created_at: string;
};

type DeliveryFailure = {
  reason_code?: string | null;
  reason: string | null;
  failed_at: string;
};

type MyRating = {
  rating: number;
  comment: string | null;
  rated_at: string;
};

type RefundableLeg = {
  payment: PaymentRow;
  paymentDetail: PaymentDetail | null;
  methodType: string | null;
  leftPaise: number;
  openReservingPaise: number;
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
    order_number?: string;
    status: string;
    payment_timing: string;
    chosen_payment_method?: string;
    payment_split?: PaymentSplit | null;
    billing_gstin?: string | null;
    delivery_failure?: DeliveryFailure | null;
    my_rating?: MyRating | null;
    currency?: string;
    quoted_amount?: string;
    final_amount?: string | null;
    tip_total?: string | null;
    assigned_driver_id?: string | null;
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
  wallet_hold?: WalletHold | null;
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

const PAYMENT_WAIT_ORDER_STATUSES = new Set([
  "AWAITING_PAYMENT",
  "PAYMENT_PENDING",
]);
const PENDING_PAYMENT_STATUSES = new Set(["CREATED", "PENDING"]);
const TERMINAL_TRIP_STATUSES = new Set(["DELIVERED", "CANCELLED", "FAILED"]);
const PAYMENT_POLL_MS = 5_000;
const ACTIVE_POLL_MS = 10_000;

/**
 * Live polling cadence for an open order detail panel:
 * - 5s while waiting on payment settlement (order awaiting/pending payment or any CREATED/PENDING payment leg)
 * - 10s while the order is otherwise active / in-progress
 * - disabled (`undefined`) once terminal with no pending payments
 */
function orderDetailPollMs(
  order: Order,
  detail?: OrderDetail,
): number | undefined {
  const status = detail?.order.status ?? order.status;
  const hasPendingPayment = (detail?.payments ?? []).some((p) =>
    PENDING_PAYMENT_STATUSES.has(p.status),
  );
  if (PAYMENT_WAIT_ORDER_STATUSES.has(status) || hasPendingPayment) {
    return PAYMENT_POLL_MS;
  }
  if (!TERMINAL_ORDER_STATUSES.has(status)) {
    return ACTIVE_POLL_MS;
  }
  return undefined;
}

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
  onLiveChange,
}: {
  order: Order;
  actions: Actions;
  onAudit: () => void;
  onLiveChange?: () => void;
}) {
  const { loaded, can, activeMarket } = useWorkspace();
  const currency = order.fare.currency || activeMarket?.currency || "INR";
  const tz = activeMarket?.timezone || "Asia/Kolkata";

  const state = useApi<[OrderDetail]>(
    [`/admin/orders/${order.id}`],
    true,
    (data) => orderDetailPollMs(order, data?.[0]),
  );
  const canDrivers = loaded && can("drivers.manage");
  const canOrders = !loaded || can("orders.manage");
  const canDispatch = !loaded || can("dispatch.manage");
  const canPaymentsRead = loaded && can("payments.read");
  const canRefund = !loaded || can("payments.refund");

  const detail = state.data?.[0];
  const effectiveStatus = detail?.order.status ?? order.status;
  const effectiveStatusGroup = detail?.order.status
    ? statusGroupFor(detail.order.status)
    : order.status_group;
  const effectiveDriverId =
    detail?.order.assigned_driver_id !== undefined
      ? detail.order.assigned_driver_id
      : order.assigned_driver_id;
  const knownDriverName =
    effectiveDriverId && effectiveDriverId === order.assigned_driver_id
      ? order.assigned_driver_name
      : null;

  const driver = useApi<[Driver]>(
    effectiveDriverId ? [`/admin/drivers/${effectiveDriverId}`] : [],
    Boolean(effectiveDriverId) && !knownDriverName && canDrivers,
  );
  const d = driver.data?.[0];

  const terminal = TERMINAL_ORDER_STATUSES.has(effectiveStatus);
  const pollMs = orderDetailPollMs(order, detail);

  const activeTripId =
    detail?.order.active_trip_id ?? detail?.trips?.at(-1)?.id ?? null;
  const latestTrip = activeTripId
    ? (detail?.trips?.find((t) => t.id === activeTripId) ??
      detail?.trips?.at(-1) ??
      null)
    : null;
  const hasActiveTrip = Boolean(
    activeTripId &&
    (!terminal ||
      Boolean(detail?.order.active_trip_id) ||
      (latestTrip != null && !TERMINAL_TRIP_STATUSES.has(latestTrip.status))),
  );
  const tripPollMs = hasActiveTrip ? pollMs : undefined;

  // Fetch live trip execution timestamps & waiting timers whenever a trip exists.
  const tripState = useApi<[LiveTripDetail]>(
    activeTripId ? [`/trips/${activeTripId}`] : [],
    Boolean(activeTripId) && canOrders,
    tripPollMs,
  );
  const liveTrip = tripState.data?.[0] ?? null;

  // If the order detail poll catches a trip status change (e.g. settled -> DELIVERED), refresh trip once.
  const syncedTripStatus = latestTrip?.status ?? null;
  const { refetch: refetchTrip } = tripState;
  const lastSyncedTripRef = useRef("");
  useEffect(() => {
    if (
      !activeTripId ||
      !canOrders ||
      !syncedTripStatus ||
      !liveTrip ||
      liveTrip.id !== activeTripId ||
      liveTrip.status === syncedTripStatus
    ) {
      return;
    }
    const syncKey = `${activeTripId}:${syncedTripStatus}`;
    if (lastSyncedTripRef.current === syncKey) return;
    lastSyncedTripRef.current = syncKey;
    void refetchTrip();
  }, [activeTripId, canOrders, syncedTripStatus, liveTrip, refetchTrip]);

  // Notify parent list when a live poll observes a status or payment transition on the same order.
  const detailSnapshotKey = detail
    ? `${detail.order.status}|${detail.order.payment.status}|${detail.order.assigned_driver_id ?? ""}|${detail.payments.map((p) => `${p.id}:${p.status}`).join(",")}`
    : "";
  const prevDetailSnapshotRef = useRef<{ orderId: string; key: string } | null>(
    null,
  );
  const onLiveChangeRef = useRef(onLiveChange);
  useEffect(() => {
    onLiveChangeRef.current = onLiveChange;
  }, [onLiveChange]);
  useEffect(() => {
    if (!detailSnapshotKey) return;
    const prev = prevDetailSnapshotRef.current;
    if (prev && prev.orderId === order.id && prev.key !== detailSnapshotKey) {
      onLiveChangeRef.current?.();
    }
    prevDetailSnapshotRef.current = {
      orderId: order.id,
      key: detailSnapshotKey,
    };
  }, [detailSnapshotKey, order.id]);

  const effectivePayment: Order["payment"] = useMemo(() => {
    const dp = detail?.order.payment;
    if (!dp) return order.payment;
    const latestPaymentRow = detail.payments.at(-1);
    const liveGatewayStatus =
      detail.payments.some((p) => p.status === "REFUNDED") &&
      detail.payments.every(
        (p) =>
          p.status === "REFUNDED" ||
          p.status === "FAILED" ||
          p.status === "CANCELLED",
      )
        ? "REFUNDED"
        : detail.payments.some(
              (p) =>
                p.status === "PARTIALLY_REFUNDED" || p.status === "REFUNDED",
            )
          ? "PARTIALLY_REFUNDED"
          : (latestPaymentRow?.status ?? order.payment.gateway_status);
    return {
      ...order.payment,
      method: dp.method ?? order.payment.method,
      timing: detail.order.payment_timing || order.payment.timing,
      status: dp.status || order.payment.status,
      gateway_status: liveGatewayStatus,
      paid_at: dp.paid_at ?? order.payment.paid_at,
    };
  }, [detail, order.payment]);

  const effectiveOrder: Order = useMemo(
    () => ({
      ...order,
      status: effectiveStatus,
      status_group: effectiveStatusGroup,
      assigned_driver_id: effectiveDriverId,
      assigned_driver_name: knownDriverName,
      fare: {
        ...order.fare,
        quoted_amount: detail?.order.quoted_amount ?? order.fare.quoted_amount,
        final_amount:
          detail?.order.final_amount !== undefined
            ? detail.order.final_amount
            : order.fare.final_amount,
        tip_total:
          detail?.order.tip_total !== undefined
            ? detail.order.tip_total
            : order.fare.tip_total,
      },
      payment: effectivePayment,
    }),
    [
      order,
      detail,
      effectiveStatus,
      effectiveStatusGroup,
      effectiveDriverId,
      knownDriverName,
      effectivePayment,
    ],
  );

  const refreshing = state.fetching || tripState.fetching;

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

  const driverName = !effectiveDriverId
    ? "Not assigned"
    : knownDriverName
      ? knownDriverName
      : d
        ? [d.first_name, d.last_name].filter(Boolean).join(" ") ||
          d.driver_number ||
          "Assigned"
        : canDrivers
          ? "Loading…"
          : `Driver ${effectiveDriverId.slice(0, 8)}`;

  // Assignments and trips carry only ids; the assigned driver's name is known, so use it.
  const driverLabel = (id: string) =>
    id === effectiveDriverId && driverName !== "Loading…"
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
    effectiveStatusGroup === "CONFIRMED" &&
    (effectiveStatus === "DRIVER_ASSIGNED" ||
      effectiveStatus === "DRIVER_ARRIVED_AT_PICKUP");
  const canRedispatch =
    (effectiveStatusGroup === "UNASSIGNED" && canDispatch) ||
    (canReassign && canOrders);

  // P0 Partial Refund, Multi-Leg & Cash Guard (PR #34 §16.3)
  const refundInfo = (() => {
    if (!detail) return null;
    const isOrderCash =
      effectivePayment.method === "CASH" ||
      detail.order.payment.method === "CASH" ||
      detail.order.payment.paid_via === "cash";

    let sawCashPayment = false;
    const legs: RefundableLeg[] = [];
    for (const p of paidPayments) {
      const pd = paymentDetailById.get(p.id);
      const methodType =
        pd?.payment_method_type ?? p.payment_method_type ?? null;
      const isCash =
        methodType === "CASH" ||
        pd?.provider === "cash" ||
        (!methodType &&
          !pd &&
          p.purpose !== "ORDER_WALLET_PART" &&
          isOrderCash);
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
      legs.push({
        payment: p,
        paymentDetail: pd ?? null,
        methodType,
        leftPaise,
        openReservingPaise,
      });
    }

    if (legs.length > 0) {
      return {
        kind: "online" as const,
        legs,
        hasCashLeg: sawCashPayment,
      };
    }

    if (sawCashPayment || (isOrderCash && effectivePayment.status === "PAID")) {
      return { kind: "cash" as const };
    }
    return null;
  })();

  const items = detail?.order.items ?? [];
  const assignments = detail?.assignments ?? [];
  const trips = detail?.trips ?? [];
  const adminActions = detail?.admin_actions ?? [];
  const cancellation = detail?.order.cancellation ?? null;
  const paymentSplit = detail?.order.payment_split ?? null;
  const walletHold = detail?.wallet_hold ?? null;
  const deliveryFailure = detail?.order.delivery_failure ?? null;
  const myRating = detail?.order.my_rating ?? null;
  const billingGstin = detail?.order.billing_gstin ?? null;

  return (
    <div className="order-side">
      <DashCard
        title={order.order_number}
        sub={`Status: ${label(effectiveStatus)}`}
        action={
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {pollMs != null && (
              <span
                className="order-pill good"
                title={`Auto-refreshing every ${pollMs / 1000}s`}
              >
                <span
                  className="live-dot motion-safe:animate-pulse"
                  style={{
                    width: 6,
                    height: 6,
                    background: "currentColor",
                  }}
                  aria-hidden="true"
                />
                Live · updating
              </span>
            )}
            <StatusPill group={effectiveStatusGroup} />
          </div>
        }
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
              effectiveOrder.fare.final_amount ??
                effectiveOrder.fare.quoted_amount,
              currency,
            )}
            {effectiveOrder.fare.final_amount &&
              effectiveOrder.fare.final_amount !==
                effectiveOrder.fare.quoted_amount && (
                <small>
                  Quoted {rupees(effectiveOrder.fare.quoted_amount, currency)}
                </small>
              )}
            {effectiveOrder.is_priority && (
              <small>
                Priority booking
                {Number(effectiveOrder.fare.priority_amount) > 0
                  ? ` · +${rupees(effectiveOrder.fare.priority_amount, currency)} in base fare`
                  : ""}
              </small>
            )}
            {Number(effectiveOrder.fare.tip_total) > 0 && (
              <small>
                Customer tip {rupees(effectiveOrder.fare.tip_total, currency)}
              </small>
            )}
          </dd>
          <dt>Payment</dt>
          <dd>
            {paymentLabel(effectiveOrder, paymentSplit)}
            <small>
              {effectiveOrder.payment.timing === "POST_DELIVERY"
                ? "Pay after delivery"
                : "Pay before dispatch"}
              {detail?.order.chosen_payment_method
                ? ` · Chosen at booking: ${label(detail.order.chosen_payment_method)}`
                : ""}
            </small>
          </dd>
          {billingGstin && (
            <>
              <dt>Billing GSTIN</dt>
              <dd className="font-mono text-xs">{billingGstin}</dd>
            </>
          )}
          {myRating && (
            <>
              <dt>Customer rating</dt>
              <dd>
                <strong>{myRating.rating} / 5 ★</strong>
                {myRating.comment ? <small>{myRating.comment}</small> : null}
                <small>Rated {dateTime(myRating.rated_at, tz)}</small>
              </dd>
            </>
          )}
        </dl>

        <div className="order-actions">
          {effectiveStatusGroup === "UNASSIGNED" && canOrders && (
            <button
              type="button"
              className="dash-button"
              onClick={() => assignDriverDialog(actions, effectiveOrder)}
            >
              Assign
            </button>
          )}
          {canReassign && canOrders && (
            <button
              type="button"
              className="dash-button"
              onClick={() => reassignDriverDialog(actions, effectiveOrder)}
            >
              Reassign
            </button>
          )}
          {canRedispatch && (
            <button
              type="button"
              className="dash-button"
              onClick={() => redispatchOrderDialog(actions, effectiveOrder)}
            >
              Re-dispatch
            </button>
          )}
          {!terminal && canOrders && (
            <button
              type="button"
              className="dash-button"
              onClick={() => cancelOrderDialog(actions, effectiveOrder)}
            >
              Cancel order
            </button>
          )}
          {effectiveStatusGroup === "DELIVERED" && canOrders && (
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
          <button
            type="button"
            className="dash-button inline-flex items-center gap-1.5"
            onClick={actions.refresh}
            disabled={refreshing}
            aria-busy={refreshing}
          >
            <RefreshCw
              size={13}
              aria-hidden="true"
              className={refreshing ? "motion-safe:animate-spin" : undefined}
            />
            {refreshing ? "Refreshing…" : "Refresh"}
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

      {deliveryFailure && (
        <DashCard title="Delivery failure">
          <dl className="order-facts">
            <dt>Reason</dt>
            <dd>
              {deliveryFailure.reason ||
                (deliveryFailure.reason_code
                  ? label(deliveryFailure.reason_code)
                  : "—")}
            </dd>
            {deliveryFailure.reason_code && deliveryFailure.reason && (
              <>
                <dt>Code</dt>
                <dd>{label(deliveryFailure.reason_code)}</dd>
              </>
            )}
            <dt>Failed at</dt>
            <dd>{dateTime(deliveryFailure.failed_at, tz)}</dd>
          </dl>
        </DashCard>
      )}

      {(paymentSplit || walletHold) && (
        <DashCard
          title="Payment split & wallet hold"
          action={
            walletHold ? (
              <span className={"order-pill " + holdTone(walletHold.status)}>
                {label(walletHold.status)}
              </span>
            ) : paymentSplit ? (
              <span
                className={"order-pill " + holdTone(paymentSplit.hold_status)}
              >
                {label(paymentSplit.hold_status)}
              </span>
            ) : undefined
          }
        >
          <dl className="order-facts">
            {paymentSplit && (
              <>
                <dt>Split mode</dt>
                <dd>
                  {paymentSplit.payment_split_mode === "wallet"
                    ? "RYNO Wallet (full fare)"
                    : paymentSplit.payment_split_mode === "split"
                      ? "Wallet + remainder on delivery"
                      : "Hold released"}
                </dd>
                <dt>Total fare</dt>
                <dd>{rupees(paymentSplit.total, currency)}</dd>
                <dt>Wallet part</dt>
                <dd>{rupees(paymentSplit.wallet_part, currency)}</dd>
                <dt>Remainder part</dt>
                <dd>{rupees(paymentSplit.cash_part, currency)}</dd>
              </>
            )}
            {walletHold && (
              <>
                <dt>Wallet held</dt>
                <dd>
                  {rupees(walletHold.amount, currency)}
                  <small>Held {dateTime(walletHold.created_at, tz)}</small>
                </dd>
                {walletHold.captured_amount != null && (
                  <>
                    <dt>Captured</dt>
                    <dd>
                      {rupees(walletHold.captured_amount, currency)}
                      {walletHold.captured_at && (
                        <small>{dateTime(walletHold.captured_at, tz)}</small>
                      )}
                    </dd>
                  </>
                )}
                {Number(walletHold.released_amount) > 0 && (
                  <>
                    <dt>Released</dt>
                    <dd>
                      {rupees(walletHold.released_amount, currency)}
                      {walletHold.release_reason && (
                        <small>{label(walletHold.release_reason)}</small>
                      )}
                      {walletHold.released_at && (
                        <small>{dateTime(walletHold.released_at, tz)}</small>
                      )}
                    </dd>
                  </>
                )}
              </>
            )}
          </dl>
        </DashCard>
      )}

      {detail && detail.payments.length > 0 && (
        <DashCard
          title="Payment legs"
          sub={`${detail.payments.length} payment record${detail.payments.length === 1 ? "" : "s"}`}
        >
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Purpose</th>
                  <th>Method</th>
                  <th>Amount</th>
                  <th>Refunded</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {detail.payments.map((p) => {
                  const pd = paymentDetailById.get(p.id);
                  const methodType =
                    p.payment_method_type ?? pd?.payment_method_type ?? null;
                  return (
                    <tr key={p.id}>
                      <td>{paymentPurposeLabel(p.purpose)}</td>
                      <td>
                        {methodType === "WALLET"
                          ? "RYNO Wallet"
                          : methodType
                            ? label(methodType)
                            : "—"}
                      </td>
                      <td className="orders-num">
                        {rupees(p.amount, currency)}
                      </td>
                      <td className="orders-num">
                        {Number(p.refunded_amount) > 0
                          ? rupees(p.refunded_amount, currency)
                          : "—"}
                      </td>
                      <td>
                        <span
                          className={
                            "order-pill " + paymentStatusTone(p.status)
                          }
                        >
                          {label(p.status)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
          key={refundInfo.legs
            .map((l) => `${l.payment.id}:${l.leftPaise}`)
            .join("|")}
          legs={refundInfo.legs}
          hasCashLeg={refundInfo.hasCashLeg}
          currency={currency}
          actions={actions}
          orderId={order.id}
          orderNumber={order.order_number}
        />
      )}
    </div>
  );
}

function holdTone(status: string) {
  if (status === "CAPTURED") return "good";
  if (status === "HELD") return "live";
  return "wait";
}

function paymentStatusTone(status: string) {
  if (status === "SUCCESS") return "good";
  if (status === "PARTIALLY_REFUNDED" || status === "REFUNDED") return "wait";
  if (status === "FAILED" || status === "CANCELLED") return "bad";
  return "live";
}

function paymentPurposeLabel(purpose: string) {
  if (purpose === "ORDER_WALLET_PART") return "Wallet part";
  if (purpose === "ORDER_POSTPAYMENT") return "Post-delivery";
  if (purpose === "ORDER_PREPAYMENT") return "Prepayment";
  return label(purpose);
}

/**
 * Formats an order's payment method across wallet-only, wallet+remainder split, and standard orders
 * so 100%-wallet bookings never appear as "—" or "No method yet" (PR #34 §16.3).
 */
export function formatOrderPaymentMethod(
  payment: Order["payment"],
  paymentSplit?: PaymentSplit | null,
): string | null {
  const walletPart = Number(
    paymentSplit?.wallet_part ?? payment.wallet_part ?? 0,
  );
  const cashPart =
    paymentSplit != null
      ? Number(paymentSplit.cash_part)
      : payment.cash_part != null
        ? Number(payment.cash_part)
        : null;
  const rawMethod =
    payment.method && payment.method !== "NONE" ? payment.method : null;

  if (walletPart > 0) {
    if (
      paymentSplit?.payment_split_mode === "wallet" ||
      (!rawMethod && (cashPart == null || cashPart <= 0))
    ) {
      return "RYNO Wallet";
    }
    if (rawMethod) {
      return rawMethod === "WALLET"
        ? "RYNO Wallet"
        : `Wallet + ${label(rawMethod)}`;
    }
    if (cashPart != null && cashPart > 0) {
      return "Wallet + Cash";
    }
    return "RYNO Wallet";
  }

  if (rawMethod) {
    return rawMethod === "WALLET" ? "RYNO Wallet" : label(rawMethod);
  }
  return null;
}

function paymentLabel(order: Order, paymentSplit?: PaymentSplit | null) {
  const method =
    formatOrderPaymentMethod(order.payment, paymentSplit) ?? "No method yet";
  if (order.payment.gateway_status === "REFUNDED")
    return `Refunded · ${method}`;
  if (order.payment.gateway_status === "PARTIALLY_REFUNDED")
    return `Partially refunded · ${method}`;
  return `${label(order.payment.status)} · ${method}`;
}

/**
 * Full or partial refund across one or more non-cash payment legs (e.g. WALLET + UPI),
 * guaranteeing the displayed button amount always matches the exact backend refund scope.
 */
function RefundCard({
  legs,
  hasCashLeg,
  currency,
  actions,
  orderId,
  orderNumber,
}: {
  legs: RefundableLeg[];
  hasCashLeg: boolean;
  currency: string;
  actions: Actions;
  orderId: string;
  orderNumber: string;
}) {
  const isMultiLeg = legs.length > 1;
  const totalLeftPaise = legs.reduce((s, l) => s + l.leftPaise, 0);
  const totalCapturedPaise = legs.reduce(
    (s, l) => s + toPaise(l.payment.amount),
    0,
  );
  const totalRefundedPaise = legs.reduce(
    (s, l) => s + toPaise(l.payment.refunded_amount),
    0,
  );
  const totalOpenReservingPaise = legs.reduce(
    (s, l) => s + l.openReservingPaise,
    0,
  );

  const [targetId, setTargetId] = useState<string>(() =>
    isMultiLeg ? "ALL" : legs[0].payment.id,
  );
  const selectedLeg =
    targetId === "ALL"
      ? null
      : (legs.find((l) => l.payment.id === targetId) ?? legs[0]);

  const activeLeftPaise =
    targetId === "ALL" ? totalLeftPaise : (selectedLeg?.leftPaise ?? 0);
  const activeOpenReservingPaise =
    targetId === "ALL"
      ? totalOpenReservingPaise
      : (selectedLeg?.openReservingPaise ?? 0);
  const left = activeLeftPaise / 100;
  const openReserving = activeOpenReservingPaise / 100;

  const [mode, setMode] = useState<"full" | "partial">("full");
  const [amount, setAmount] = useState((activeLeftPaise / 100).toFixed(2));
  const [reasonChoice, setReasonChoice] = useState(PRESET_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [destination, setDestination] = useState<"" | "SOURCE" | "WALLET">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One key per refund attempt: a retry after a network error can't create a second refund.
  const [key, setKey] = useState(() => createIdempotencyKey());

  // Multi-leg specific-leg selection OR explicit destination override uses POST /payments/{id}/refunds.
  const usePaymentEndpoint =
    (isMultiLeg && targetId !== "ALL") || Boolean(destination && selectedLeg);

  const parsedAmount = mode === "full" ? left : Number(amount);
  const roundedPaise =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? Math.round(parsedAmount * 100)
      : 0;
  const formattedValue = (roundedPaise / 100).toFixed(2);
  const amountInvalid =
    roundedPaise < 1 ||
    roundedPaise > activeLeftPaise ||
    Number(formattedValue) > Number(left.toFixed(2));

  const effectiveReason =
    reasonChoice === CUSTOM_REASON
      ? customReason.trim()
      : `${reasonChoice} (${orderNumber})`;
  const maxReasonLen = usePaymentEndpoint ? 255 : 500;
  const reasonInvalid =
    effectiveReason.length < 3 || effectiveReason.length > maxReasonLen;
  const invalid = activeLeftPaise <= 0 || amountInvalid || reasonInvalid;

  const subParts = [
    `${rupees((totalLeftPaise / 100).toFixed(2), currency)} refundable of ${rupees((totalCapturedPaise / 100).toFixed(2), currency)}`,
  ];
  if (totalRefundedPaise > 0) {
    subParts.push(
      `${rupees((totalRefundedPaise / 100).toFixed(2), currency)} already refunded`,
    );
  }
  if (totalOpenReservingPaise > 0) {
    subParts.push(
      `${rupees((totalOpenReservingPaise / 100).toFixed(2), currency)} reserved in open refunds`,
    );
  }

  const allExistingRefunds =
    targetId === "ALL"
      ? legs.flatMap((l) => l.paymentDetail?.refunds ?? [])
      : (selectedLeg?.paymentDetail?.refunds ?? []);

  function selectTarget(nextId: string) {
    setTargetId(nextId);
    const nextLeftPaise =
      nextId === "ALL"
        ? totalLeftPaise
        : (legs.find((l) => l.payment.id === nextId)?.leftPaise ?? 0);
    setMode("full");
    setAmount((nextLeftPaise / 100).toFixed(2));
    if (nextId === "ALL") setDestination("");
    setError("");
    setKey(createIdempotencyKey());
  }

  return (
    <DashCard title="Refund" sub={subParts.join(" · ")}>
      {hasCashLeg && (
        <p className="drivers-hint mb-2">
          Cash collected by the driver is refunded offline; only non-cash
          payment legs can be refunded here.
        </p>
      )}

      {isMultiLeg && (
        <div className="mb-3 space-y-2 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2.5 text-xs">
          <div className="font-semibold text-[var(--ink)]">
            Split non-cash legs ({legs.length})
          </div>
          <ul className="m-0 list-none space-y-1 p-0">
            {legs.map((leg) => {
              const methodLabel =
                leg.methodType === "WALLET"
                  ? "RYNO Wallet"
                  : leg.methodType
                    ? label(leg.methodType)
                    : "Online";
              return (
                <li
                  key={leg.payment.id}
                  className="flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    <strong>{paymentPurposeLabel(leg.payment.purpose)}</strong>{" "}
                    ({methodLabel})
                  </span>
                  <span className="font-mono">
                    {rupees((leg.leftPaise / 100).toFixed(2), currency)} left /{" "}
                    {rupees(leg.payment.amount, currency)}
                  </span>
                </li>
              );
            })}
          </ul>
          <label className="flex flex-col gap-1 pt-1">
            <span className="text-[var(--muted)]">Refund scope</span>
            <select
              aria-label="Refund scope"
              value={targetId}
              disabled={busy}
              onChange={(e) => selectTarget(e.target.value)}
            >
              <option value="ALL">
                All non-cash legs (
                {rupees((totalLeftPaise / 100).toFixed(2), currency)})
              </option>
              {legs.map((leg) => {
                const methodLabel =
                  leg.methodType === "WALLET"
                    ? "RYNO Wallet"
                    : leg.methodType
                      ? label(leg.methodType)
                      : "Online";
                return (
                  <option key={leg.payment.id} value={leg.payment.id}>
                    {paymentPurposeLabel(leg.payment.purpose)} ({methodLabel}) ·{" "}
                    {rupees((leg.leftPaise / 100).toFixed(2), currency)}{" "}
                    refundable
                  </option>
                );
              })}
            </select>
          </label>
        </div>
      )}

      {activeLeftPaise <= 0 ? (
        <p className="dash-empty">
          No refundable balance remaining
          {isMultiLeg && targetId !== "ALL" ? " on this payment leg" : ""}.
          {activeOpenReservingPaise > 0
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
                value={targetId === "ALL" ? "" : destination}
                disabled={busy || targetId === "ALL"}
                onChange={(e) =>
                  setDestination(e.target.value as "" | "SOURCE" | "WALLET")
                }
              >
                <option value="">Customer preference (default)</option>
                <option value="SOURCE">Original payment source (SOURCE)</option>
                <option value="WALLET">Customer RYNO wallet (WALLET)</option>
              </select>
              {targetId === "ALL" && (
                <small className="drivers-hint">
                  Pick a single payment leg above to override destination.
                </small>
              )}
            </label>
          </div>

          {allExistingRefunds.length > 0 && (
            <div className="mt-2">
              <small>
                Existing refunds:{" "}
                {allExistingRefunds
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
                if (usePaymentEndpoint && selectedLeg) {
                  const res = await api<RefundRecord>(
                    `/payments/${selectedLeg.payment.id}/refunds`,
                    {
                      method: "POST",
                      headers: { "Idempotency-Key": key },
                      body: JSON.stringify({
                        ...(mode === "partial"
                          ? { amount: formattedValue }
                          : {}),
                        reason: effectiveReason,
                        ...(destination ? { destination } : {}),
                      }),
                    },
                  );
                  setKey(createIdempotencyKey());
                  actions.refresh();
                  const destText = destination
                    ? ` to ${label(destination)}`
                    : "";
                  actions.notify(
                    res.status === "PENDING_APPROVAL"
                      ? `Refund of ${rupees(formattedValue, currency)}${destText} sent for approval (Orders → Refunds).`
                      : `Refund of ${rupees(formattedValue, currency)}${destText} requested (${res.refund_reference}).`,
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
                  setKey(createIdempotencyKey());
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
