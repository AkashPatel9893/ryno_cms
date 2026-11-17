"use client";
import { useState } from "react";
import { dateTime, label, useApi, type Page } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { IncidentPanel, type Ticket } from "./incident-panel";

type Inbox = Page<Ticket> & { status_counts: Record<string, number> };

/** Safety reports are support tickets in these categories until the incidents backend (#49) exists. */
const INCIDENTS = "DRIVER_BEHAVIOUR";
const CLAIMS = "DAMAGE";
const openStatuses = [
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "WAITING_INTERNAL",
];
const tabs = ["Incidents", "Goods claims"] as const;
type Tab = (typeof tabs)[number];

function openCount(inbox: Inbox | undefined) {
  if (!inbox) return null;
  return openStatuses.reduce((n, s) => n + (inbox.status_counts[s] ?? 0), 0);
}

export function SafetyScreen({ actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Incidents");
  const incidents = useApi<[Inbox]>([
    `/admin/support/inbox?category=${INCIDENTS}&limit=50`,
  ]);
  const claims = useApi<[Inbox]>([
    `/admin/support/inbox?category=${CLAIMS}&limit=50`,
  ]);
  const openIncidents = openCount(incidents.data?.[0]);
  const openClaims = openCount(claims.data?.[0]);

  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Safety views">
          {tabs.map((t) => (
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
        <div className="safety-counts">
          {openIncidents != null && (
            <span className={"order-pill " + (openIncidents ? "bad" : "")}>
              {openIncidents} open
            </span>
          )}
          {openClaims != null && (
            <span className={"order-pill " + (openClaims ? "wait" : "")}>
              {openClaims} {openClaims === 1 ? "claim" : "claims"} to review
            </span>
          )}
        </div>
      </div>

      {tab === "Incidents" && (
        <TicketQueue
          kind="incident"
          inbox={incidents.data?.[0]}
          error={incidents.error}
          actions={actions}
        />
      )}
      {tab === "Goods claims" && (
        <TicketQueue
          kind="claim"
          inbox={claims.data?.[0]}
          error={claims.error}
          actions={actions}
        />
      )}
    </div>
  );
}

function TicketQueue({
  kind,
  inbox,
  error,
  actions,
}: {
  kind: "incident" | "claim";
  inbox: Inbox | undefined;
  error: string | null;
  actions: ScreenProps["actions"];
}) {
  const [showClosed, setShowClosed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const items = (inbox?.items ?? []).filter(
    (t) => showClosed || openStatuses.includes(t.status),
  );
  const current = items.find((t) => t.id === selectedId) ?? items[0] ?? null;

  return (
    <div className="safety-body">
      <div className="safety-list">
        <div className="safety-list-head">
          <div className="dash-segmented">
            <button
              type="button"
              className={!showClosed ? "active" : ""}
              onClick={() => setShowClosed(false)}
            >
              Open
            </button>
            <button
              type="button"
              className={showClosed ? "active" : ""}
              onClick={() => setShowClosed(true)}
            >
              All
            </button>
          </div>
        </div>

        {!inbox ? (
          <LoadState error={error} retry={actions.refresh} />
        ) : items.length === 0 ? (
          <p className="dash-empty orders-empty">
            {kind === "incident"
              ? "No open safety reports."
              : "No open damage or loss claims."}
          </p>
        ) : (
          <ul className="safety-items">
            {items.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  aria-pressed={current?.id === t.id}
                  className={
                    "safety-item" +
                    (current?.id === t.id ? " active" : "") +
                    (t.priority === "URGENT" ? " urgent" : "")
                  }
                  onClick={() => setSelectedId(t.id)}
                >
                  <span className="safety-item-top">
                    <strong>{t.subject}</strong>
                    <TicketPill status={t.status} />
                  </span>
                  <small>
                    {t.ticket_number} · {dateTime(t.created_at)}
                    {t.priority !== "NORMAL" && ` · ${label(t.priority)}`}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {current ? (
        <IncidentPanel
          key={current.id}
          ticket={current}
          kind={kind}
          actions={actions}
        />
      ) : (
        <div />
      )}
    </div>
  );
}

export function TicketPill({ status }: { status: string }) {
  const tone =
    status === "OPEN"
      ? "bad"
      : ["RESOLVED", "CLOSED"].includes(status)
        ? "good"
        : "wait";
  const text =
    status === "OPEN"
      ? "Open"
      : ["RESOLVED", "CLOSED"].includes(status)
        ? "Closed"
        : "In review";
  return <span className={"order-pill " + tone}>{text}</span>;
}
