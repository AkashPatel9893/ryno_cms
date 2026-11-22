"use client";
import { useState } from "react";
import { dateTime, label, post, useApi, type Actions } from "@/lib/cms/client";
import type { SupportTicket } from "./support-screen";

type Message = {
  id: string;
  sender_type: string;
  message: string;
  is_internal: boolean;
  created_at: string;
};

/** Starting points an agent edits before sending; nothing is sent without review. */
const canned = [
  "Sorry about this. I'm looking into it now and will update you shortly.",
  "Thanks for your patience. Could you share a photo so we can check?",
  "Your refund has been started. It usually reaches your account in 5–7 working days.",
  "I've checked with the driver and will get back to you within the hour.",
];
const closed = ["RESOLVED", "CLOSED"];

/** The selected ticket: its conversation, a reply or internal note, and assign/resolve. */
export function TicketPanel({
  ticket,
  myId,
  actions,
}: {
  ticket: SupportTicket;
  myId: string | null;
  actions: Actions;
}) {
  const thread = useApi<[Message[]]>([
    `/admin/support/tickets/${ticket.id}/messages`,
  ]);
  const [internal, setInternal] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const isClosed = closed.includes(ticket.status);

  const run = async (
    what: string,
    fn: () => Promise<unknown>,
    done: string,
  ) => {
    setBusy(what);
    setError("");
    try {
      await fn();
      actions.refresh();
      actions.notify(done);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const resolve = () =>
    actions.dialog({
      title: `Resolve ${ticket.ticket_number}`,
      body: (
        <p className="muted">
          The note is saved as the resolution and shown in the ticket history.
        </p>
      ),
      fields: [{ name: "note", label: "Resolution note", required: true }],
      submitLabel: "Mark resolved",
      submit: async (form) => {
        const note = String(form.get("note") || "").trim();
        if (note.length < 3) throw new Error("Enter at least 3 characters.");
        await post(`/admin/support/tickets/${ticket.id}/resolve`, { note });
        actions.refresh();
        actions.notify(`${ticket.ticket_number} resolved.`);
      },
    });

  return (
    <section className="dash-card support-panel">
      <div className="support-panel-head">
        <div>
          <h2>
            {ticket.ticket_number} · {ticket.subject}
          </h2>
          <p>
            {label(ticket.category)} · opened {dateTime(ticket.created_at)}
            {ticket.channel === "LIVE_CHAT" ? " · live chat" : ""}
          </p>
          <p>
            From{" "}
            {ticket.requester?.name ||
              ticket.created_by_name ||
              ticket.requester?.phone_masked ||
              "unknown requester"}
            {ticket.requester ? ` (${label(ticket.requester.type)})` : ""}
            {ticket.order_number ? ` · order ${ticket.order_number}` : ""}
            {ticket.assigned_to_name
              ? ` · assigned to ${ticket.assigned_to_name}`
              : ""}
          </p>
        </div>
        <div className="safety-banner-actions">
          <span
            className={
              "order-pill " +
              (isClosed ? "good" : ticket.status === "OPEN" ? "bad" : "wait")
            }
          >
            {label(ticket.status)}
          </span>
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
              Order
            </button>
          )}
          {!isClosed && myId && ticket.assigned_to_user_id !== myId && (
            <button
              type="button"
              className="dash-button"
              disabled={busy !== ""}
              onClick={() =>
                run(
                  "assign",
                  () =>
                    post(`/admin/support/tickets/${ticket.id}/assign`, {
                      assignee_user_id: myId,
                    }),
                  `${ticket.ticket_number} is yours.`,
                )
              }
            >
              Assign to me
            </button>
          )}
          {!isClosed && (
            <>
              <button type="button" className="dash-button" onClick={resolve}>
                Mark resolved
              </button>
            </>
          )}
        </div>
      </div>

      <div className="support-thread" aria-live="polite">
        {!thread.data ? (
          <p className="dash-empty">{thread.error ?? "Loading…"}</p>
        ) : thread.data[0].length === 0 ? (
          <p className="dash-empty">No messages yet.</p>
        ) : (
          thread.data[0].map((m) => {
            const mine = m.sender_type === "AGENT" || m.sender_type === "ADMIN";
            return (
              <div
                key={m.id}
                className={
                  "support-bubble" +
                  (m.is_internal ? " internal" : mine ? " mine" : "")
                }
              >
                <span>
                  {m.is_internal ? "Internal note" : label(m.sender_type)} ·{" "}
                  {dateTime(m.created_at)}
                </span>
                <p>{m.message}</p>
              </div>
            );
          })
        )}
        {isClosed && ticket.resolution_note && (
          <p className="safety-resolution">
            Resolved: {ticket.resolution_note}
          </p>
        )}
      </div>

      {!isClosed && (
        <form
          className="support-composer"
          onSubmit={async (e) => {
            e.preventDefault();
            const message = text.trim();
            if (!message) return;
            const ok = await run(
              "send",
              () =>
                post(`/admin/support/tickets/${ticket.id}/messages`, {
                  message,
                  internal,
                }),
              internal ? "Internal note added." : "Reply sent.",
            );
            if (ok) setText("");
          }}
        >
          <div
            className="dash-segmented"
            role="radiogroup"
            aria-label="Message type"
          >
            <button
              type="button"
              role="radio"
              aria-checked={!internal}
              className={!internal ? "active" : ""}
              onClick={() => setInternal(false)}
            >
              Reply to customer
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={internal}
              className={internal ? "active" : ""}
              onClick={() => setInternal(true)}
            >
              Internal note
            </button>
          </div>
          <textarea
            rows={3}
            maxLength={5000}
            aria-label={internal ? "Internal note" : "Reply"}
            placeholder={
              internal
                ? "Only staff can see this"
                : "Type a reply to the customer…"
            }
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {error && (
            <p className="order-error" role="alert">
              {error}
            </p>
          )}
          <div className="safety-note-actions">
            <button
              type="submit"
              className="button primary"
              disabled={busy !== "" || !text.trim()}
            >
              {busy === "send"
                ? "Sending…"
                : internal
                  ? "Add note"
                  : "Send reply"}
            </button>
            {!internal && (
              <select
                aria-label="Insert canned reply"
                className="support-canned"
                value=""
                onChange={(e) => {
                  if (e.target.value)
                    setText((t) =>
                      t ? `${t}\n${e.target.value}` : e.target.value,
                    );
                }}
              >
                <option value="">Insert canned reply…</option>
                {canned.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
