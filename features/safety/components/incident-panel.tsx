"use client";
import { useState } from "react";
import { Phone } from "lucide-react";
import { dateTime, label, post, useApi, type Actions } from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";

/** One row of `GET /admin/support/inbox`. */
export type Ticket = {
  id: string;
  ticket_number: string;
  category: string;
  priority: string;
  status: string;
  channel: string;
  subject: string;
  order_id: string | null;
  created_by_user_id: string;
  assigned_to_user_id: string | null;
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
};
type Detail = Ticket & {
  description: string;
  history: {
    action_type: string;
    reason: string;
    created_at: string;
  }[];
};
type Message = {
  id: string;
  sender_type: string;
  message: string;
  is_internal: boolean;
  created_at: string;
};

/** The selected report: what happened and the full log, with notes and closing. */
export function IncidentPanel({
  ticket,
  kind,
  actions,
}: {
  ticket: Ticket;
  kind: "incident" | "claim";
  actions: Actions;
}) {
  const state = useApi<[Detail, Message[]]>([
    `/admin/support/tickets/${ticket.id}`,
    `/admin/support/tickets/${ticket.id}/messages`,
  ]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "note" | "close">("");
  const [error, setError] = useState("");
  const closed = ["RESOLVED", "CLOSED"].includes(ticket.status);
  const detail = state.data?.[0];
  const log = state.data
    ? [
        ...state.data[1].map((m) => ({
          at: m.created_at,
          who: m.is_internal ? "Ops note" : label(m.sender_type),
          text: m.message,
          internal: m.is_internal,
        })),
        ...state.data[0].history.map((h) => ({
          at: h.created_at,
          who: label(h.action_type),
          text: h.reason,
          internal: true,
        })),
      ].sort((a, b) => a.at.localeCompare(b.at))
    : [];

  const send = async (what: "note" | "close") => {
    setBusy(what);
    setError("");
    try {
      if (what === "note")
        await post(`/admin/support/tickets/${ticket.id}/messages`, {
          message: note.trim(),
          internal: true,
        });
      else
        await post(`/admin/support/tickets/${ticket.id}/resolve`, {
          note: note.trim(),
        });
      setNote("");
      actions.refresh();
      actions.notify(
        what === "note" ? "Note added." : `${ticket.ticket_number} closed.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="safety-detail">
      <section
        className={
          "safety-banner" + (ticket.priority === "URGENT" ? " urgent" : "")
        }
      >
        <div>
          <strong>{ticket.subject}</strong>
          <small>
            {ticket.ticket_number} · {label(ticket.priority)} priority · opened{" "}
            {dateTime(ticket.created_at)}
          </small>
        </div>
        <div className="safety-banner-actions">
          {ticket.order_id && (
            <button
              type="button"
              className="dash-button"
              onClick={() =>
                actions.inspect(
                  `Order for ${ticket.ticket_number}`,
                  `/admin/orders/${ticket.order_id}`,
                )
              }
            >
              Open order
            </button>
          )}
          {kind === "incident" && (
            <a className="dash-button safety-112" href="tel:112">
              <Phone size={13} aria-hidden="true" /> Call 112
            </a>
          )}
        </div>
      </section>

      <DashCard title="What was reported">
        <p className="safety-description">
          {detail ? detail.description : (state.error ?? "Loading…")}
        </p>
      </DashCard>

      <DashCard
        title="Log"
        sub="Messages, ops notes and actions, oldest first."
      >
        {!state.data ? (
          <p className="dash-empty">{state.error ?? "Loading…"}</p>
        ) : log.length === 0 ? (
          <p className="dash-empty">Nothing logged yet.</p>
        ) : (
          <ol className="safety-log">
            {log.map((entry, i) => (
              <li key={entry.at + i}>
                <time>{dateTime(entry.at)}</time>
                <div>
                  <span className={entry.internal ? "internal" : ""}>
                    {entry.who}
                  </span>
                  <p>{entry.text}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
        {closed ? (
          ticket.resolution_note && (
            <p className="safety-resolution">
              Closed: {ticket.resolution_note}
            </p>
          )
        ) : (
          <div className="safety-note">
            <label>
              <span>Add note</span>
              <textarea
                rows={2}
                maxLength={2000}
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
                onClick={() => send("note")}
              >
                {busy === "note" ? "Saving…" : "Add note"}
              </button>
              <button
                type="button"
                className="button primary"
                disabled={busy !== "" || note.trim().length < 3}
                title="The note is saved as the closing reason"
                onClick={() => send("close")}
              >
                {busy === "close" ? "Closing…" : "Close with this note"}
              </button>
            </div>
          </div>
        )}
      </DashCard>
    </div>
  );
}
