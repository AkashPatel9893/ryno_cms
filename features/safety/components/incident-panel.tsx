"use client";
import { useState } from "react";
import Link from "next/link";
import { Phone } from "lucide-react";
import {
  dateTime,
  label,
  post,
  useApi,
  type Actions,
  type Page,
  type Row,
} from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";

/** One row of `GET /admin/incidents`. */
export type IncidentItem = {
  id: string;
  incident_number: string;
  type: string;
  status: string;
  outcome: string | null;
  raiser_type: string;
  raiser_phone_masked: string;
  raiser_phone_full?: string | null;
  order_id: string;
  order_number: string;
  assigned_to_user_id: string | null;
  created_at: string;
  closed_at: string | null;
};
type Party = {
  role: string;
  user_id: string;
  name: string;
  phone_masked: string;
  phone_full?: string | null;
};
type Detail = IncidentItem & {
  description: string | null;
  raiser: Party;
  driver: Party | null;
  customer: Party;
  trip: { trip_number: string; status: string } | null;
  vehicle: {
    registration_number: string;
    make: string;
    model: string;
    vehicle_type_name: string;
  } | null;
  where_they_are: {
    source: "LIVE" | "AT_RAISE" | "NONE";
    latitude: number | null;
    longitude: number | null;
    speed_kph: number | null;
    updated_at: string | null;
    stale: boolean;
  };
  route: {
    sequence_number: number;
    stop_type: string;
    address_line_1: string;
    area_label: string | null;
  }[];
  checklist: Record<
    string,
    { done: boolean; at: string; goods_decision: string | null } | undefined
  >;
  resolution_note: string | null;
  version: number;
  log: {
    event_type: string;
    actor_type: string;
    note: string | null;
    details: Record<string, unknown>;
    created_at: string;
  }[];
};

type Staff = { id: string; name: string | null; phone: string; status: string };

const STEPS = [
  { item: "REACH_DRIVER", text: "Reached the driver" },
  { item: "CONFIRM_NO_INJURY", text: "Confirmed no one is hurt" },
  { item: "INFORM_CUSTOMER", text: "Told the customer" },
  { item: "GOODS_DECISION", text: "Decided what happens to the goods" },
];
const GOODS = ["CONTINUE", "RETURN", "REASSIGN"];

function logText(entry: Detail["log"][number]) {
  const d = entry.details;
  if (entry.event_type === "CHECKLIST_UPDATED")
    return `${label(d.item)} ${d.done ? "done" : "undone"}${d.goods_decision ? ` (${label(d.goods_decision)})` : ""}`;
  if (entry.event_type === "CLOSED")
    return `${label(d.outcome)}${entry.note ? `: ${entry.note}` : ""}`;
  return entry.note ?? "";
}

function PartyLine({ title, party }: { title: string; party: Party | null }) {
  if (!party) return null;
  const phone = party.phone_full || party.phone_masked;
  return (
    <p className="safety-description">
      <strong>{title}:</strong> {party.name} ·{" "}
      {party.phone_full ? <a href={`tel:${phone}`}>{phone}</a> : phone}
    </p>
  );
}

