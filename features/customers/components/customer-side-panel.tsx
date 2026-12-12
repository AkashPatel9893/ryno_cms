"use client";
import {
  dateTime,
  label,
  number,
  phoneOf,
  query,
  rupees,
  useApi,
  useWorkspace,
  type Actions,
  type Order,
  type Page,
} from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { StatusPill } from "@/features/orders/components/order-status";

/** One row of `GET /admin/customers`. */
export type Customer = {
  id: string;
  customer_number: string;
  display_name: string;
  customer_type: string;
  status: string;
  phone_masked: string;
  phone_full?: string | null;
  email: string | null;
  created_at: string;
  period_bookings_count: number;
  period_delivered_count: number;
  period_fare_revenue: string | null;
};

/** Selected customer: profile, period numbers and their latest orders via `customer_id`. */
export function CustomerSidePanel({
  customer,
  period,
  actions,
}: {
  customer: Customer;
  period: ScreenProps["period"];
  actions: Actions;
}) {
  const { can, loaded } = useWorkspace();
  const canOrders = loaded && can("orders.manage");

  // Fresh numbers for this customer (same fields as the list row, which shows until it loads).
  const detail = useApi<[Customer]>([
    `/admin/customers/${customer.id}?${query(period)}`,
  ]);
  const c = detail.data?.[0] ?? customer;

  // Query orders directly by customer_id (no phone-digit workaround required).
  const orders = useApi<[Page<Order>]>(
    [
      `/admin/order-register?${query(period, {
        customer_id: customer.id,
        limit: "10",
      })}`,
    ],
    canOrders,
  );
  const recent = orders.data?.[0].items.slice(0, 8) ?? [];

  return (
    <div className="order-side">
      <DashCard
        title={c.display_name}
        action={
          <span
            className={"order-pill " + (c.status === "ACTIVE" ? "good" : "bad")}
          >
            {label(c.status)}
          </span>
        }
      >
        <dl className="order-facts">
          <dt>Customer no.</dt>
          <dd>{c.customer_number}</dd>
          <dt>Phone</dt>
          <dd>{phoneOf(c)}</dd>
          <dt>Email</dt>
          <dd>{c.email || "—"}</dd>
          <dt>Type</dt>
          <dd>
            {c.customer_type === "BUSINESS"
              ? "Business (B2B)"
              : "Individual (B2C)"}
          </dd>
          <dt>Joined</dt>
          <dd>{dateTime(c.created_at)}</dd>
          <dt>Orders</dt>
          <dd>
            {number(c.period_bookings_count)} booked ·{" "}
            {number(c.period_delivered_count)} delivered
          </dd>
          <dt>Spent</dt>
          <dd>
            {c.period_fare_revenue == null
              ? "—"
              : rupees(c.period_fare_revenue)}
          </dd>
        </dl>
        <div className="order-actions">
          {c.phone_full && (
            <a className="dash-button" href={`tel:${c.phone_full}`}>
              Call
            </a>
          )}
        </div>
      </DashCard>

      <DashCard title="Recent orders" sub="In the selected period.">
        {!canOrders ? (
          <p className="dash-empty">
            Requires <code>orders.manage</code> permission to view orders.
          </p>
        ) : !orders.data ? (
          <p className="dash-empty">{orders.error ?? "Loading…"}</p>
        ) : recent.length === 0 ? (
          <p className="dash-empty">No orders in this period.</p>
        ) : (
          <ul className="drivers-docs">
            {recent.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  className="customers-order"
                  onClick={() =>
                    actions.inspect(o.order_number, `/admin/orders/${o.id}`)
                  }
                >
                  <strong>{o.order_number}</strong>
                  <small>
                    {o.route.pickup_label} → {o.route.drop_label}
                  </small>
                </button>
                <div className="customers-order-side">
                  <span className="orders-num">
                    {rupees(o.fare.final_amount ?? o.fare.quoted_amount)}
                  </span>
                  <StatusPill group={o.status_group} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </DashCard>
    </div>
  );
}
