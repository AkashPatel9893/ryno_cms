"use client";
import Link from "next/link";
import {
  api,
  label,
  number,
  query,
  rupees,
  useApi,
  type Aggregate,
  type Dashboard,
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
type Demand = { series: { date: string; bookings_count: number }[] };
type Alert = {
  id: string;
  severity: string;
  status: string;
  title: string;
  occurrence_count: number;
};
type Pending = { driver_id?: string; verification_id?: string };

const weekday = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  timeZone: "Asia/Kolkata",
});
const dayMonth = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
});
const dayOnly = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  timeZone: "Asia/Kolkata",
});
/** "1 Nov to 28 Nov" for a daily series. */
function span(series: { date: string }[]) {
  const at = (d: string) => dayMonth.format(new Date(d + "T00:00:00+05:30"));
  return series.length
    ? `${at(series[0].date)} to ${at(series[series.length - 1].date)}`
    : "";
}

export function DashboardScreen({ period, actions }: ScreenProps) {
  const range = query(period);
  const live = useLiveDrivers();
  // One call per card, so a failing call only affects its own card.
  const dashState = useApi<[Aggregate<Dashboard>]>([
    `/admin/dashboard?${range}`,
  ]);
  const cancelState = useApi<[Aggregate<Cancellations>]>([
    `/admin/analytics/cancellations?${range}`,
  ]);
  const demandState = useApi<[Aggregate<Demand>]>([
    `/admin/analytics/demand?${range}`,
  ]);
  const alertState = useApi<[{ items: Alert[] }]>(["/admin/alerts"]);
  const onboardingState = useApi<[Pending[]]>([
    "/admin/onboarding/pending?limit=100",
  ]);
  const verifyState = useApi<[Pending[]]>([
    "/admin/verifications/pending?limit=100",
  ]);

  const d = dashState.data?.[0].data;
  const c = cancelState.data?.[0].data;
  const series = demandState.data?.[0].data.series;
  const onboarding = onboardingState.data?.[0];
  const verifications = verifyState.data?.[0];

  const delivered = d?.counts_by_group.DELIVERED ?? 0;
  const revenue = Number(d?.gross_fare_revenue || 0);
  const online = live.data;
  const free = online?.items.filter((x) => x.status === "FREE").length ?? 0;
  const booked = series?.reduce((n, p) => n + p.bookings_count, 0) ?? 0;
  const topReason = c
    ? [...c.items].sort((a, b) => b.count - a.count)[0]
    : undefined;
  const openAlerts =
    alertState.data?.[0].items.filter((a) => a.status === "OPEN") ?? [];
  const waiting = d?.counts_by_group.UNASSIGNED ?? 0;
  const sos = d?.open_sos_count ?? 0;

  // "Needs attention" reads four calls; it lists what loaded and names what did not.
  const attention = [
    { name: "orders and SOS", state: dashState },
    { name: "alerts", state: alertState },
    { name: "driver applications", state: onboardingState },
    { name: "document checks", state: verifyState },
  ];
  const failed = attention.filter((a) => a.state.error).map((a) => a.name);
  const pending = attention.some((a) => !a.state.data && !a.state.error);
  const attentionCount =
    openAlerts.length +
    (onboarding?.length ? 1 : 0) +
    (verifications?.length ? 1 : 0) +
    (waiting ? 1 : 0) +
    (sos ? 1 : 0);

  return (
    <div className="dash">
      <KpiRow
        items={[
          {
            label: "Delivered revenue",
            value: d
              ? rupees(d.gross_fare_revenue)
              : dashState.error
                ? "N/A"
                : null,
            note: d
              ? delivered
                ? `${number(delivered)} delivered · avg fare ${rupees(revenue / delivered)}${
                    d.revenue_by_customer_type
                      ? ` · B2C ${rupees(d.revenue_by_customer_type.INDIVIDUAL ?? 0)} · B2B ${rupees(d.revenue_by_customer_type.BUSINESS ?? 0)}`
                      : ""
                  }`
                : "No deliveries in this period"
              : dashState.error
                ? "Could not load revenue"
                : null,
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
            // No rate from the backend means no bookings to measure against: say so, not "0%".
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
        ]}
      />

      <div className="dash-grid">
        <DashCard
          title="Bookings per day"
          sub={
            booked
              ? `${number(booked)} bookings · hover or tap a bar for that day`
              : undefined
          }
        >
          {!series ? (
            demandState.error ? (
              <LoadState
                error={demandState.error}
                retry={actions.refresh}
                inline
              />
            ) : (
              <CardSkeleton rows={4} />
            )
          ) : booked === 0 ? (
            <p className="dash-empty">No bookings in this period.</p>
          ) : (
            <ColumnChart
              axisLabel={`Each bar is one day, ${span(series)}`}
              points={series.map((p) => {
                const date = new Date(p.date + "T00:00:00+05:30");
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

        <DashCard
          title="Needs attention"
          sub={
            pending
              ? undefined
              : `${attentionCount} ${attentionCount === 1 ? "item" : "items"}`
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
                    {alert.occurrence_count > 1 && (
                      <small>
                        {" "}
                        · seen {number(alert.occurrence_count)} times
                      </small>
                    )}
                  </span>
                  <button
                    type="button"
                    className="dash-button"
                    onClick={async () => {
                      await api(`/admin/alerts/${alert.id}/acknowledge`, {
                        method: "POST",
                      });
                      actions.refresh();
                      actions.notify("Alert acknowledged.");
                    }}
                  >
                    Acknowledge
                  </button>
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
      </div>

      <ZonesNow period={period} retry={actions.refresh} />

      <div className="dash-grid">
        <ExpiringSoon retry={actions.refresh} />
        <NewEnquiries retry={actions.refresh} />
      </div>
    </div>
  );
}
