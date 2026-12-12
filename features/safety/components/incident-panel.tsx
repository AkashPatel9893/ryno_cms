"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Phone } from "lucide-react";
import {
  dateTime,
  label,
  post,
  useApi,
  useWorkspace,
  type Actions,
  type Page,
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

type LogEntry = {
  event_type: string;
  actor_type: string;
  actor_user_id: string | null;
  note: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

type Detail = IncidentItem & {
  description: string | null;
  raiser: Party;
  driver: Party | null;
  customer: Party;
  trip: { trip_number: string; status: string } | null;
  vehicle: {
    registration_number: string;
    make: string | null;
    model: string | null;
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
  log: LogEntry[];
};

type Staff = {
  id: string;
  name: string | null;
  email?: string | null;
  phone: string;
  status: string;
  role_code?: string | null;
  role_codes?: string[];
};

const STEPS = [
  { item: "REACH_DRIVER", text: "Reached the driver" },
  { item: "CONFIRM_NO_INJURY", text: "Confirmed no one is hurt" },
  { item: "INFORM_CUSTOMER", text: "Told the customer" },
  { item: "GOODS_DECISION", text: "Decided what happens to the goods" },
];
const GOODS = ["CONTINUE", "RETURN", "REASSIGN"];

function canHandleSafety(staff: Staff): boolean {
  const roles =
    staff.role_codes && staff.role_codes.length > 0
      ? staff.role_codes
      : staff.role_code
        ? [staff.role_code]
        : [];
  return roles.some(
    (r) => r === "ADMIN_SUPER" || r === "OPS_AGENT" || r.includes("SAFETY"),
  );
}

function formatDetailValue(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "string" || typeof val === "number") return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function logSummary(
  entry: LogEntry,
  staffById: ReadonlyMap<string, Staff>,
  myId: string | null,
): { text: string; extraDetails: [string, unknown][] } {
  const d = entry.details ?? {};
  const consumedKeys = new Set<string>();
  let text = entry.note ?? "";

  if (entry.event_type === "CHECKLIST_UPDATED") {
    consumedKeys.add("item");
    consumedKeys.add("done");
    consumedKeys.add("goods_decision");
    consumedKeys.add("by");
    consumedKeys.add("at");
    text = `${label(d.item)} ${d.done ? "done" : "undone"}${d.goods_decision ? ` (${label(d.goods_decision)})` : ""}`;
  } else if (entry.event_type === "CLOSED") {
    consumedKeys.add("outcome");
    text = `${label(d.outcome)}${entry.note ? `: ${entry.note}` : ""}`;
  } else if (entry.event_type === "ASSIGNED") {
    consumedKeys.add("assigned_to_user_id");
    const targetId =
      typeof d.assigned_to_user_id === "string" ? d.assigned_to_user_id : null;
    const targetName = targetId
      ? targetId === myId
        ? "you"
        : staffById.get(targetId)?.name ||
          staffById.get(targetId)?.phone ||
          `admin ${targetId.slice(0, 8)}`
      : null;
    text = targetName
      ? `Assigned to ${targetName}`
      : (entry.note ?? "Assigned");
  }

  const extraDetails = Object.entries(d).filter(
    ([k, v]) =>
      !consumedKeys.has(k) && v !== null && v !== undefined && v !== "",
  );
  return { text, extraDetails };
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
  const { user, can, loaded } = useWorkspace();
  const myId = user?.id ?? null;
  const canStaff = loaded && can("staff.manage");

  const state = useApi<[Detail]>([`/admin/incidents/${item.id}`]);
  // Gate /admin/staff strictly on staff.manage so OPS/Safety-only agents never hit 403.
  const staff = useApi<[Page<Staff>]>(
    ["/admin/staff?status=ACTIVE&limit=100"],
    canStaff,
  );
  const allStaff = useMemo(() => staff.data?.[0].items ?? [], [staff.data]);
  const staffById = useMemo(
    () => new Map(allStaff.map((s) => [s.id, s])),
    [allStaff],
  );
  const eligiblePeople = useMemo(
    () =>
      allStaff.filter(
        (s) =>
          (s.status === "ACTIVE" && canHandleSafety(s)) ||
          s.id === item.assigned_to_user_id,
      ),
    [allStaff, item.assigned_to_user_id],
  );

  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState("RESOLVED");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const detail = state.data?.[0];
  const open = (detail?.status ?? item.status) === "OPEN";
  const urgent = item.type === "SOS" && open;
  const assignedTo = detail?.assigned_to_user_id ?? item.assigned_to_user_id;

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
    `${s.name || s.email || s.phone}${s.id === myId ? " (you)" : ""}`;

  const actorLabel = (entry: LogEntry): string => {
    if (entry.actor_user_id && entry.actor_user_id === myId) {
      return `${label(entry.actor_type)} (you)`;
    }
    if (entry.actor_user_id) {
      const matched = staffById.get(entry.actor_user_id);
      if (matched?.name || matched?.email) {
        return `${label(entry.actor_type)} · ${matched.name || matched.email}`;
      }
      return `${label(entry.actor_type)} · ${entry.actor_user_id.slice(0, 8)}`;
    }
    return label(entry.actor_type);
  };

  const vehicleMakeModel = detail?.vehicle
    ? [detail.vehicle.make, detail.vehicle.model].filter(Boolean).join(" ")
    : "";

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
          {open && canStaff && (
            <label className="safety-owner">
              <span>Owner</span>
              <select
                value={assignedTo ?? ""}
                disabled={busy !== "" || !detail || !staff.data}
                onChange={(e) => {
                  const who = eligiblePeople.find(
                    (s) => s.id === e.target.value,
                  );
                  if (!who) return;
                  void run(
                    "owner",
                    "assign",
                    { admin_user_id: who.id },
                    `${item.incident_number} is now with ${nameOf(who)}.`,
                  );
                }}
              >
                {!assignedTo && <option value="">Nobody yet</option>}
                {assignedTo &&
                  !eligiblePeople.some((s) => s.id === assignedTo) && (
                    <option value={assignedTo}>
                      {assignedTo === myId
                        ? "You"
                        : `Admin ${assignedTo.slice(0, 8)}`}
                    </option>
                  )}
                {eligiblePeople.map((s) => (
                  <option key={s.id} value={s.id}>
                    {nameOf(s)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {open && !canStaff && assignedTo && assignedTo === myId && (
            <span className="order-pill good">Assigned to you</span>
          )}
          {open && assignedTo !== myId && (
            <button
              type="button"
              className="dash-button"
              disabled={busy !== "" || !detail}
              onClick={() =>
                run("claim", "assign", {}, `${item.incident_number} is yours.`)
              }
            >
              {busy === "claim" ? "Assigning…" : "Assign to me"}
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
                {detail.vehicle.vehicle_type_name}
                {vehicleMakeModel ? ` (${vehicleMakeModel})` : ""}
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
                {detail.log.map((entry, i) => {
                  const { text, extraDetails } = logSummary(
                    entry,
                    staffById,
                    myId,
                  );
                  return (
                    <li key={entry.created_at + i}>
                      <time>{dateTime(entry.created_at)}</time>
                      <div>
                        <span
                          className={
                            entry.actor_type === "ADMIN" ? "internal" : ""
                          }
                        >
                          {label(entry.event_type)} · {actorLabel(entry)}
                        </span>
                        {text && <p>{text}</p>}
                        {extraDetails.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {extraDetails.map(([k, v]) => (
                              <span
                                key={k}
                                className="rounded border border-[var(--line)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--muted)]"
                              >
                                {label(k)}: {formatDetailValue(v)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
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
