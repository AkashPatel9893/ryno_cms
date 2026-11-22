"use client";
import { useState } from "react";
import {
  api,
  dateTime,
  download,
  label,
  rupees,
  useApi,
  type Actions,
  type Order,
} from "@/lib/cms/client";
import { attempt } from "@/components/cms/screen-utils";
import { DashCard } from "@/components/cms/ops-ui";
import {
  assignDriverDialog,
  cancelOrderDialog,
  reassignDriverDialog,
} from "./order-dialogs";
import { StatusPill } from "./order-status";

type Stop = {
  stop_type: string;
  address_line_1: string;
  contact_name: string | null;
};
type History = {
  from_status: string | null;
  to_status: string;
  actor_type: string;
  reason: string | null;
  created_at: string;
};
type PaymentRow = {
  id: string;
  purpose: string;
  status: string;
  amount: string;
  refunded_amount: string;
};
type OrderDetail = {
  order: {
    payment_timing: string;
    stops: Stop[];
    payment: { method: string; status: string; paid_via: string | null };
    cancellation: { reason_code?: string; actor_type?: string } | null;
  };
  history: History[];
  payments: PaymentRow[];
};
type Driver = {
  first_name?: string;
  last_name?: string;
  driver_number?: string;
};

const reasons = [
  "Goods damaged",
  "Goods lost",
  "Order not completed",
  "Overcharged",
  "Driver misconduct",
  "Goodwill",
];

/** Selected order: who, where and how much, then its actions, its timeline and a refund form. */
export function OrderDetailPanel({
  order,
  actions,
  onAudit,
}: {
  order: Order;
  actions: Actions;
  onAudit: () => void;
}) {
  const state = useApi<[OrderDetail]>([`/admin/orders/${order.id}`]);
  const driver = useApi<[Driver]>(
    [`/admin/drivers/${order.assigned_driver_id}`],
    Boolean(order.assigned_driver_id) && !order.assigned_driver_name,
  );
  const detail = state.data?.[0];
  const d = driver.data?.[0];
  const driverName = !order.assigned_driver_id
    ? "Not assigned"
    : order.assigned_driver_name
      ? order.assigned_driver_name
      : d
        ? [d.first_name, d.last_name].filter(Boolean).join(" ") ||
          d.driver_number ||
          "Assigned"
        : "Loading…";
  const terminal = ["DELIVERED", "CANCELLED", "FAILED"].includes(
    order.status_group,
  );
  const drops =
    detail?.order.stops.filter((s) => s.stop_type !== "PICKUP").length ?? 0;
  const refundable = detail?.payments.find(
    (p) =>
      p.status === "SUCCESS" &&
      Number(p.amount) - Number(p.refunded_amount) > 0,
  );

  return (
    <div className="order-side">
      <DashCard
        title={order.order_number}
        action={<StatusPill group={order.status_group} />}
      >
        <dl className="order-facts">
          <dt>Booked</dt>
          <dd>{dateTime(order.created_at)}</dd>
          <dt>Customer</dt>
          <dd>
            {order.customer.display_name}
            <small>
              {order.customer.customer_type === "BUSINESS" ? "B2B" : "B2C"} ·{" "}
              {order.customer.phone_full || order.customer.phone_masked}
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
            {rupees(order.fare.final_amount ?? order.fare.quoted_amount)}
            {order.is_priority && (
              <small>
                Priority booking
                {Number(order.fare.priority_amount) > 0
                  ? ` · +${rupees(order.fare.priority_amount)} in base fare`
                  : ""}
              </small>
            )}
            {Number(order.fare.tip_total) > 0 && (
              <small>Customer tip {rupees(order.fare.tip_total)}</small>
            )}
          </dd>
          <dt>Payment</dt>
          <dd>
            {paymentLabel(order)}
            <small>
              {order.payment.timing === "POST_DELIVERY"
                ? "Pay after delivery"
                : "Pay before dispatch"}
            </small>
          </dd>
        </dl>
        <div className="order-actions">
          {order.status_group === "UNASSIGNED" && (
            <button
              type="button"
              className="dash-button"
              onClick={() => assignDriverDialog(actions, order)}
            >
              Assign
            </button>
          )}
          {["CONFIRMED", "ACTIVE"].includes(order.status_group) && (
            <button
              type="button"
              className="dash-button"
              onClick={() => reassignDriverDialog(actions, order)}
            >
              Reassign
            </button>
          )}
          {!terminal && (
            <button
              type="button"
              className="dash-button"
              onClick={() => cancelOrderDialog(actions, order)}
            >
              Cancel order
            </button>
          )}
          {order.status_group === "DELIVERED" && (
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
                  {dateTime(h.created_at)} · {label(h.actor_type).toLowerCase()}
                  {h.reason ? ` · ${h.reason}` : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </DashCard>

      {refundable && (
        <RefundCard
          key={refundable.id}
          payment={refundable}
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
  return `${label(order.payment.status)} · ${method}`;
}

/** Full or partial refund of one successful payment. The backend caps it at what's left to refund. */
function RefundCard({
  payment,
  actions,
  orderId,
  orderNumber,
}: {
  payment: PaymentRow;
  actions: Actions;
  orderId: string;
  orderNumber: string;
}) {
  const left = Number(payment.amount) - Number(payment.refunded_amount);
  const [mode, setMode] = useState<"full" | "partial">("full");
  const [amount, setAmount] = useState(left.toFixed(2));
  const [reason, setReason] = useState(reasons[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One key per refund attempt: a retry after a network error can't create a second refund.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const value = mode === "full" ? left : Number(amount);
  const invalid = !(value > 0) || value > left + 0.001;

  return (
    <DashCard
      title="Refund"
      sub={`${rupees(left)} refundable of ${rupees(payment.amount)}`}
    >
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
          <span>Amount (₹)</span>
          <input
            type="number"
            min="1"
            step="0.01"
            max={left}
            value={mode === "full" ? left.toFixed(2) : amount}
            disabled={mode === "full"}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label>
          <span>Reason</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      </div>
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
            const res = await api<{
              approval_required: boolean;
              your_limit: string | null;
            }>(`/admin/orders/${orderId}/refunds`, {
              method: "POST",
              headers: { "Idempotency-Key": key },
              body: JSON.stringify({
                ...(mode === "partial" ? { amount: value.toFixed(2) } : {}),
                reason: `${reason} (${orderNumber})`,
              }),
            });
            setKey(crypto.randomUUID());
            actions.refresh();
            actions.notify(
              res.approval_required
                ? `${rupees(value)} is above your limit${res.your_limit ? ` of ${rupees(res.your_limit)}` : ""}. Sent for approval (Orders → Refunds).`
                : `Refund of ${rupees(value)} requested for ${orderNumber}.`,
            );
          } catch (e) {
            setError(e instanceof Error ? e.message : "Refund failed.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Requesting…" : `Issue ${rupees(value || 0)} refund`}
      </button>
    </DashCard>
  );
}
