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
import { ColumnChart, DashCard, KpiRow } from "@/components/cms/ops-ui";

type Cancellations = {
  total: number;
  cancellation_rate_percent: string | null;
  items: { actor_type: string; reason_code: string; count: number }[];
};
type Demand = { series: { date: string; bookings_count: number }[] };
type DriverRow = { availability: string };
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

export function DashboardScreen({ period, actions }: ScreenProps) {
  const range = query(period);
  const state = useApi<
    [
      Aggregate<Dashboard>,
      Aggregate<Cancellations>,
      Aggregate<Demand>,
      Aggregate<{ items: DriverRow[]; total_count: number }>,
      { items: Alert[] },
      Pending[],
      Pending[],
    ]
  >([
    `/admin/dashboard?${range}`,
    `/admin/analytics/cancellations?${range}`,
    `/admin/analytics/demand?${range}`,
    `/admin/analytics/drivers?${range}&limit=200`,
    "/admin/alerts",
    "/admin/onboarding/pending?limit=100",
    "/admin/verifications/pending?limit=100",
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [dash, cancel, demand, drivers, alerts, onboarding, verifications] =
    state.data;
  const d = dash.data;
  const c = cancel.data;

  const delivered = d.counts_by_group.DELIVERED ?? 0;
  const revenue = Number(d.gross_fare_revenue || 0);
  const free = drivers.data.items.filter(
    (x) => x.availability === "AVAILABLE",
  ).length;
  const busy = drivers.data.items.filter(
    (x) => x.availability === "ASSIGNED",
  ).length;
  const topReason = [...c.items].sort((a, b) => b.count - a.count)[0];
  const openAlerts = alerts.items.filter((a) => a.status === "OPEN");
  const waiting = d.counts_by_group.UNASSIGNED ?? 0;
  const sos = d.open_sos_count ?? 0;

  return (
    <div className="dash">
      <KpiRow
        items={[
          {
            label: "Delivered revenue",
            value: rupees(d.gross_fare_revenue),
            note: delivered
              ? `${number(delivered)} delivered · avg fare ${rupees(revenue / delivered)}${
                  d.revenue_by_customer_type
                    ? ` · B2C ${rupees(d.revenue_by_customer_type.INDIVIDUAL ?? 0)} · B2B ${rupees(d.revenue_by_customer_type.BUSINESS ?? 0)}`
                    : ""
                }`
              : "No deliveries in this period",
          },
          {
            label: "Bookings",
            value: number(d.bookings_count),
            note: `B2C ${number(d.bookings_by_customer_type.INDIVIDUAL)} · B2B ${number(d.bookings_by_customer_type.BUSINESS)}`,
          },
          {
            label: "Cancellation rate",
            value: c.cancellation_rate_percent
              ? `${Number(c.cancellation_rate_percent).toFixed(1)}%`
              : "0%",
            note: topReason
              ? `Top reason: ${label(topReason.reason_code).toLowerCase()}`
              : "No cancellations",
          },
          {
            label: "Drivers online now",
            value: number(free + busy),
            note: `${free} free · ${busy} on delivery`,
          },
        ]}
      />

      <div className="dash-grid">
        <DashCard
          title="Bookings per day"
          sub={`${number(demand.data.series.reduce((n, p) => n + p.bookings_count, 0))} bookings · hover a bar for the date`}
        >
          <ColumnChart
            points={demand.data.series.map((p) => {
              const date = new Date(p.date + "T00:00:00+05:30");
              return {
                label:
                  demand.data.series.length > 8
                    ? dayMonth.format(date)
                    : weekday.format(date),
                value: p.bookings_count,
                title: `${dayMonth.format(date)}: ${p.bookings_count} bookings`,
              };
            })}
          />
        </DashCard>

        <DashCard
          title="Needs attention"
          sub={`${openAlerts.length + (onboarding.length ? 1 : 0) + (verifications.length ? 1 : 0) + (waiting ? 1 : 0) + (sos ? 1 : 0)} items`}
        >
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
                  {number(waiting)} {waiting === 1 ? "order is" : "orders are"}{" "}
                  waiting for a driver
                </span>
                <Link href="/orders" className="dash-button">
                  Assign
                </Link>
              </li>
            )}
            {onboarding.length > 0 && (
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
            {verifications.length > 0 && (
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
            {!sos &&
              !waiting &&
              !onboarding.length &&
              !verifications.length &&
              !openAlerts.length && (
                <li className="dash-empty">
                  All clear. Nothing needs you right now.
                </li>
              )}
          </ul>
        </DashCard>
      </div>
    </div>
  );
}
