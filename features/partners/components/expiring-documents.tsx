"use client";
import Link from "next/link";
import { useState } from "react";
import { BellRing, ExternalLink } from "lucide-react";
import {
  dateTime,
  label,
  post,
  useApi,
  useWorkspace,
  type Actions,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { formatIstDate } from "./kyc-evidence";

type ExpiringDocument = {
  id: string;
  scope: "DRIVER" | "VEHICLE";
  document_type: string;
  driver: { id: string; name: string; driver_number: string } | null;
  vehicle_id?: string | null;
  vehicle_registration: string | null;
  expiry_date: string;
  days_left: number;
  reminder_sent_at: string | null;
};
type ExpiringPage = {
  items: ExpiringDocument[];
  next_cursor: string | null;
  total_count: number;
  status_counts: Record<string, number>;
};

const windows = [7, 15, 30, 60];
const DOC_NAMES: Record<string, string> = {
  PUC: "PUC",
  RC: "RC",
  DRIVING_LICENCE: "Driving licence",
  INSURANCE: "Insurance",
  FITNESS: "Fitness certificate",
  STATE_PERMIT: "State permit",
  NATIONAL_PERMIT: "National permit",
};
const docName = (type: string) => DOC_NAMES[type] ?? label(type);

function remind(actions: Actions, d: ExpiringDocument) {
  const whose =
    d.scope === "VEHICLE"
      ? `every driver on ${d.vehicle_registration ?? "this vehicle"}`
      : (d.driver?.name ?? "the driver");
  actions.dialog({
    title: `Remind about ${docName(d.document_type)}`,
    body: (
      <p className="muted">
        Sends an app notification to {whose} now. No SMS. Every send is
        recorded.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (at least 3 characters)",
        required: true,
      },
    ],
    submitLabel: "Send reminder",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Give a reason (at least 3 characters).");
      const res = await post<{ notified_drivers: number }>(
        `/admin/documents/${d.id}/remind`,
        { reason },
      );
      actions.refresh();
      actions.notify(
        `Reminder sent to ${res.notified_drivers} driver${res.notified_drivers === 1 ? "" : "s"}.`,
      );
    },
  });
}

/** Licences, RC, insurance, PUC and fitness that expire soon or already have. Drivers are reminded 15 and 4 days ahead. */
export function ExpiringDocuments({ actions }: { actions: Actions }) {
  const { loaded, can } = useWorkspace();
  const canReviewKyc = loaded && can("kyc.review");
  const [days, setDays] = useState(30);
  const [expired, setExpired] = useState(true);
  const [cursors, setCursors] = useState<string[]>([""]);
  const params = new URLSearchParams({
    days: String(days),
    include_expired: String(expired),
    limit: "25",
  });
  if (cursors.at(-1)) params.set("cursor", cursors.at(-1)!);
  const state = useApi<[ExpiringPage]>(
    [`/admin/documents/expiring?${params}`],
    canReviewKyc,
  );
  const page = state.data?.[0];

  return (
    <DashCard
      title="Expiring documents"
      sub="Drivers get reminders 15 and 4 days before expiry. An expired document takes an idle driver offline."
      action={
        page && (
          <span className="order-pill bad">
            {page.status_counts.EXPIRED ?? 0} expired ·{" "}
            {page.status_counts.EXPIRING ?? 0} expiring
          </span>
        )
      }
    >
      <div className="orders-filters">
        <div className="dash-segmented" role="group" aria-label="Window">
          {windows.map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={days === w}
              className={days === w ? "active" : ""}
              onClick={() => {
                setDays(w);
                setCursors([""]);
              }}
            >
              Next {w} days
            </button>
          ))}
        </div>
        <label className="pricing-check">
          <input
            type="checkbox"
            checked={expired}
            onChange={(e) => {
              setExpired(e.target.checked);
              setCursors([""]);
            }}
          />
          Include expired
        </label>
      </div>
      {!page ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : page.items.length === 0 ? (
        <p className="dash-empty orders-empty">
          Nothing expires in the next {days} days.
        </p>
      ) : (
        <>
          <div className="orders-table-wrap">
            <table className="dash-table orders-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Driver</th>
                  <th>Expires</th>
                  <th>Last reminder</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {page.items.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{docName(d.document_type)}</strong>
                      <small>
                        {d.scope === "VEHICLE"
                          ? (d.vehicle_registration ?? "Vehicle")
                          : "Driver document"}
                      </small>
                    </td>
                    <td>
                      {d.driver ? (
                        <>
                          {d.driver.name}
                          <small>{d.driver.driver_number}</small>
                        </>
                      ) : (
                        <span className="drivers-hint">No active driver</span>
                      )}
                    </td>
                    <td>
                      <span
                        className={
                          "order-pill " +
                          (d.days_left < 0
                            ? "bad"
                            : d.days_left <= 4
                              ? "bad"
                              : "wait")
                        }
                      >
                        {d.days_left < 0
                          ? `Expired ${-d.days_left}d ago`
                          : d.days_left === 0
                            ? "Today"
                            : `In ${d.days_left}d`}
                      </span>
                      <small>{formatIstDate(d.expiry_date)}</small>
                    </td>
                    <td className="orders-date">
                      {d.reminder_sent_at ? dateTime(d.reminder_sent_at) : "—"}
                    </td>
                    <td className="staff-row-actions">
                      <div className="drivers-row-actions">
                        {d.driver?.id && (
                          <Link
                            href={`/partners/drivers/${encodeURIComponent(d.driver.id)}/verification`}
                            className="dash-button inline-flex items-center gap-1 no-underline"
                          >
                            <ExternalLink size={13} aria-hidden="true" /> Review
                            driver
                          </Link>
                        )}
                        <button
                          type="button"
                          className="dash-button"
                          disabled={!d.driver}
                          title={
                            !d.driver
                              ? "No active driver assigned to receive a reminder"
                              : undefined
                          }
                          onClick={() => remind(actions, d)}
                        >
                          <BellRing size={14} aria-hidden="true" /> Remind
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            count={page.total_count}
            cursor={cursors.at(-1) || ""}
            next={page.next_cursor}
            onPrevious={() => setCursors((c) => c.slice(0, -1))}
            onNext={(next) => setCursors((c) => [...c, next])}
          />
        </>
      )}
    </DashCard>
  );
}
