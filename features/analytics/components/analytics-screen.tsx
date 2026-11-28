"use client";
import {
  dateLabel,
  label,
  number,
  query,
  rupees,
  useApi,
  type Aggregate,
  type Page,
  type Point,
  type Row,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import {
  ColumnChart,
  DashCard,
  KpiRow,
  RankBars,
} from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";

type DriverMetric = Row & {
  period_delivered_count: number;
  period_fare_revenue: string | null;
};
type DispatchSla = {
  median_seconds_to_assign: number | null;
  p90_seconds_to_assign: number | null;
  offer_acceptance_rate: string | null;
  orders: number;
  by_zone: {
    zone_id: string | null;
    zone_name: string | null;
    median_seconds_to_assign: number | null;
    p90_seconds_to_assign: number | null;
    offer_acceptance_rate: string | null;
    orders: number;
  }[];
};
const secs = (v: number | null) =>
  v == null
    ? "N/A"
    : v < 1
      ? "under 1s"
      : v < 10
        ? `${v.toFixed(1)}s`
        : v < 90
          ? `${Math.round(v)}s`
          : `${Math.floor(v / 60)}m ${String(Math.round(v % 60)).padStart(2, "0")}s`;
const pct = (v: string | null) =>
  v == null ? "—" : `${Math.round(Number(v) * 100)}%`;

type Data = [
  Aggregate<{
    gross_fare_revenue: string;
    bookings_count: number;
    delivered_count: number;
  }>,
  Aggregate<{ series: Point[]; total: string }>,
  Aggregate<{ series: { date: string; bookings_count: number }[] }>,
  Aggregate<{ items: Row[] }>,
  Aggregate<{
    items: { name: string; bookings_count: number; share_percent: number }[];
  }>,
  Aggregate<Page<DriverMetric>>,
  Aggregate<{
    items: Row[];
    average_rating: string | null;
    rating_count: number;
  }>,
  Aggregate<{
    total: number;
    items: { actor_type: string; reason_code: string; count: number }[];
  }>,
];

const short = (v: number) =>
  v >= 100_000
    ? `${(v / 100_000).toFixed(1)}L`
    : v >= 1000
      ? `${(v / 1000).toFixed(1)}k`
      : String(Math.round(v));
const day = (date: string) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export function AnalyticsScreen({ period, actions }: ScreenProps) {
  const state = useApi<Data>(
    [
      "overview",
      "revenue",
      "demand",
      "customers",
      "areas",
      "drivers",
      "ratings",
      "cancellations",
    ].map(
      (name) => `/admin/analytics/${name}?${query(period, { limit: "7" })}`,
    ),
  );
  const sla = useApi<[Aggregate<never> & DispatchSla]>([
    `/admin/analytics/dispatch-sla?${query(period)}`,
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [
    overview,
    revenue,
    demand,
    customers,
    areas,
    drivers,
    ratings,
    cancellations,
  ] = state.data;
  const bookings = overview.data.bookings_count;
  const cancelRate = bookings
    ? Math.round((cancellations.data.total / bookings) * 100)
    : null;
  const delivered = overview.data.delivered_count;
  const avgFare =
    delivered && delivered > 0
      ? Number(overview.data.gross_fare_revenue) / delivered
      : null;

  return (
    <div className="orders">
      <KpiRow
        items={[
          {
            label: "Revenue",
            value: rupees(overview.data.gross_fare_revenue),
            note: `Delivered fares · ${dateLabel(period)}`,
          },
          {
            label: "Bookings",
            value: number(bookings),
            note: "Every status, by booking date",
          },
          {
            label: "Average fare",
            value: avgFare == null ? "—" : rupees(avgFare.toFixed(2)),
            note: `Across ${number(delivered)} delivered orders`,
          },
          {
            label: "Cancellation rate",
            value: cancelRate == null ? "—" : `${cancelRate}%`,
            note: `${number(cancellations.data.total)} cancelled`,
          },
          {
            label: "Average rating",
            value: ratings.data.average_rating
              ? `${Number(ratings.data.average_rating).toFixed(1)} / 5`
              : "—",
            note: ratings.data.rating_count
              ? `${number(ratings.data.rating_count)} rating${ratings.data.rating_count === 1 ? "" : "s"}`
              : "No ratings yet",
          },
        ]}
      />

      <DashCard
        title="Dispatch speed"
        sub="How fast orders get a driver, and how often drivers accept."
      >
        {!sla.data ? (
          <LoadState error={sla.error} retry={actions.refresh} inline />
        ) : sla.data[0].orders === 0 ? (
          <p className="dash-empty">No dispatched orders in this period.</p>
        ) : (
          <>
            <dl className="order-facts">
              <dt>Median time to assign</dt>
              <dd>{secs(sla.data[0].median_seconds_to_assign)}</dd>
              <dt>Slowest 10% (p90)</dt>
              <dd>{secs(sla.data[0].p90_seconds_to_assign)}</dd>
              <dt>Offers accepted</dt>
              <dd>{pct(sla.data[0].offer_acceptance_rate)}</dd>
              <dt>Orders counted</dt>
              <dd>{number(sla.data[0].orders)}</dd>
            </dl>
            {sla.data[0].by_zone.length > 0 && (
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Zone</th>
                    <th>Orders</th>
                    <th>Median</th>
                    <th>p90</th>
                    <th>Accepted</th>
                  </tr>
                </thead>
                <tbody>
                  {sla.data[0].by_zone.map((z) => (
                    <tr key={z.zone_id ?? "none"}>
                      <td>{z.zone_name ?? "No zone"}</td>
                      <td className="orders-num">{number(z.orders)}</td>
                      <td>{secs(z.median_seconds_to_assign)}</td>
                      <td>{secs(z.p90_seconds_to_assign)}</td>
                      <td>{pct(z.offer_acceptance_rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </DashCard>

      <div className="dash-grid">
        <DashCard
          title="Revenue per day"
          sub={`${rupees(revenue.data.total)} from delivered orders`}
        >
          <ColumnChart
            label="Revenue per day"
            format={short}
            axisLabel="Each bar is one day (day of the month)"
            points={revenue.data.series.map((p) => ({
              label: String(new Date(p.date).getUTCDate()),
              value: Number(p.amount ?? 0),
              title: `${day(p.date)} · ${rupees(p.amount ?? 0)} from ${p.bookings_count} ${p.bookings_count === 1 ? "order" : "orders"}`,
            }))}
          />
        </DashCard>
        <DashCard title="Bookings per day" sub="By booking date, market days">
          <ColumnChart
            axisLabel="Each bar is one day (day of the month)"
            points={demand.data.series.map((p) => ({
              label: String(new Date(p.date).getUTCDate()),
              value: p.bookings_count,
              title: `${day(p.date)} · ${p.bookings_count} ${p.bookings_count === 1 ? "booking" : "bookings"}`,
            }))}
          />
        </DashCard>
      </div>

      <div className="dash-grid">
        <DashCard title="Busiest pickup areas" sub="Share of bookings">
          {areas.data.items.length === 0 ? (
            <p className="dash-empty">No pickup areas in this period.</p>
          ) : (
            <RankBars
              rows={areas.data.items.map((a) => ({
                label: a.name,
                value: a.bookings_count,
                display: `${number(a.bookings_count)} · ${a.share_percent}%`,
              }))}
            />
          )}
        </DashCard>
        <DashCard
          title="Why rides get cancelled"
          sub={`${number(cancellations.data.total)} cancellations`}
        >
          {cancellations.data.items.length === 0 ? (
            <p className="dash-empty">No cancellations in this period.</p>
          ) : (
            <RankBars
              rows={cancellations.data.items.map((c) => ({
                label: `${label(c.reason_code)} · ${label(c.actor_type).toLowerCase()}`,
                value: c.count,
                display: number(c.count),
              }))}
            />
          )}
        </DashCard>
      </div>

      <div className="dash-grid">
        <DashCard title="Top customers" sub="By delivered fare revenue">
          {customers.data.items.length === 0 ? (
            <p className="dash-empty">No customer revenue in this period.</p>
          ) : (
            <table className="dash-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Customer</th>
                  <th>Delivered</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {customers.data.items.map((r) => (
                  <tr key={String(r.id ?? r.display_name)}>
                    <td className="orders-num">{String(r.revenue_rank)}</td>
                    <td>
                      <strong>{String(r.display_name)}</strong>
                      <small>
                        {r.customer_type === "BUSINESS" ? "B2B" : "B2C"}
                      </small>
                    </td>
                    <td className="orders-num">
                      {number(r.period_delivered_count)}
                    </td>
                    <td className="orders-num">
                      {rupees(r.period_fare_revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DashCard>
        <DashCard
          title="Top drivers"
          sub="Deliveries in the period · lifetime rating"
        >
          {drivers.data.items.length === 0 ? (
            <p className="dash-empty">No deliveries in this period.</p>
          ) : (
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Driver</th>
                  <th>Delivered</th>
                  <th>Fares</th>
                  <th>Rating</th>
                </tr>
              </thead>
              <tbody>
                {drivers.data.items.map((r) => (
                  <tr key={String(r.id ?? r.driver_number)}>
                    <td>
                      <strong>
                        {[r.first_name, r.last_name].filter(Boolean).join(" ")}
                      </strong>
                      <small>{String(r.driver_number)}</small>
                    </td>
                    <td className="orders-num">
                      {number(r.period_delivered_count)}
                    </td>
                    <td className="orders-num">
                      {r.period_fare_revenue == null
                        ? "—"
                        : rupees(r.period_fare_revenue)}
                    </td>
                    <td className="orders-num">
                      {r.rating == null
                        ? "—"
                        : `★ ${Number(r.rating).toFixed(1)}`}
                      {r.rating_count ? (
                        <small>
                          {number(r.rating_count)} rating
                          {Number(r.rating_count) === 1 ? "" : "s"}
                        </small>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DashCard>
      </div>

      <div className="dash-grid">
        <DashCard
          title="Latest ratings"
          sub="What customers said after delivery"
        >
          {ratings.data.items.length === 0 ? (
            <p className="dash-empty">No ratings in this period.</p>
          ) : (
            <ul className="drivers-docs">
              {ratings.data.items.slice(0, 7).map((r, i) => (
                <li key={String(r.order_number) + i}>
                  <div>
                    <strong>{String(r.order_number)}</strong>
                    <small>
                      {r.comment ? String(r.comment) : "No comment"}
                    </small>
                  </div>
                  <span
                    className={
                      "order-pill " +
                      (Number(r.rating) >= 4
                        ? "good"
                        : Number(r.rating) <= 2
                          ? "bad"
                          : "wait")
                    }
                  >
                    ★ {String(r.rating)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </DashCard>
      </div>
    </div>
  );
}
