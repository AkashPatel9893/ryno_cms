"use client";
import {
  dateTime,
  label,
  number,
  phoneOf,
  query,
  rupees,
  useApi,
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

/** Selected customer: profile, period numbers and their latest orders. */
export function CustomerSidePanel({
  customer,
  period,
  actions,
}: {
  customer: Customer;
  period: ScreenProps["period"];
  actions: Actions;
}) {
  // The order register has no customer filter yet: search by the customer's phone, keep only their orders.
  const digits = (customer.phone_full ?? "").replace(/\D/g, "").slice(-10);
  const orders = useApi<[Page<Order>]>(
    [`/admin/order-register?${query(period, { q: digits, limit: "20" })}`],
    digits.length === 10,
  );
  const recent =
    orders.data?.[0].items
      .filter((o) => o.customer.id === customer.id)
      .slice(0, 5) ?? [];

  return (
    <div className="order-side">
      <DashCard
        title={customer.display_name}
        action={
          <span
            className={
              "order-pill " + (customer.status === "ACTIVE" ? "good" : "bad")
            }
          >
            {label(customer.status)}
          </span>
        }
      >
        <dl className="order-facts">
          <dt>Customer no.</dt>
          <dd>{customer.customer_number}</dd>
          <dt>Phone</dt>
          <dd>{phoneOf(customer)}</dd>
          <dt>Email</dt>
          <dd>{customer.email || "—"}</dd>
          <dt>Type</dt>
          <dd>
            {customer.customer_type === "BUSINESS"
              ? "Business (B2B)"
              : "Individual (B2C)"}
          </dd>
          <dt>Joined</dt>
          <dd>{dateTime(customer.created_at)}</dd>
          <dt>Orders</dt>
          <dd>
            {number(customer.period_bookings_count)} booked ·{" "}
            {number(customer.period_delivered_count)} delivered
          </dd>
          <dt>Spent</dt>
          <dd>
            {customer.period_fare_revenue == null
              ? "—"
              : rupees(customer.period_fare_revenue)}
          </dd>
        </dl>
        <div className="order-actions">
          {customer.phone_full && (
            <a className="dash-button" href={`tel:${customer.phone_full}`}>
              Call
            </a>
          )}
        </div>
      </DashCard>

      <DashCard title="Recent orders" sub="In the selected period.">
        {!digits ? (
          <p className="dash-empty">
            Needs the full phone number to look up orders.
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