/** The selected incident: who and where, the response steps, and the log with notes and closing. */
export function IncidentPanel({
  item,
  actions,
}: {
  item: IncidentItem;
  actions: Actions;
}) {
  const state = useApi<[Detail]>([`/admin/incidents/${item.id}`]);
  const me = useApi<[{ user: Row }]>(["/admin/workspace"]);
  const myId = me.data?.[0].user.id;
  const staff = useApi<[Page<Staff>]>(["/admin/staff?status=ACTIVE&limit=100"]);
  const people = (staff.data?.[0].items ?? []).filter(
    (s) => s.status === "ACTIVE" || s.id === item.assigned_to_user_id,
  );
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState("RESOLVED");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const detail = state.data?.[0];
  const open = (detail?.status ?? item.status) === "OPEN";
  const urgent = item.type === "SOS" && open;

  const run = async (
    what: string,
    path: string,
    body: object,
    done: string,
  ) => {
    setBusy(what);
    setError("");
    try {
      await post(`/admin/incidents/${item.id}/${path}`, {
        ...body,
        expected_version: detail?.version,
      });
      if (what === "note" || what === "close") setNote("");
      actions.refresh();
      actions.notify(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy("");
    }
  };

  const where = detail?.where_they_are;
  const nameOf = (s: Staff) =>
    `${s.name || s.phone}${s.id === myId ? " (you)" : ""}`;

  return (
    <div className="safety-detail">
      <section className={"safety-banner" + (urgent ? " urgent" : "")}>
        <div>
          <strong>
            {label(item.type)} raised by {label(item.raiser_type)}
          </strong>
          <small>
            {item.incident_number} · opened {dateTime(item.created_at)}
            {!open &&
              ` · closed ${dateTime(item.closed_at)} (${label(item.outcome)})`}
          </small>
        </div>
        <div className="safety-banner-actions">
          {open && (
            <label className="safety-owner">
              <span>Owner</span>
              <select
                value={item.assigned_to_user_id ?? ""}
                disabled={busy !== "" || !detail || !staff.data}
                onChange={(e) => {
                  const who = people.find((s) => s.id === e.target.value);
                  if (!who) return;
                  void run(
                    "owner",
                    "assign",
                    { admin_user_id: who.id },
                    `${item.incident_number} is now with ${nameOf(who)}.`,
                  );
                }}
              >
                {!item.assigned_to_user_id && (
                  <option value="">Nobody yet</option>
                )}
                {item.assigned_to_user_id &&
                  !people.some((s) => s.id === item.assigned_to_user_id) && (
                    <option value={item.assigned_to_user_id}>
                      Another admin
                    </option>
                  )}
                {people.map((s) => (
                  <option key={s.id} value={s.id}>
                    {nameOf(s)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {open && item.assigned_to_user_id !== myId && (
            <button
              type="button"
              className="dash-button"
              disabled={busy !== "" || !detail}
              onClick={() =>
                run("claim", "assign", {}, `${item.incident_number} is yours.`)
              }
            >
              {busy === "claim" ? "Taking…" : "Take it"}
            </button>
          )}
          <button
            type="button"
            className="dash-button"
            onClick={() =>
              actions.inspect(
                `Order ${item.order_number}`,
                `/admin/orders/${item.order_id}`,
              )
            }
          >
            Open order
          </button>
          {open && ["SOS", "ACCIDENT"].includes(item.type) && (
            <a className="dash-button safety-112" href="tel:112">
              <Phone size={13} aria-hidden="true" /> Call 112
            </a>
          )}
        </div>
      </section>

      {!detail ? (
        <DashCard title="Details">
          <p className="dash-empty">{state.error ?? "Loading…"}</p>
        </DashCard>
      ) : (
        <>
          <DashCard title="What happened">
            <p className="safety-description">
              {detail.description || "No description (SOS button)."}
            </p>
            <PartyLine title="Raised by" party={detail.raiser} />
            {detail.driver &&
              detail.driver.user_id !== detail.raiser.user_id && (
                <PartyLine title="Driver" party={detail.driver} />
              )}
            {detail.customer.user_id !== detail.raiser.user_id && (
              <PartyLine title="Customer" party={detail.customer} />
            )}
            {detail.vehicle && (
              <p className="safety-description">
                <strong>Vehicle:</strong> {detail.vehicle.registration_number} ·{" "}
                {detail.vehicle.vehicle_type_name} ({detail.vehicle.make}{" "}
                {detail.vehicle.model})
              </p>
            )}
            {detail.trip && (
              <p className="safety-description">
                <strong>Trip:</strong> {detail.trip.trip_number} ·{" "}
                {label(detail.trip.status)}
              </p>
            )}
          </DashCard>

          <DashCard
            title="Where they are"
            sub={
              where?.source === "LIVE"
                ? `Live driver position${where.stale ? " (not updated recently)" : ""}`
                : where?.source === "AT_RAISE"
                  ? "Where it was raised (no live position)"
                  : "No location"
            }
          >
            {where && where.latitude != null && where.longitude != null ? (
              <p className="safety-description">
                <a
                  href={`https://www.google.com/maps?q=${where.latitude},${where.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Google Maps
                </a>
                {open && item.type === "SOS" && (
                  <>
                    {" · "}
                    <Link href={`/live-map?sos=${item.id}`}>
                      Open on live map
                    </Link>
                  </>
                )}
                {where.speed_kph != null &&
                  ` · ${Math.round(where.speed_kph)} km/h`}
                {where.updated_at && ` · ${dateTime(where.updated_at)}`}
              </p>
            ) : (
              <p className="dash-empty">No location was shared.</p>
            )}
            {detail.route.length > 0 && (
              <ol className="safety-log">
                {detail.route.map((s) => (
                  <li key={s.sequence_number}>
                    <time>{label(s.stop_type)}</time>
                    <div>
                      <p>
                        {s.address_line_1}
                        {s.area_label && `, ${s.area_label}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </DashCard>

          <DashCard title="Response steps" sub="Tick each step as you do it.">
            <div className="safety-note">
              {STEPS.map((s) => {
                const entry = detail.checklist[s.item];
                const done = entry?.done === true;
                return (
                  <label key={s.item} className="safety-check">
                    <input
                      type="checkbox"
                      checked={done}
                      disabled={!open || busy !== ""}
                      onChange={(e) => {
                        if (s.item === "GOODS_DECISION" && e.target.checked)
                          return; // needs a choice: picked from the list below
                        void run(
                          "step",
                          "checklist",
                          { item: s.item, done: e.target.checked },
                          "Saved.",
                        );
                      }}
                    />
                    <span>
                      {s.text}
                      {entry?.goods_decision &&
                        `: ${label(entry.goods_decision)}`}
                    </span>
                    {s.item === "GOODS_DECISION" && open && !done && (
                      <select
                        aria-label="Goods decision"
                        value=""
                        disabled={busy !== ""}
                        onChange={(e) =>
                          void run(
                            "step",
                            "checklist",
                            {
                              item: s.item,
                              done: true,
                              goods_decision: e.target.value,
                            },
                            "Saved.",
                          )
                        }
                      >
                        <option value="">Choose…</option>
                        {GOODS.map((g) => (
                          <option key={g} value={g}>
                            {label(g)}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                );
              })}
              <small className="muted">
                Choosing &quot;Reassign&quot; only records it. Reassign the
                order from Orders.
              </small>
            </div>
          </DashCard>

          <DashCard title="Log" sub="Oldest first.">
            {detail.log.length === 0 ? (
              <p className="dash-empty">Nothing logged yet.</p>
            ) : (
              <ol className="safety-log">
                {detail.log.map((entry, i) => (
                  <li key={entry.created_at + i}>
                    <time>{dateTime(entry.created_at)}</time>
                    <div>
                      <span
                        className={
                          entry.actor_type === "ADMIN" ? "internal" : ""
                        }
                      >
                        {label(entry.event_type)} · {label(entry.actor_type)}
                      </span>
                      {logText(entry) && <p>{logText(entry)}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {!open && detail.resolution_note && (
              <p className="safety-resolution">
                Closed: {detail.resolution_note}
              </p>
            )}
            <div className="safety-note">
              <label>
                <span>{open ? "Note" : "Follow-up note"}</span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  placeholder="What happened, who you spoke to, next step"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              {error && (
                <p className="order-error" role="alert">
                  {error}
                </p>
              )}
              <div className="safety-note-actions">
                <button
                  type="button"
                  className="dash-button"
                  disabled={busy !== "" || note.trim().length < 1}
                  onClick={() =>
                    run("note", "notes", { note: note.trim() }, "Note added.")
                  }
                >
                  {busy === "note" ? "Saving…" : "Add note"}
                </button>
                {open && (
                  <>
                    <select
                      aria-label="Outcome"
                      value={outcome}
                      onChange={(e) => setOutcome(e.target.value)}
                    >
                      <option value="RESOLVED">Resolved</option>
                      <option value="FALSE_ALARM">False alarm</option>
                    </select>
                    <button
                      type="button"
                      className="button primary"
                      disabled={busy !== "" || note.trim().length < 3}
                      title="The note is saved as the closing reason"
                      onClick={() =>
                        run(
                          "close",
                          "resolve",
                          { outcome, note: note.trim() },
                          `${item.incident_number} closed.`,
                        )
                      }
                    >
                      {busy === "close" ? "Closing…" : "Close with this note"}
                    </button>
                  </>
                )}
              </div>
            </div>
          </DashCard>
        </>
      )}
    </div>
  );
}
