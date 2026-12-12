"use client";
import { useState } from "react";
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
import { JsonDiffView } from "@/components/cms/json-diff";
import type { SupportTicket } from "./support-screen";

type BotAction = {
  type?: string;
  code?: string;
  label?: string;
};

type Message = {
  id: string;
  sender_type: string;
  message: string;
  is_internal: boolean;
  created_at: string;
  actions?: BotAction[] | null;
};

type TicketAction = {
  action_type: string;
  admin_user_id: string;
  admin_name?: string | null;
  reason: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

type TicketDetail = SupportTicket & {
  description: string;
  trip_id: string | null;
  payment_id: string | null;
  resolved_at: string | null;
  handoff_requested_at: string | null;
  version: number;
  history: TicketAction[];
};

type StaffMember = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string;
  role_code: string | null;
  role_codes?: string[];
  status: string;
};

/** Starting points an agent edits before sending; nothing is sent without review. */
const canned = [
  "Sorry about this. I'm looking into it now and will update you shortly.",
  "Thanks for your patience. Could you share a photo so we can check?",
  "Your refund has been started. It usually reaches your account in 5–7 working days.",
  "I've checked with the driver and will get back to you within the hour.",
];
const closed = ["RESOLVED", "CLOSED"];

/** The selected ticket: description, metadata, conversation (with bot pills), audit history, and assign/resolve. */
export function TicketPanel({
  ticket,
  myId,
  actions,
}: {
  ticket: SupportTicket;
  myId: string | null;
  actions: Actions;
}) {
  const { can, loaded } = useWorkspace();
  const canStaff = loaded && can("staff.manage");

  const detailQuery = useApi<[TicketDetail]>([
    `/admin/support/tickets/${ticket.id}`,
  ]);
  const thread = useApi<[Message[]]>([
    `/admin/support/tickets/${ticket.id}/messages`,
  ]);
  const staffQuery = useApi<[Page<StaffMember>]>(
    ["/admin/staff?status=ACTIVE&limit=100"],
    canStaff,
  );

  const [internal, setInternal] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const detail = detailQuery.data?.[0] ?? null;
  const active = detail ?? ticket;
  const isClosed = closed.includes(active.status);
  const requester = active.requester;
  const staffMembers = (staffQuery.data?.[0].items ?? []).filter(
    (s) => s.status === "ACTIVE" || s.id === active.assigned_to_user_id,
  );

  const staffLabel = (s: StaffMember) =>
    `${s.name || s.email || s.phone}${s.id === myId ? " (you)" : ""}${s.role_code ? ` · ${label(s.role_code)}` : ""}`;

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
      title: `Resolve ${active.ticket_number}`,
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
        await post(`/admin/support/tickets/${active.id}/resolve`, { note });
        actions.refresh();
        actions.notify(`${active.ticket_number} resolved.`);
      },
    });

  return (
    <section className="dash-card support-panel">
      <div className="support-panel-head">
        <div>
          <h2>
            {active.ticket_number} · {active.subject}
          </h2>
          <p>
            {label(active.category)} · opened {dateTime(active.created_at)}
            {active.channel === "LIVE_CHAT" ? " · live chat" : ""}
            {detail?.handoff_requested_at
              ? ` · handoff ${dateTime(detail.handoff_requested_at)}`
              : ""}
            {detail?.resolved_at
              ? ` · resolved ${dateTime(detail.resolved_at)}`
              : ""}
          </p>
          <p>
            From{" "}
            {requester?.name ||
              active.created_by_name ||
              requester?.phone_masked ||
              "unknown requester"}
            {requester ? ` (${label(requester.type)})` : ""}
            {requester?.phone_full ? (
              <>
                {" · "}
                <a
                  href={`tel:${requester.phone_full}`}
                  className="inline-flex items-center gap-1 font-medium underline"
                >
                  <Phone size={11} aria-hidden="true" />
                  {requester.phone_full}
                </a>
              </>
            ) : requester?.phone_masked ? (
              ` · ${requester.phone_masked}`
            ) : null}
            {active.order_number ? ` · order ${active.order_number}` : ""}
            {active.assigned_to_name
              ? ` · assigned to ${active.assigned_to_name}`
              : ""}
          </p>
          {(detail?.trip_id || detail?.payment_id) && (
            <p className="mt-1 flex flex-wrap gap-2 text-xs">
              {detail.trip_id && (
                <span className="rounded border border-[var(--line)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px]">
                  Trip: {detail.trip_id}
                </span>
              )}
              {detail.payment_id && (
                <span className="rounded border border-[var(--line)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px]">
                  Payment: {detail.payment_id}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="safety-banner-actions">
          <span
            className={
              "order-pill " +
              (isClosed ? "good" : active.status === "OPEN" ? "bad" : "wait")
            }
          >
            {label(active.status)}
          </span>
          {active.order_id && (
            <button
              type="button"
              className="dash-button"
              onClick={() =>
                actions.inspect(
                  `Order for ${active.ticket_number}`,
                  `/admin/orders/${active.order_id}`,
                )
              }
            >
              Order
            </button>
          )}
          {!isClosed && canStaff && (
            <label className="safety-owner">
              <span>Assignee</span>
              <select
                aria-label="Assign ticket to agent"
                value={active.assigned_to_user_id ?? ""}
                disabled={busy !== "" || !staffQuery.data}
                onChange={(e) => {
                  const targetId = e.target.value;
                  if (!targetId) return;
                  const target = staffMembers.find((s) => s.id === targetId);
                  void run(
                    "assign",
                    () =>
                      post(`/admin/support/tickets/${active.id}/assign`, {
                        assignee_user_id: targetId,
                      }),
                    `${active.ticket_number} assigned to ${target?.name || target?.email || "agent"}.`,
                  );
                }}
              >
                {!active.assigned_to_user_id && (
                  <option value="">Unassigned</option>
                )}
                {active.assigned_to_user_id &&
                  !staffMembers.some(
                    (s) => s.id === active.assigned_to_user_id,
                  ) && (
                    <option value={active.assigned_to_user_id}>
                      {active.assigned_to_name || "Current assignee"}
                    </option>
                  )}
                {staffMembers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {staffLabel(s)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!isClosed && myId && active.assigned_to_user_id !== myId && (
            <button
              type="button"
              className="dash-button"
              disabled={busy !== ""}
              onClick={() =>
                run(
                  "assign",
                  () =>
                    post(`/admin/support/tickets/${active.id}/assign`, {
                      assignee_user_id: myId,
                    }),
                  `${active.ticket_number} is yours.`,
                )
              }
            >
              Assign to me
            </button>
          )}
          {!isClosed && (
            <button type="button" className="dash-button" onClick={resolve}>
              Mark resolved
            </button>
          )}
        </div>
      </div>

      {/* Requester's initial ticket description (from GET /admin/support/tickets/{id}). */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
          Initial description
        </div>
        {!detail ? (
          <p className="muted text-xs">
            {detailQuery.error ?? "Loading ticket details…"}
          </p>
        ) : detail.description ? (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink)]">
            {detail.description}
          </p>
        ) : (
          <p className="muted text-xs">No description recorded.</p>
        )}
      </div>

      <div className="support-thread" aria-live="polite">
        {!thread.data ? (
          <p className="dash-empty">{thread.error ?? "Loading…"}</p>
        ) : thread.data[0].length === 0 ? (
          <p className="dash-empty">No follow-up messages yet.</p>
        ) : (
          thread.data[0].map((m) => {
            const mine = m.sender_type === "AGENT" || m.sender_type === "ADMIN";
            const botActions = Array.isArray(m.actions) ? m.actions : [];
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
                {botActions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {botActions.map((act, idx) => (
                      <span
                        key={`${act.type ?? "action"}-${act.code ?? idx}-${idx}`}
                        className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink)]"
                      >
                        {act.label ||
                          (act.code ? label(act.code) : label(act.type))}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        {isClosed && active.resolution_note && (
          <p className="safety-resolution">
            Resolved
            {detail?.resolved_at
              ? ` (${dateTime(detail.resolved_at)})`
              : ""}: {active.resolution_note}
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
                post(`/admin/support/tickets/${active.id}/messages`, {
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

      {detail && detail.history.length > 0 && (
        <div className="border-t border-[var(--line)] pt-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Ticket history ({detail.history.length})
          </h3>
          <ol className="safety-log">
            {detail.history.map((h, i) => (
              <li key={`${h.created_at}-${i}`}>
                <time>{dateTime(h.created_at)}</time>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <span className="internal">
                    {label(h.action_type)} ·{" "}
                    {h.admin_name || `Admin ${h.admin_user_id.slice(0, 8)}`}
                  </span>
                  {h.reason && <p>{h.reason}</p>}
                  {(h.before || h.after) && (
                    <JsonDiffView before={h.before} after={h.after} />
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
