"use client";

import { useState } from "react";
import Link from "next/link";
import {
  api,
  label,
  number,
  post,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Actions,
  type Aggregate,
  type Dashboard,
  type Point,
  dateTime,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import {
  CardSkeleton,
  ColumnChart,
  DashCard,
  KpiRow,
} from "@/components/cms/ops-ui";
import {
  ExpiringSoon,
  NewEnquiries,
  ZonesNow,
  useLiveDrivers,
} from "./dashboard-lists";

type Cancellations = {
  total: number;
  cancellation_rate_percent: string | null;
  items: { actor_type: string; reason_code: string; count: number }[];
};
type Alert = {
  id: string;
  severity: string;
  status: string;
  title: string;
  occurrence_count: number;
  created_at: string;
  last_seen_at: string | null;
};
type Pending = { driver_id?: string; verification_id?: string };

const GROUP_LABELS: Record<string, string> = {
  UNASSIGNED: "Searching",
  AWAITING_PAYMENT: "Awaiting payment",
  CONFIRMED: "Driver assigned",
  ACTIVE: "In transit",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  FAILED: "Failed",
  RESERVED: "Reserved",
};

const shortMoney = (v: number) =>
  v >= 100_000
    ? `${(v / 100_000).toFixed(1)}L`
    : v >= 1000
      ? `${(v / 1000).toFixed(1)}k`
      : String(Math.round(v));

function niceMax(value: number) {
  if (value <= 10) return Math.max(2, Math.ceil(value / 2) * 2);
  const p = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 2, 5, 10]) if (value <= m * p) return m * p;
  return 10 * p;
}

function formatDelta(pct: number | string | null | undefined): string | null {
  if (pct == null) return null;
  const num = Number(pct);
  if (!Number.isFinite(num)) return null;
  const sign = num > 0 ? "+" : "";
  return `${sign}${num.toFixed(1)}% vs prior period`;
}

function resolveAlertDialog(actions: Actions, alert: Alert) {
  actions.dialog({
    title: "Resolve operational alert",
    body: <p className="muted">{alert.title}</p>,
    fields: [
      {
        name: "note",
        label: "Resolution note (3–2000 characters)",
        type: "textarea",
        required: true,
        placeholder: "Describe how this alert was verified and resolved",
      },
    ],
    submitLabel: "Resolve alert",
    submit: async (form) => {
      const note = String(form.get("note") || "").trim();
      if (note.length < 3)
        throw new Error("Resolution note must be at least 3 characters.");
      if (note.length > 2000)
        throw new Error("Resolution note must be 2000 characters or fewer.");
      await post(`/admin/alerts/${alert.id}/resolve`, { note });
      actions.refresh();
      actions.notify("Alert resolved.");
    },
  });
}

function RevenueComparisonChart({
  series,
  currency,
}: {
  series: Point[];
  currency: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const weekday = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    timeZone: "UTC",
  });
  const dayMonth = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const dayOnly = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    timeZone: "UTC",
  });

  const points = series.map((p) => {
    const date = new Date(p.date + "T00:00:00Z");
    const cur = p.amount != null ? Number(p.amount) : 0;
    const prev = p.comparison_amount != null ? Number(p.comparison_amount) : 0;
    const dayStr = dayMonth.format(date);
    return {
      key: p.date,
      label: series.length > 8 ? dayOnly.format(date) : weekday.format(date),
      current: cur,
      previous: prev,
      title: `${dayStr} · ${rupees(cur, currency)} delivered (prior period: ${rupees(prev, currency)}) · ${number(p.bookings_count)} ${p.bookings_count === 1 ? "booking" : "bookings"} created`,
    };
  });

  const maxVal = Math.max(
    0,
    ...points.map((p) => Math.max(p.current, p.previous)),
  );
  const top = niceMax(maxVal);
  const peakValue = Math.max(0, ...points.map((p) => p.current));
  const peak =
    peakValue > 0 ? points.findIndex((p) => p.current === peakValue) : -1;
  const shown = active ?? peak;
  const columns = {
    gridTemplateColumns: `repeat(${Math.max(1, points.length)}, minmax(0, 1fr))`,
  };
  const firstLabel =
    series.length > 0
      ? dayMonth.format(new Date(series[0].date + "T00:00:00Z"))
      : "";
  const lastLabel =
    series.length > 0
      ? dayMonth.format(new Date(series[series.length - 1].date + "T00:00:00Z"))
      : "";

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
          <span style={{ bottom: "100%" }}>{shortMoney(top)}</span>
          <span style={{ bottom: "50%" }}>{shortMoney(top / 2)}</span>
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
      {series.length > 0 && (
        <p className="dash-chart-caption">
          Each pair is one completion day vs the prior period ({firstLabel} to{" "}
          {lastLabel})
        </p>
      )}
    </div>
  );
}

