"use client";
import { useEffect, useState } from "react";
import { dateTime, label, rupees, useApi, type Page } from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { IncidentPanel, type IncidentItem } from "./incident-panel";
import { ClaimPanel, type ClaimItem } from "./claim-panel";

type Inbox<T> = Page<T> & { status_counts: Record<string, number> };

const tabs = ["Incidents", "Goods claims"] as const;
type Tab = (typeof tabs)[number];

const INCIDENT_TYPES = ["SOS", "ACCIDENT", "RUDE_BEHAVIOUR", "OTHER"];
const incidentViews = [
  { name: "Open", status: "OPEN" },
  { name: "Closed", status: "CLOSED" },
  { name: "All", status: "" },
];
const CLAIM_TYPES = ["DAMAGED", "LOST"];
const claimViews = [
  { name: "To review", status: "SUBMITTED" },
  { name: "Approved", status: "APPROVED" },
  { name: "Partial", status: "PARTIAL" },
  { name: "Rejected", status: "REJECTED" },
  { name: "All", status: "" },
];

function params(values: Record<string, string>) {
  return new URLSearchParams(
    Object.fromEntries(Object.entries(values).filter(([, v]) => v)),
  ).toString();
}

export function SafetyScreen({ actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Incidents");
  // Counts for the header: one item is enough, status_counts covers every status.
  const counts = useApi<[Inbox<IncidentItem>, Inbox<ClaimItem>]>([
    "/admin/incidents?limit=1",
    "/admin/claims?limit=1",
  ]);
  const openIncidents = counts.data?.[0].status_counts.OPEN ?? null;
  const claimsToReview = counts.data?.[1].status_counts.SUBMITTED ?? null;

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
          {claimsToReview != null && (
            <span className={"order-pill " + (claimsToReview ? "wait" : "")}>
              {claimsToReview} {claimsToReview === 1 ? "claim" : "claims"} to
              review
            </span>
          )}
        </div>
      </div>

      {tab === "Incidents" ? (
        <IncidentQueue actions={actions} />
      ) : (
        <ClaimQueue actions={actions} />
      )}
    </div>
  );
}

function Filters({
  search,
  onSearch,
  placeholder,
  views,
  view,
  onView,
  types,
  type,
  onType,
  statusCounts,
}: {
  search: string;
  onSearch: (v: string) => void;
  placeholder: string;
  views: { name: string; status: string }[];
  view: number;
  onView: (i: number) => void;
  types: string[];
  type: string;
  onType: (v: string) => void;
  statusCounts?: Record<string, number>;
}) {
  return (
    <div className="safety-list-head drivers-filters">
      <input
        aria-label="Search"
        placeholder={placeholder}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
      />
      <select
        aria-label="Type"
        value={type}
        onChange={(e) => onType(e.target.value)}
      >
        <option value="">All types</option>
        {types.map((t) => (
          <option key={t} value={t}>
            {label(t)}
          </option>
        ))}
      </select>
      <div className="dash-segmented" role="group" aria-label="Status">
        {views.map((v, i) => (
          <button
            key={v.name}
            type="button"
            aria-pressed={view === i}
            className={view === i ? "active" : ""}
            onClick={() => onView(i)}
          >
            {v.name}
            {statusCounts && v.status && statusCounts[v.status]
              ? ` ${statusCounts[v.status]}`
              : ""}
          </button>
        ))}
      </div>
    </div>
  );
}

