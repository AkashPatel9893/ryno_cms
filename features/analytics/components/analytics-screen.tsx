"use client";

import { useState } from "react";
import {
  dateLabel,
  dateTime,
  label,
  number,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Aggregate,
  type Page,
  type Point,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import {
  ColumnChart,
  DashCard,
  KpiRow,
  RankBars,
} from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";

type OverviewData = {
  gross_fare_revenue: string | null;
  revenue_change_percent: string | null;
  bookings_count: number;
  bookings_change_percent: string | null;
  delivered_count: number;
  average_rating: string | null;
  rating_count: number;
};

type RevenueData = {
  series: Point[];
  total: string | null;
  comparison_total: string | null;
  revenue_change_percent: string | null;
};

type DemandPoint = { date: string; bookings_count: number };
type DemandData = {
  series: DemandPoint[];
  total_bookings_count: number;
  comparison_bookings_count: number;
  bookings_change_percent: string | null;
  peak: DemandPoint | null;
};

type AreasData = {
  basis: string;
  total_bookings_count: number;
  items: {
    pin_code: string;
    name: string;
    bookings_count: number;
    share_percent: string | number;
  }[];
  unclassified_count: number;
};

type CancellationsData = {
  basis: string;
  total: number;
  bookings_count: number;
  cancellation_rate_percent: string | null;
  by_actor: {
    actor_type: string;
    count: number;
    percent: string | null;
  }[];
  items: {
    actor_type: string;
    reason_code: string;
    count: number;
    percent: string;
  }[];
};

type CustomerRankItem = {
  id: string;
  customer_number: string;
  display_name: string;
  customer_type: string;
  phone_masked: string;
  phone_full?: string | null;
  revenue_rank: number;
  period_delivered_count: number;
  period_fare_revenue: string | null;
};

type CustomerRankingPage = Page<CustomerRankItem> & {
  rank_basis: "FARE_REVENUE" | "DELIVERED_COUNT" | string;
};

type DriverRankItem = {
  id: string;
  driver_number: string;
  first_name: string;
  last_name: string | null;
  delivery_rank: number;
  period_delivered_count: number;
  period_fare_revenue: string | null;
  rejected_offers_count: number;
  rating: string | null;
  rating_count: number;
};

type RatingItem = {
  id: string;
  order_id: string;
  order_number: string;
  driver: {
    id: string;
    driver_number: string;
    first_name: string;
    last_name: string | null;
  };
  customer: {
    id: string;
    customer_number: string;
    display_name: string;
    phone_masked: string;
    phone_full?: string | null;
  };
  rating: number;
  comment: string | null;
  rated_at: string;
};

type RatingsPage = Page<RatingItem> & {
  average_rating: string | null;
  rating_count: number;
  distribution: Record<string, number>;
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

type CoreData = [
  Aggregate<OverviewData>,
  Aggregate<RevenueData>,
  Aggregate<DemandData>,
  Aggregate<AreasData>,
  Aggregate<CancellationsData>,
];

const ANALYTICS_TABS = ["Overview", "Customers", "Drivers", "Ratings"] as const;
type AnalyticsTab = (typeof ANALYTICS_TABS)[number];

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

const short = (v: number) =>
  v >= 100_000
    ? `${(v / 100_000).toFixed(1)}L`
    : v >= 1000
      ? `${(v / 1000).toFixed(1)}k`
      : String(Math.round(v));

const day = (date: string) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function formatDelta(value: string | number | null | undefined): string | null {
  if (value == null) return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return `${num > 0 ? "+" : ""}${num.toFixed(1)}% vs prior period`;
}

function niceMax(value: number) {
  if (value <= 10) return Math.max(2, Math.ceil(value / 2) * 2);
  const p = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 5, 10]) if (value <= m * p) return m * p;
  return 10 * p;
}