export function DashboardScreen({ period, actions }: ScreenProps) {
  const { activeMarket, loaded, can } = useWorkspace();
  const marketId = activeMarket?.id ?? null;
  const range = scopeQuery(period, marketId);

  const canAnalytics = loaded && can("analytics.read");
  const canAlerts = loaded && can("alerts.manage");
  const canKyc = loaded && can("kyc.review");
  const canDispatch = loaded && can("dispatch.manage");

  const [chartMode, setChartMode] = useState<"revenue" | "bookings">("revenue");
  const [ackingId, setAckingId] = useState<string | null>(null);

  const live = useLiveDrivers();
  // One permission-gated call per card; no redundant /admin/analytics/demand call (revenue_series already carries bookings_count!).
  const dashState = useApi<[Aggregate<Dashboard>]>(
    [`/admin/dashboard?${range}`],
    canAnalytics,
  );
  const cancelState = useApi<[Aggregate<Cancellations>]>(
    [`/admin/analytics/cancellations?${range}`],
    canAnalytics,
  );
  const alertState = useApi<[{ items: Alert[] }]>(
    ["/admin/alerts?status=OPEN&limit=10"],
    canAlerts,
  );
  const onboardingState = useApi<[Pending[]]>(
    ["/admin/onboarding/pending"],
    canKyc,
  );
  const verifyState = useApi<[Pending[]]>(
    ["/admin/verifications/pending"],
    canKyc,
  );

  const dashEnvelope = dashState.data?.[0];
  const d = dashEnvelope?.data;
  const currency = dashEnvelope?.currency || activeMarket?.currency || "INR";
  const c = cancelState.data?.[0].data;
  const series = d?.revenue_series;
  const onboarding = onboardingState.data?.[0];
  const verifications = verifyState.data?.[0];

  const hasMoney = d?.gross_fare_revenue != null;
  const effectiveChartMode = hasMoney ? chartMode : "bookings";
  const delivered = d?.counts_by_group.DELIVERED ?? 0;
  const revenueNum = hasMoney ? Number(d.gross_fare_revenue) : null;
  const deltaText = formatDelta(d?.revenue_change_percent);

  const online = live.data;
  const free = online?.items.filter((x) => x.status === "FREE").length ?? 0;
  const booked = series?.reduce((n, p) => n + p.bookings_count, 0) ?? 0;
  const totalSeriesRevenue =
    series && hasMoney
      ? series.reduce((n, p) => n + Number(p.amount ?? 0), 0)
      : 0;
  const topReason = c
    ? [...c.items].sort((a, b) => b.count - a.count)[0]
    : undefined;
  const openAlerts =
    alertState.data?.[0].items.filter((a) => a.status === "OPEN") ?? [];
  const waiting = d?.counts_by_group.UNASSIGNED ?? 0;
  const sos = d?.open_sos_count ?? 0;
  const openEnquiries = d?.open_web_enquiries_count ?? 0;

  const weekday = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    timeZone: "UTC",
  });
  const dayMonth = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const dayOnly = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    timeZone: "UTC",
  });

  // Only include sources the user actually has permission to load.
  const attention = [
    ...(canAnalytics ? [{ name: "orders and SOS", state: dashState }] : []),
    ...(canAlerts ? [{ name: "alerts", state: alertState }] : []),
    ...(canKyc
      ? [
          { name: "driver applications", state: onboardingState },
          { name: "document checks", state: verifyState },
        ]
      : []),
  ];
  const failed = attention.filter((a) => a.state.error).map((a) => a.name);
  const pending = attention.some((a) => !a.state.data && !a.state.error);
  const attentionCount =
    openAlerts.length +
    (onboarding?.length ? 1 : 0) +
    (verifications?.length ? 1 : 0) +
    (waiting ? 1 : 0) +
    (sos ? 1 : 0) +
    (openEnquiries ? 1 : 0);

  const revenueNote = (() => {
    if (!d) return dashState.error ? "Could not load revenue" : null;
    if (!hasMoney || revenueNum == null) {
      return `${number(delivered)} booked & delivered · fare totals require payments.read`;
    }
    const parts: string[] = [];
    if (deltaText) parts.push(deltaText);
    if (delivered > 0) {
      parts.push(
        `${number(delivered)} booked & delivered · est. avg fare ${rupees((revenueNum / delivered).toFixed(2), currency)}`,
      );
    } else if (revenueNum > 0) {
      parts.push("Delivered fares from earlier bookings");
    } else {
      parts.push("No deliveries in this period");
    }
    if (
      d.revenue_by_customer_type &&
      (d.revenue_by_customer_type.INDIVIDUAL != null ||
        d.revenue_by_customer_type.BUSINESS != null)
    ) {
      parts.push(
        `B2C ${rupees(d.revenue_by_customer_type.INDIVIDUAL, currency)} · B2B ${rupees(d.revenue_by_customer_type.BUSINESS, currency)}`,
      );
    }
    return parts.join(" · ");
  })();

  const kpis = [
    ...(canAnalytics
      ? [
          {
            label: "Delivered revenue",
            value: d
              ? hasMoney
                ? rupees(d.gross_fare_revenue, currency)
                : "Not available"
              : dashState.error
                ? "N/A"
                : null,
            note: revenueNote,
          },
          {
            label: "Bookings",
            value: d
              ? number(d.bookings_count)
              : dashState.error
                ? "N/A"
                : null,
            note: d
              ? `B2C ${number(d.bookings_by_customer_type.INDIVIDUAL)} · B2B ${number(d.bookings_by_customer_type.BUSINESS)}`
              : dashState.error
                ? "Could not load bookings"
                : null,
          },
          {
            label: "Cancellation rate",
            value: c
              ? c.cancellation_rate_percent != null
                ? `${Number(c.cancellation_rate_percent).toFixed(1)}%`
                : "N/A"
              : cancelState.error
                ? "N/A"
                : null,
            note: !c
              ? cancelState.error
                ? "Could not load cancellations"
                : null
              : c.cancellation_rate_percent == null
                ? "No bookings in this period"
                : topReason
                  ? `Top reason: ${label(topReason.reason_code).toLowerCase()}`
                  : "No cancellations",
          },
        ]
      : []),
    ...(canDispatch
      ? [
          {
            label: "Drivers online now",
            value: online
              ? number(online.count)
              : live.noMarket || live.error
                ? "N/A"
                : null,
            note: online
              ? `${number(free)} free · ${number(online.items.length - free)} on delivery${online.truncated ? " (first drivers only)" : ""}`
              : live.noMarket
                ? "No market set up yet"
                : live.error
                  ? "Could not load live drivers"
                  : null,
          },
        ]
      : []),
  ];

  const todayGroups = d?.today_counts_by_group ?? {};
  const ridesBySegment = d?.rides_by_customer_type_and_group ?? [];

  return (
    <div className="dash">
      {canAnalytics && d && (
        <DashCard
          title={`Today live · ${dayMonth.format(new Date(d.today_date + "T00:00:00Z"))}`}
          sub={`${activeMarket?.name ?? "Active market"} · market-local day snapshot`}
          action={
            d.revenue_change_percent != null ? (
              <span
                className={
                  "order-pill " +
                  (Number(d.revenue_change_percent) >= 0 ? "good" : "bad")
                }
              >
                {formatDelta(d.revenue_change_percent)}
              </span>
            ) : undefined
          }
        >
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <div>
              <small>Bookings today</small>
              <strong className="text-lg">
                {number(d.today_bookings_count)}
              </strong>
            </div>
            <div>
              <small>Delivered revenue today</small>
              <strong className="text-lg">
                {d.today_gross_fare_revenue == null
                  ? "Not available"
                  : rupees(d.today_gross_fare_revenue, currency)}
              </strong>
              {d.today_revenue_by_customer_type &&
                (d.today_revenue_by_customer_type.INDIVIDUAL != null ||
                  d.today_revenue_by_customer_type.BUSINESS != null) && (
                  <small>
                    B2C{" "}
                    {rupees(
                      d.today_revenue_by_customer_type.INDIVIDUAL,
                      currency,
                    )}{" "}
                    · B2B{" "}
                    {rupees(
                      d.today_revenue_by_customer_type.BUSINESS,
                      currency,
                    )}
                  </small>
                )}
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["UNASSIGNED", "wait"],
                  ["CONFIRMED", "live"],
                  ["ACTIVE", "live"],
                  ["DELIVERED", "good"],
                  ["CANCELLED", "bad"],
                ] as const
              ).map(([groupKey, tone]) => (
                <span key={groupKey} className={`order-pill ${tone}`}>
                  {GROUP_LABELS[groupKey]}: {number(todayGroups[groupKey] ?? 0)}
                </span>
              ))}
              {openEnquiries > 0 && (
                <Link href="/customers" className="order-pill wait">
                  {number(openEnquiries)} open web{" "}
                  {openEnquiries === 1 ? "enquiry" : "enquiries"}
                </Link>
              )}
            </div>
          </div>
        </DashCard>
      )}

      {kpis.length > 0 && <KpiRow items={kpis} />}

      <div className="dash-grid">
        {canAnalytics && (
          <DashCard
            title={
              effectiveChartMode === "revenue"
                ? "Delivered revenue per day"
                : "Bookings per day"
            }
            sub={
              effectiveChartMode === "revenue"
                ? hasMoney
                  ? `${rupees(totalSeriesRevenue, currency)} delivered · compared against prior period`
                  : "Requires payments.read permission"
                : booked
                  ? `${number(booked)} bookings · hover or tap a bar for that day`
                  : undefined
            }
            action={
              <div
                className="dash-segmented"
                role="group"
                aria-label="Chart metric"
              >
                <button
                  type="button"
                  aria-pressed={effectiveChartMode === "revenue"}
                  className={effectiveChartMode === "revenue" ? "active" : ""}
                  disabled={!hasMoney}
                  title={
                    !hasMoney
                      ? "Requires payments.read permission"
                      : "Delivered fare revenue vs prior period"
                  }
                  onClick={() => setChartMode("revenue")}
                >
                  Revenue
                </button>
                <button
                  type="button"
                  aria-pressed={effectiveChartMode === "bookings"}
                  className={effectiveChartMode === "bookings" ? "active" : ""}
                  onClick={() => setChartMode("bookings")}
                >
                  Bookings
                </button>
              </div>
            }
          >
            {!series ? (
              dashState.error ? (
                <LoadState
                  error={dashState.error}
                  retry={actions.refresh}
                  inline
                />
              ) : (
                <CardSkeleton rows={4} />
              )
            ) : effectiveChartMode === "revenue" ? (
              totalSeriesRevenue === 0 &&
              series.every((p) => Number(p.comparison_amount ?? 0) === 0) ? (
                <p className="dash-empty">
                  No delivered revenue in this or the prior period.
                </p>
              ) : (
                <RevenueComparisonChart series={series} currency={currency} />
              )
            ) : booked === 0 ? (
              <p className="dash-empty">No bookings in this period.</p>
            ) : (
              <ColumnChart
                axisLabel={`Each bar is one day, ${dayMonth.format(new Date(series[0].date + "T00:00:00Z"))} to ${dayMonth.format(new Date(series[series.length - 1].date + "T00:00:00Z"))}`}
                points={series.map((p) => {
                  const date = new Date(p.date + "T00:00:00Z");
                  return {
                    label:
                      series.length > 8
                        ? dayOnly.format(date)
                        : weekday.format(date),
                    value: p.bookings_count,
                    title: `${dayMonth.format(date)} · ${p.bookings_count} ${p.bookings_count === 1 ? "booking" : "bookings"}`,
                  };
                })}
              />
            )}
          </DashCard>
        )}

        {attention.length > 0 && (
          <DashCard
            title="Needs attention"
            sub={
              pending
                ? undefined
                : `${attentionCount} ${attentionCount === 1 ? "item" : "items"}`
            }
            action={
              canAlerts ? (
                <Link href="/alerts" className="dash-button">
                  View all
                </Link>
              ) : undefined
            }
          >
            {pending && attentionCount === 0 ? (
              <CardSkeleton rows={3} />
            ) : (
              <ul className="dash-attention">
                {sos > 0 && (
                  <li>
                    <span className="dash-tag sos">SOS</span>
                    <span className="dash-attention-text">
                      {number(sos)} open SOS {sos === 1 ? "report" : "reports"}
                    </span>
                    <Link href="/safety" className="dash-button">
                      Open
                    </Link>
                  </li>
                )}
                {waiting > 0 && (
                  <li>
                    <span className="dash-tag dispatch">Dispatch</span>
                    <span className="dash-attention-text">
                      {number(waiting)}{" "}
                      {waiting === 1 ? "order is" : "orders are"} waiting for a
                      driver
                    </span>
                    <Link href="/orders" className="dash-button">
                      Assign
                    </Link>
                  </li>
                )}
                {openEnquiries > 0 && (
                  <li>
                    <span className="dash-tag alert">Enquiry</span>
                    <span className="dash-attention-text">
                      {number(openEnquiries)} open web{" "}
                      {openEnquiries === 1 ? "enquiry" : "enquiries"}
                    </span>
                    <Link href="/customers" className="dash-button">
                      Open
                    </Link>
                  </li>
                )}
                {onboarding && onboarding.length > 0 && (
                  <li>
                    <span className="dash-tag kyc">KYC</span>
                    <span className="dash-attention-text">
                      {onboarding.length} driver{" "}
                      {onboarding.length === 1
                        ? "application is"
                        : "applications are"}{" "}
                      waiting for review
                    </span>
                    <Link href="/partners" className="dash-button">
                      Review
                    </Link>
                  </li>
                )}
                {verifications && verifications.length > 0 && (
                  <li>
                    <span className="dash-tag kyc">Docs</span>
                    <span className="dash-attention-text">
                      {verifications.length}{" "}
                      {verifications.length === 1
                        ? "document needs"
                        : "documents need"}{" "}
                      a manual check
                    </span>
                    <Link href="/partners" className="dash-button">
                      Review
                    </Link>
                  </li>
                )}
                {openAlerts.map((alert) => (
                  <li key={alert.id}>
                    <span
                      className={
                        "dash-tag " +
                        (alert.severity === "CRITICAL" ? "sos" : "alert")
                      }
                    >
                      {alert.severity === "CRITICAL" ? "Critical" : "Alert"}
                    </span>
                    <span className="dash-attention-text">
                      {alert.title}
                      <small>
                        {alert.occurrence_count > 1
                          ? ` · seen ${number(alert.occurrence_count)} times`
                          : ""}
                        {/* Old alerts stay open; when it was last seen tells ops if it still matters. */}
                        {` · last ${dateTime(
                          alert.last_seen_at ?? alert.created_at,
                          activeMarket?.timezone || "Asia/Kolkata",
                        )}`}
                      </small>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="dash-button"
                        disabled={ackingId === alert.id}
                        onClick={async () => {
                          setAckingId(alert.id);
                          try {
                            await api(`/admin/alerts/${alert.id}/acknowledge`, {
                              method: "POST",
                            });
                            actions.refresh();
                            actions.notify("Alert acknowledged.");
                          } catch (err) {
                            actions.notify(
                              err instanceof Error
                                ? err.message
                                : "Could not acknowledge alert.",
                            );
                          } finally {
                            setAckingId(null);
                          }
                        }}
                      >
                        {ackingId === alert.id ? "Saving…" : "Acknowledge"}
                      </button>
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => resolveAlertDialog(actions, alert)}
                      >
                        Resolve
                      </button>
                    </div>
                  </li>
                ))}
                {failed.length > 0 && (
                  <li className="dash-empty" role="alert">
                    Could not load {failed.join(", ")}.{" "}
                    <button
                      type="button"
                      className="dash-link"
                      onClick={actions.refresh}
                    >
                      Try again
                    </button>
                  </li>
                )}
                {!pending && !failed.length && attentionCount === 0 && (
                  <li className="dash-empty">
                    All clear. Nothing needs you right now.
                  </li>
                )}
              </ul>
            )}
          </DashCard>
        )}
      </div>

      {canAnalytics && ridesBySegment.length > 0 && (
        <DashCard
          title="Rides by status & segment"
          sub="Bookings created in this period split across Individual (B2C) and Business (B2B)"
        >
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Status group</th>
                  <th className="orders-num">Individual (B2C)</th>
                  <th className="orders-num">Business (B2B)</th>
                  <th className="orders-num">Total</th>
                </tr>
              </thead>
              <tbody>
                {ridesBySegment.map((row) => {
                  const total = row.individual_count + row.business_count;
                  return (
                    <tr key={row.status_group}>
                      <td>
                        <strong>
                          {GROUP_LABELS[row.status_group] ??
                            label(row.status_group)}
                        </strong>
                      </td>
                      <td className="orders-num">
                        {number(row.individual_count)}
                      </td>
                      <td className="orders-num">
                        {number(row.business_count)}
                      </td>
                      <td className="orders-num">
                        <strong>{number(total)}</strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </DashCard>
      )}

      <ZonesNow period={period} retry={actions.refresh} />

      <div className="dash-grid">
        <ExpiringSoon retry={actions.refresh} />
        <NewEnquiries retry={actions.refresh} />
      </div>
    </div>
  );
}