function IncidentQueue({ actions }: { actions: ScreenProps["actions"] }) {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState(0);
  const [type, setType] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const cursor = cursors.at(-1) || "";
  const state = useApi<[Inbox<IncidentItem>]>([
    `/admin/incidents?${params({
      status: incidentViews[view].status,
      type,
      q,
      cursor,
      limit: "25",
    })}`,
  ]);
  const page = state.data?.[0] ?? null;
  const items = page?.items ?? [];
  const current = items.find((t) => t.id === selectedId) ?? items[0] ?? null;
  const reset = () => setCursors([""]);

  return (
    <div className="safety-body">
      <div className="safety-list">
        <Filters
          search={search}
          onSearch={(v) => {
            setSearch(v);
            reset();
          }}
          placeholder="Incident or order number, or phone digits"
          views={incidentViews}
          view={view}
          onView={(i) => {
            setView(i);
            reset();
          }}
          types={INCIDENT_TYPES}
          type={type}
          onType={(v) => {
            setType(v);
            reset();
          }}
          statusCounts={page?.status_counts}
        />
        {!page ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : items.length === 0 ? (
          <p className="dash-empty orders-empty">No incidents match.</p>
        ) : (
          <>
            <ul className="safety-items">
              {items.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={current?.id === t.id}
                    className={
                      "safety-item" +
                      (current?.id === t.id ? " active" : "") +
                      (t.type === "SOS" && t.status === "OPEN" ? " urgent" : "")
                    }
                    onClick={() => setSelectedId(t.id)}
                  >
                    <span className="safety-item-top">
                      <strong>
                        {label(t.type)} · {label(t.raiser_type)}
                      </strong>
                      <StatusPill open={t.status === "OPEN"} />
                    </span>
                    <small>
                      {t.incident_number} · order {t.order_number} ·{" "}
                      {dateTime(t.created_at)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            <Pager
              count={page.total_count}
              cursor={cursor}
              next={page.next_cursor}
              onNext={(next) => setCursors([...cursors, next])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </div>
      {current ? (
        <IncidentPanel key={current.id} item={current} actions={actions} />
      ) : (
        <div />
      )}
    </div>
  );
}

function ClaimQueue({ actions }: { actions: ScreenProps["actions"] }) {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [view, setView] = useState(0);
  const [type, setType] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const cursor = cursors.at(-1) || "";
  const state = useApi<[Inbox<ClaimItem>]>([
    `/admin/claims?${params({
      status: claimViews[view].status,
      claim_type: type,
      q,
      cursor,
      limit: "25",
    })}`,
  ]);
  const page = state.data?.[0] ?? null;
  const items = page?.items ?? [];
  const current = items.find((c) => c.id === selectedId) ?? items[0] ?? null;
  const reset = () => setCursors([""]);

  return (
    <div className="safety-body">
      <div className="safety-list">
        <Filters
          search={search}
          onSearch={(v) => {
            setSearch(v);
            reset();
          }}
          placeholder="Claim or order number, or phone digits"
          views={claimViews}
          view={view}
          onView={(i) => {
            setView(i);
            reset();
          }}
          types={CLAIM_TYPES}
          type={type}
          onType={(v) => {
            setType(v);
            reset();
          }}
          statusCounts={page?.status_counts}
        />
        {!page ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : items.length === 0 ? (
          <p className="dash-empty orders-empty">No claims match.</p>
        ) : (
          <>
            <ul className="safety-items">
              {items.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-pressed={current?.id === c.id}
                    className={
                      "safety-item" + (current?.id === c.id ? " active" : "")
                    }
                    onClick={() => setSelectedId(c.id)}
                  >
                    <span className="safety-item-top">
                      <strong>
                        {label(c.claim_type)}
                        {c.claimed_amount && ` · ${rupees(c.claimed_amount)}`}
                      </strong>
                      <ClaimPill status={c.status} />
                    </span>
                    <small>
                      {c.claim_number} · order {c.order_number} ·{" "}
                      {dateTime(c.created_at)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            <Pager
              count={page.total_count}
              cursor={cursor}
              next={page.next_cursor}
              onNext={(next) => setCursors([...cursors, next])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </div>
      {current ? (
        <ClaimPanel key={current.id} item={current} actions={actions} />
      ) : (
        <div />
      )}
    </div>
  );
}

export function StatusPill({ open }: { open: boolean }) {
  return (
    <span className={"order-pill " + (open ? "bad" : "good")}>
      {open ? "Open" : "Closed"}
    </span>
  );
}

export function ClaimPill({ status }: { status: string }) {
  const tone =
    status === "SUBMITTED" ? "wait" : status === "REJECTED" ? "bad" : "good";
  const text = status === "SUBMITTED" ? "To review" : label(status);
  return <span className={"order-pill " + tone}>{text}</span>;
}