function RevenueOverlayChart({
  series,
  currency,
}: {
  series: Point[];
  currency: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const points = series.map((p) => {
    const cur = p.amount != null ? Number(p.amount) : 0;
    const prev = p.comparison_amount != null ? Number(p.comparison_amount) : 0;
    return {
      key: p.date,
      label: String(new Date(p.date + "T00:00:00Z").getUTCDate()),
      current: cur,
      previous: prev,
      // Accurate wording: amount is delivered revenue by completion date; bookings_count is created that day.
      title: `${day(p.date)} · Delivered fare: ${rupees(cur, currency)} (prior period: ${rupees(prev, currency)}) · ${number(p.bookings_count)} ${p.bookings_count === 1 ? "booking" : "bookings"} created`,
    };
  });

  const top = niceMax(
    Math.max(0, ...points.map((p) => Math.max(p.current, p.previous))),
  );
  const peakValue = Math.max(0, ...points.map((p) => p.current));
  const peak =
    peakValue > 0 ? points.findIndex((p) => p.current === peakValue) : -1;
  const shown = active ?? peak;
  const columns = {
    gridTemplateColumns: `repeat(${Math.max(1, points.length)}, minmax(0, 1fr))`,
  };

  return (
    <div className="dash-chart">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="dash-chart-readout" aria-live="polite">
          {shown >= 0 && points[shown]
            ? `${active == null ? "Highest: " : ""}${points[shown].title}`
            : ""}
        </p>
        <div className="flex items-center gap-3 text-[11px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ background: "var(--orange)" }}
            />
            Current
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{
                background: "color-mix(in srgb, var(--ink) 24%, transparent)",
              }}
            />
            Prior period
          </span>
        </div>
      </div>
      <div className="dash-chart-body">
        <div className="dash-chart-scale" aria-hidden="true">
          <span style={{ bottom: "100%" }}>{short(top)}</span>
          <span style={{ bottom: "50%" }}>{short(top / 2)}</span>
          <span style={{ bottom: "0%" }}>0</span>
        </div>
        <div className="dash-chart-plot">
          <div
            className="dash-columns"
            style={columns}
            role="group"
            aria-label="Delivered revenue per day vs prior period"
            onMouseLeave={() => setActive(null)}
          >
            <span className="dash-chart-line" style={{ top: 0 }} />
            <span className="dash-chart-line" style={{ top: "50%" }} />
            {points.map((point, i) => (
              <button
                key={point.key}
                type="button"
                className={"dash-column" + (i === active ? " active" : "")}
                aria-label={point.title}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
              >
                <span className="flex h-full w-full items-end justify-center gap-[2px] px-[1px]">
                  <span
                    className="rounded-t-sm"
                    style={{
                      width: "36%",
                      maxWidth: 16,
                      height: `${Math.max(2, (point.previous / top) * 100)}%`,
                      background:
                        point.previous === 0
                          ? "var(--line)"
                          : "color-mix(in srgb, var(--ink) 24%, transparent)",
                    }}
                  />
                  <span
                    className={
                      "dash-column-bar" +
                      (i === peak ? " peak" : "") +
                      (point.current === 0 ? " zero" : "")
                    }
                    style={{
                      width: "52%",
                      maxWidth: 24,
                      height: `${Math.max(2, (point.current / top) * 100)}%`,
                    }}
                  />
                </span>
              </button>
            ))}
          </div>
          <div className="dash-chart-axis" style={columns} aria-hidden="true">
            {points.map((point, i) => (
              <span
                key={point.key}
                className={i === active ? "active" : i % 2 ? "odd" : ""}
              >
                {point.label}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="dash-chart-caption">
        Each pair is one completion day (current vs prior period, day of the
        month)
      </p>
    </div>
  );
}

export function AnalyticsScreen({ period, actions }: ScreenProps) {
  const { activeMarket } = useWorkspace();
  const marketId = activeMarket?.id ?? null;

  const [tab, setTab] = useState<AnalyticsTab>("Overview");
  const [customerQ, setCustomerQ] = useState("");
  const [driverQ, setDriverQ] = useState("");

  const customerKey = `${period.from}:${period.to}:${marketId ?? ""}:${customerQ}`;
  const [customerCursors, setCustomerCursors] = useState<{
    key: string;
    stack: string[];
  }>({ key: "", stack: [""] });
  const custStack =
    customerCursors.key === customerKey ? customerCursors.stack : [""];
  const custCursor = custStack.at(-1) || "";

  const driverKey = `${period.from}:${period.to}:${marketId ?? ""}:${driverQ}`;
  const [driverCursors, setDriverCursors] = useState<{
    key: string;
    stack: string[];
  }>({ key: "", stack: [""] });
  const drvStack = driverCursors.key === driverKey ? driverCursors.stack : [""];
  const drvCursor = drvStack.at(-1) || "";

  const ratingKey = `${period.from}:${period.to}:${marketId ?? ""}`;
  const [ratingCursors, setRatingCursors] = useState<{
    key: string;
    stack: string[];
  }>({ key: "", stack: [""] });
  const ratStack = ratingCursors.key === ratingKey ? ratingCursors.stack : [""];
  const ratCursor = ratStack.at(-1) || "";

  const baseRange = scopeQuery(period, marketId);

  const core = useApi<CoreData>([
    `/admin/analytics/overview?${baseRange}`,
    `/admin/analytics/revenue?${baseRange}`,
    `/admin/analytics/demand?${baseRange}`,
    `/admin/analytics/areas?${baseRange}`,
    `/admin/analytics/cancellations?${baseRange}`,
  ]);
  const sla = useApi<[Aggregate<never> & DispatchSla]>(
    [`/admin/analytics/dispatch-sla?${baseRange}`],
    tab === "Overview",
  );
  const customersRes = useApi<[Aggregate<CustomerRankingPage>]>(
    [
      `/admin/analytics/customers?${scopeQuery(period, marketId, {
        q: customerQ,
        cursor: custCursor,
        limit: "20",
      })}`,
    ],
    tab === "Customers",
  );
  const driversRes = useApi<[Aggregate<Page<DriverRankItem>>]>(
    [
      `/admin/analytics/drivers?${scopeQuery(period, marketId, {
        q: driverQ,
        cursor: drvCursor,
        limit: "20",
      })}`,
    ],
    tab === "Drivers",
  );
  const ratingsRes = useApi<[Aggregate<RatingsPage>]>(
    [
      `/admin/analytics/ratings?${scopeQuery(period, marketId, {
        cursor: ratCursor,
        limit: "20",
      })}`,
    ],
    tab === "Ratings",
  );

  if (!core.data)
    return <LoadState error={core.error} retry={actions.refresh} />;

  const [overview, revenue, demand, areas, cancellations] = core.data;
  const currency = overview.currency || activeMarket?.currency || "INR";
  const tz = overview.timezone || activeMarket?.timezone || "Asia/Kolkata";

  const hasMoney = overview.data.gross_fare_revenue != null;
  const bookings = overview.data.bookings_count;
  const delivered = overview.data.delivered_count;
  const avgFare =
    hasMoney && delivered > 0
      ? Number(overview.data.gross_fare_revenue) / delivered
      : null;

  const revDelta = formatDelta(overview.data.revenue_change_percent);
  const bookDelta = formatDelta(overview.data.bookings_change_percent);
  const demandDelta = formatDelta(demand.data.bookings_change_percent);
  const cancelRate = cancellations.data.cancellation_rate_percent;

  const customerPage = customersRes.data?.[0]?.data;
  const driverPage = driversRes.data?.[0]?.data;
  const ratingsPage = ratingsRes.data?.[0]?.data;

  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Analytics sections">
          {ANALYTICS_TABS.map((t) => (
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
      </div>

      <KpiRow
        items={[
          {
            label: "Revenue",
            value: hasMoney
              ? rupees(overview.data.gross_fare_revenue, currency)
              : "Not available",
            note: hasMoney
              ? [revDelta, `Delivered fares · ${dateLabel(period, tz)}`]
                  .filter(Boolean)
                  .join(" · ")
              : "Requires payments.read permission",
          },
          {
            label: "Bookings",
            value: number(bookings),
            note: [bookDelta, "Every status, by booking date"]
              .filter(Boolean)
              .join(" · "),
          },
          {
            label: "Average fare",
            value: !hasMoney
              ? "Not available"
              : avgFare == null
                ? "—"
                : rupees(avgFare.toFixed(2), currency),
            note: `Across ${number(delivered)} delivered orders`,
          },
          {
            label: "Cancellation rate",
            value:
              cancelRate == null ? "—" : `${Number(cancelRate).toFixed(1)}%`,
            note: `${number(cancellations.data.total)} cancelled of ${number(cancellations.data.bookings_count)}`,
          },
          {
            label: "Average rating",
            value: overview.data.average_rating
              ? `${Number(overview.data.average_rating).toFixed(1)} / 5`
              : "—",
            note: overview.data.rating_count
              ? `${number(overview.data.rating_count)} rating${overview.data.rating_count === 1 ? "" : "s"}`
              : "No ratings yet",
          },
        ]}
      />

      {tab === "Overview" && (
        <>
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
                  <div className="orders-table-wrap">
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
                  </div>
                )}
              </>
            )}
          </DashCard>

          <div className="dash-grid">
            <DashCard
              title="Revenue per day"
              sub={
                revenue.data.total == null
                  ? "Requires payments.read permission"
                  : [
                      `${rupees(revenue.data.total, currency)} delivered`,
                      revenue.data.comparison_total != null
                        ? `prior period ${rupees(revenue.data.comparison_total, currency)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
              }
              action={
                revenue.data.revenue_change_percent != null ? (
                  <span
                    className={
                      "order-pill " +
                      (Number(revenue.data.revenue_change_percent) >= 0
                        ? "good"
                        : "bad")
                    }
                  >
                    {formatDelta(revenue.data.revenue_change_percent)}
                  </span>
                ) : undefined
              }
            >
              {revenue.data.total == null ? (
                <p className="dash-empty">
                  Revenue figures require <code>payments.read</code> permission.
                </p>
              ) : (
                <RevenueOverlayChart
                  series={revenue.data.series}
                  currency={currency}
                />
              )}
            </DashCard>

            <DashCard
              title="Bookings per day"
              sub={[
                `${number(demand.data.total_bookings_count)} bookings · prior period ${number(demand.data.comparison_bookings_count)}`,
                demand.data.peak
                  ? `Peak: ${day(demand.data.peak.date)} (${number(demand.data.peak.bookings_count)})`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              action={
                demandDelta ? (
                  <span
                    className={
                      "order-pill " +
                      (Number(demand.data.bookings_change_percent) >= 0
                        ? "good"
                        : "bad")
                    }
                  >
                    {demandDelta}
                  </span>
                ) : undefined
              }
            >
              <ColumnChart
                axisLabel="Each bar is one day (day of the month, by booking creation date)"
                points={demand.data.series.map((p) => ({
                  label: String(new Date(p.date + "T00:00:00Z").getUTCDate()),
                  value: p.bookings_count,
                  title: `${day(p.date)} · ${p.bookings_count} ${p.bookings_count === 1 ? "booking" : "bookings"}`,
                }))}
              />
            </DashCard>
          </div>

          <div className="dash-grid">
            <DashCard
              title="Busiest pickup areas"
              sub={`${number(areas.data.total_bookings_count)} bookings · ${areas.data.basis}`}
            >
              {areas.data.items.length === 0 &&
              areas.data.unclassified_count === 0 ? (
                <p className="dash-empty">No pickup areas in this period.</p>
              ) : (
                <>
                  {areas.data.items.length > 0 && (
                    <RankBars
                      rows={areas.data.items.map((a) => ({
                        label: a.name,
                        value: a.bookings_count,
                        display: `${number(a.bookings_count)} · ${Number(a.share_percent).toFixed(1)}%`,
                      }))}
                    />
                  )}
                  {areas.data.unclassified_count > 0 && (
                    <p className="drivers-hint mt-2">
                      Unclassified pickups (missing or non-6-digit PIN):{" "}
                      <strong>{number(areas.data.unclassified_count)}</strong>{" "}
                      of {number(areas.data.total_bookings_count)} bookings.
                    </p>
                  )}
                </>
              )}
            </DashCard>

            <DashCard
              title="Why rides get cancelled"
              sub={`${number(cancellations.data.total)} cancellations`}
            >
              {cancellations.data.by_actor.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {cancellations.data.by_actor.map((a) => (
                    <span
                      key={a.actor_type}
                      className={"order-pill " + (a.count > 0 ? "wait" : "")}
                    >
                      {label(a.actor_type)}: {number(a.count)}
                      {a.percent != null
                        ? ` (${Number(a.percent).toFixed(1)}%)`
                        : ""}
                    </span>
                  ))}
                </div>
              )}
              {cancellations.data.items.length === 0 ? (
                <p className="dash-empty">No cancellations in this period.</p>
              ) : (
                <RankBars
                  rows={cancellations.data.items.map((c) => ({
                    label: `${label(c.reason_code)} · ${label(c.actor_type).toLowerCase()}`,
                    value: c.count,
                    display: `${number(c.count)} · ${Number(c.percent).toFixed(1)}%`,
                  }))}
                />
              )}
            </DashCard>
          </div>
        </>
      )}

      {tab === "Customers" && (
        <DashCard
          title="Top customers"
          sub={
            customerPage?.rank_basis === "DELIVERED_COUNT"
              ? "Ranked by delivered orders (fare revenue requires payments.read)"
              : "Ranked by delivered fare revenue"
          }
        >
          <div className="orders-filters">
            <input
              aria-label="Search customers"
              placeholder="Search customer name, number, phone or email"
              value={customerQ}
              onChange={(e) => setCustomerQ(e.target.value)}
            />
          </div>
          {!customerPage ? (
            <LoadState
              error={customersRes.error}
              retry={actions.refresh}
              inline
            />
          ) : customerPage.items.length === 0 ? (
            <p className="dash-empty">
              No matching customers with deliveries in this period.
            </p>
          ) : (
            <>
              <div className="orders-table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Customer</th>
                      <th>Type</th>
                      <th className="orders-num">Delivered</th>
                      <th className="orders-num">Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerPage.items.map((r) => (
                      <tr key={r.id}>
                        <td className="orders-num">{r.revenue_rank}</td>
                        <td>
                          <strong>{r.display_name}</strong>
                          <small>
                            {r.customer_number} ·{" "}
                            {r.phone_full || r.phone_masked}
                          </small>
                        </td>
                        <td>
                          <span
                            className={
                              "orders-type " +
                              (r.customer_type === "BUSINESS" ? "b2b" : "b2c")
                            }
                          >
                            {r.customer_type === "BUSINESS" ? "B2B" : "B2C"}
                          </span>
                        </td>
                        <td className="orders-num">
                          {number(r.period_delivered_count)}
                        </td>
                        <td className="orders-num">
                          {r.period_fare_revenue == null
                            ? "Not available"
                            : rupees(r.period_fare_revenue, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager
                count={customerPage.total_count}
                cursor={custCursor}
                next={customerPage.next_cursor}
                onNext={(next) =>
                  setCustomerCursors({
                    key: customerKey,
                    stack: [...custStack, next],
                  })
                }
                onPrevious={() =>
                  setCustomerCursors({
                    key: customerKey,
                    stack: custStack.length > 1 ? custStack.slice(0, -1) : [""],
                  })
                }
              />
            </>
          )}
        </DashCard>
      )}

      {tab === "Drivers" && (
        <DashCard
          title="Top drivers"
          sub="Ranked by orders delivered in the period · rejected offers & lifetime rating"
        >
          <div className="orders-filters">
            <input
              aria-label="Search drivers"
              placeholder="Search driver name, number or phone"
              value={driverQ}
              onChange={(e) => setDriverQ(e.target.value)}
            />
          </div>
          {!driverPage ? (
            <LoadState
              error={driversRes.error}
              retry={actions.refresh}
              inline
            />
          ) : driverPage.items.length === 0 ? (
            <p className="dash-empty">No matching drivers in this market.</p>
          ) : (
            <>
              <div className="orders-table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Driver</th>
                      <th className="orders-num">Delivered</th>
                      <th className="orders-num">Rejected offers</th>
                      <th className="orders-num">Fares</th>
                      <th className="orders-num">Rating</th>
                    </tr>
                  </thead>
                  <tbody>
                    {driverPage.items.map((r) => (
                      <tr key={r.id}>
                        <td className="orders-num">{r.delivery_rank}</td>
                        <td>
                          <strong>
                            {[r.first_name, r.last_name]
                              .filter(Boolean)
                              .join(" ")}
                          </strong>
                          <small>{r.driver_number}</small>
                        </td>
                        <td className="orders-num">
                          {number(r.period_delivered_count)}
                        </td>
                        <td className="orders-num">
                          {number(r.rejected_offers_count)}
                        </td>
                        <td className="orders-num">
                          {r.period_fare_revenue == null
                            ? "Not available"
                            : rupees(r.period_fare_revenue, currency)}
                        </td>
                        <td className="orders-num">
                          {r.rating == null
                            ? "—"
                            : `★ ${Number(r.rating).toFixed(1)}`}
                          {r.rating_count > 0 && (
                            <small>
                              {number(r.rating_count)} rating
                              {r.rating_count === 1 ? "" : "s"}
                            </small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager
                count={driverPage.total_count}
                cursor={drvCursor}
                next={driverPage.next_cursor}
                onNext={(next) =>
                  setDriverCursors({
                    key: driverKey,
                    stack: [...drvStack, next],
                  })
                }
                onPrevious={() =>
                  setDriverCursors({
                    key: driverKey,
                    stack: drvStack.length > 1 ? drvStack.slice(0, -1) : [""],
                  })
                }
              />
            </>
          )}
        </DashCard>
      )}

      {tab === "Ratings" && (
        <DashCard
          title="Customer ratings"
          sub={
            ratingsPage
              ? ratingsPage.average_rating
                ? `Average ★ ${Number(ratingsPage.average_rating).toFixed(1)} across ${number(ratingsPage.rating_count)} rating${ratingsPage.rating_count === 1 ? "" : "s"}`
                : "No ratings in this period"
              : "What customers said after delivery"
          }
        >
          {!ratingsPage ? (
            <LoadState
              error={ratingsRes.error}
              retry={actions.refresh}
              inline
            />
          ) : ratingsPage.rating_count === 0 ? (
            <p className="dash-empty">No ratings in this period.</p>
          ) : (
            <>
              <div className="mb-4">
                <RankBars
                  rows={["5", "4", "3", "2", "1"].map((stars) => {
                    const count = ratingsPage.distribution[stars] ?? 0;
                    const share = ratingsPage.rating_count
                      ? Math.round((count / ratingsPage.rating_count) * 100)
                      : 0;
                    return {
                      label: `${stars} ★`,
                      value: count,
                      display: `${number(count)} (${share}%)`,
                    };
                  })}
                />
              </div>
              <div className="orders-table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Driver</th>
                      <th>Customer</th>
                      <th>Rating & comment</th>
                      <th>Rated at</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ratingsPage.items.map((r) => (
                      <tr key={r.id}>
                        <td className="orders-number">{r.order_number}</td>
                        <td>
                          <strong>
                            {[r.driver.first_name, r.driver.last_name]
                              .filter(Boolean)
                              .join(" ")}
                          </strong>
                          <small>{r.driver.driver_number}</small>
                        </td>
                        <td>
                          <strong>{r.customer.display_name}</strong>
                          <small>
                            {r.customer.phone_full || r.customer.phone_masked}
                          </small>
                        </td>
                        <td>
                          <span
                            className={
                              "order-pill " +
                              (r.rating >= 4
                                ? "good"
                                : r.rating <= 2
                                  ? "bad"
                                  : "wait")
                            }
                          >
                            ★ {r.rating}
                          </span>
                          <small className="mt-1">
                            {r.comment || "No comment"}
                          </small>
                        </td>
                        <td className="orders-date">
                          {dateTime(r.rated_at, tz)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager
                count={ratingsPage.total_count}
                cursor={ratCursor}
                next={ratingsPage.next_cursor}
                onNext={(next) =>
                  setRatingCursors({
                    key: ratingKey,
                    stack: [...ratStack, next],
                  })
                }
                onPrevious={() =>
                  setRatingCursors({
                    key: ratingKey,
                    stack: ratStack.length > 1 ? ratStack.slice(0, -1) : [""],
                  })
                }
              />
            </>
          )}
        </DashCard>
      )}
    </div>
  );
}
