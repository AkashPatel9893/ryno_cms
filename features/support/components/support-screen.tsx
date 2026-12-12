"use client";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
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
import { type ScreenProps } from "@/components/cms/screen-utils";
import { TicketPanel } from "./ticket-panel";
import { QUEUE_PATH, markReplySeen, useSupportLiveState } from "../live";

export type SupportTicket = {
  id: string;
  ticket_number: string;
  category: string;
  priority: string;
  status: string;
  channel?: string;
  subject: string;
  order_id: string | null;
  assigned_to_user_id: string | null;
  assigned_to_name?: string | null;
  created_by_name?: string | null;
  requester?: {
    type: string;
    user_id: string;
    name: string | null;
    phone_masked: string;
    phone_full?: string | null;
  } | null;
  order_number?: string | null;
  resolution_note: string | null;
  created_at: string;
};
type Inbox = {
  items: SupportTicket[];
  next_cursor: string | null;
  total_count: number;
  status_counts: Record<string, number>;
};
export type QueueItem = {
  id: string;
  ticket_number: string;
  order_id: string | null;
  handoff_requested_at: string | null;
  requester_type?: string | null;
  requester_name?: string | null;
  topic?: string | null;
};

const statuses = [
  { value: "", name: "All" },
  { value: "OPEN", name: "Open" },
  { value: "ASSIGNED", name: "Assigned" },
  { value: "IN_PROGRESS", name: "In progress" },
  { value: "WAITING_CUSTOMER", name: "Waiting customer" },
  { value: "WAITING_INTERNAL", name: "Waiting internal" },
  { value: "RESOLVED", name: "Resolved" },
  { value: "CLOSED", name: "Closed" },
];
const channels = [
  { value: "", name: "All channels" },
  { value: "TICKET", name: "Tickets" },
  { value: "LIVE_CHAT", name: "Live chat" },
];
const categories = [
  "ORDER",
  "PAYMENT",
  "REFUND",
  "DRIVER_BEHAVIOUR",
  "DAMAGE",
  "ACCOUNT",
  "KYC",
  "EARNINGS",
  "OTHER",
];
const priorityTone: Record<string, string> = {
  URGENT: "bad",
  HIGH: "bad",
  NORMAL: "wait",
  LOW: "",
};
const tabs = ["Ticket inbox", "Live chat queue"] as const;
type Tab = (typeof tabs)[number];

export function SupportScreen({ actions }: ScreenProps) {
  const { user } = useWorkspace();
  const [tab, setTab] = useState<Tab>("Ticket inbox");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const live = useSupportLiveState();
  // The queue socket keeps this current; poll only while it is down.
  const queue = useApi<[QueueItem[]]>(
    [QUEUE_PATH],
    true,
    live.queue === "live" ? undefined : 15_000,
  );
  const waiting = queue.data?.[0].length ?? 0;

  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Support views">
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
              {t === "Live chat queue" && waiting ? ` (${waiting})` : ""}
            </button>
          ))}
        </div>
        <span className="support-live">
          {waiting > 0 && (
            <span className="order-pill wait safety-counts">
              {waiting} waiting in chat
            </span>
          )}
          <LivePill status={live.inbox} />
        </span>
      </div>

      {tab === "Ticket inbox" ? (
        <TicketInbox
          actions={actions}
          myId={user?.id ?? null}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      ) : (
        <ChatQueue
          rows={queue.data?.[0]}
          error={queue.error}
          live={live.queue === "live"}
          actions={actions}
          onClaimed={(id) => {
            setSelectedId(id);
            setTab("Ticket inbox");
          }}
        />
      )}
    </div>
  );
}

function TicketInbox({
  actions,
  myId,
  selectedId,
  onSelect,
}: {
  actions: Actions;
  myId: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  // Ask the server only once typing pauses.
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const cursor = cursors.at(-1) || "";
  const params = new URLSearchParams({ limit: "20" });
  for (const [k, v] of Object.entries({
    status,
    channel,
    category,
    priority,
    q,
    cursor,
  }))
    if (v) params.set(k, v);
  const inbox = useApi<[Inbox]>([`/admin/support/inbox?${params}`]);
  const data = inbox.data?.[0];
  const { replied } = useSupportLiveState();
  const current =
    data?.items.find((t) => t.id === selectedId) ?? data?.items[0] ?? null;
  // Opening a ticket clears its "new reply" mark, also when a reply arrives while it is open.
  const currentId = current?.id;
  useEffect(() => {
    if (currentId) markReplySeen(currentId);
  }, [currentId, replied]);
  const reset = () => setCursors([""]);

  return (
    <div className="safety-body support-body">
      <div className="safety-list">
        <input
          className="support-search"
          aria-label="Search tickets"
          placeholder="Search ticket number or subject"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            reset();
          }}
        />
        <div
          className="dash-segmented support-chips"
          role="group"
          aria-label="Channel"
        >
          {channels.map((c) => (
            <button
              key={c.value || "all"}
              type="button"
              aria-pressed={channel === c.value}
              className={channel === c.value ? "active" : ""}
              onClick={() => {
                setChannel(c.value);
                reset();
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
        <div
          className="dash-segmented support-chips"
          role="group"
          aria-label="Status"
        >
          {statuses.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={status === s.value}
              className={status === s.value ? "active" : ""}
              onClick={() => {
                setStatus(s.value);
                reset();
              }}
            >
              {s.name}
              {data && s.value && data.status_counts[s.value]
                ? ` ${data.status_counts[s.value]}`
                : ""}
            </button>
          ))}
        </div>
        <div className="support-filters">
          <select
            aria-label="Category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              reset();
            }}
          >
            <option value="">All topics</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </select>
          <select
            aria-label="Priority"
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              reset();
            }}
          >
            <option value="">Any priority</option>
            {["URGENT", "HIGH", "NORMAL", "LOW"].map((p) => (
              <option key={p} value={p}>
                {label(p)}
              </option>
            ))}
          </select>
        </div>

        {!data ? (
          <LoadState error={inbox.error} retry={actions.refresh} />
        ) : data.items.length === 0 ? (
          <p className="dash-empty orders-empty">No tickets match.</p>
        ) : (
          <>
            <ul className="safety-items">
              {data.items.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={current?.id === t.id}
                    className={
                      "safety-item" + (current?.id === t.id ? " active" : "")
                    }
                    onClick={() => onSelect(t.id)}
                  >
                    <span className="safety-item-top">
                      <strong>
                        {t.ticket_number} · {t.subject}
                      </strong>
                      <span className="support-row-pills">
                        {replied.has(t.id) && (
                          <span className="order-pill good">New reply</span>
                        )}
                        <span
                          className={
                            "order-pill " + (priorityTone[t.priority] ?? "")
                          }
                        >
                          {label(t.priority)}
                        </span>
                      </span>
                    </span>
                    <small>
                      {t.requester?.name ||
                        t.created_by_name ||
                        t.requester?.phone_masked ||
                        "Unknown requester"}
                      {t.requester ? ` (${label(t.requester.type)})` : ""}
                      {t.order_number ? ` · ${t.order_number}` : ""}
                    </small>
                    <small>
                      {label(t.category)} · {label(t.status)} ·{" "}
                      {!t.assigned_to_user_id
                        ? "Unassigned"
                        : t.assigned_to_user_id === myId
                          ? "You"
                          : (t.assigned_to_name ??
                            `Staff ${t.assigned_to_user_id.slice(0, 8)}`)}
                      {t.channel === "LIVE_CHAT" ? " · Live chat" : ""}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            <Pager
              count={data.total_count}
              cursor={cursor}
              next={data.next_cursor}
              onNext={(next) => setCursors([...cursors, next])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </div>

      {current ? (
        <TicketPanel
          key={current.id}
          ticket={current}
          myId={myId}
          actions={actions}
        />
      ) : (
        <div />
      )}
    </div>
  );
}

function LivePill({ status }: { status: string }) {
  if (status === "off") return null;
  return (
    <span
      className={"order-pill " + (status === "live" ? "good" : "wait")}
      title={
        status === "live"
          ? "New tickets and replies appear without refreshing."
          : "Reconnecting to live updates…"
      }
    >
      {status === "live" ? "Live" : "Reconnecting…"}
    </span>
  );
}

function ChatQueue({
  rows,
  error,
  live,
  actions,
  onClaimed,
}: {
  rows: QueueItem[] | undefined;
  error: string | null;
  live: boolean;
  actions: Actions;
  onClaimed: (id: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState("");
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const waited = (since: string | null) => {
    if (!since) return "—";
    const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
    return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  };

  return (
    <DashCard
      title="Waiting for an agent"
      sub={
        live
          ? "Customers and drivers who asked for a person in live chat. Updates live."
          : "Customers and drivers who asked for a person in live chat. Refreshes every 15 seconds."
      }
      action={
        <button
          type="button"
          className="dash-button live-refresh"
          onClick={actions.refresh}
        >
          <RefreshCw size={13} aria-hidden="true" /> Refresh
        </button>
      }
    >
      {!rows ? (
        <LoadState error={error} retry={actions.refresh} />
      ) : rows.length === 0 ? (
        <p className="dash-empty orders-empty">Nobody is waiting.</p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Chat</th>
                <th>Requester</th>
                <th>Asked for a person</th>
                <th>Waiting</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="orders-number">{c.ticket_number}</td>
                  <td>
                    {c.requester_name || "Unknown"}
                    <small>
                      {[
                        c.requester_type ? label(c.requester_type) : null,
                        c.topic ? label(c.topic) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </td>
                  <td className="orders-date">
                    {c.handoff_requested_at
                      ? dateTime(c.handoff_requested_at)
                      : "—"}
                  </td>
                  <td className="orders-num">
                    {waited(c.handoff_requested_at)}
                  </td>
                  <td>
                    <div className="drivers-row-actions">
                      {c.order_id && (
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() =>
                            actions.inspect(
                              `Order for ${c.ticket_number}`,
                              `/admin/orders/${c.order_id}`,
                            )
                          }
                        >
                          Order
                        </button>
                      )}
                      <button
                        type="button"
                        className="button primary drivers-small"
                        disabled={busy !== ""}
                        onClick={async () => {
                          setBusy(c.id);
                          try {
                            await post(`/admin/support/chats/${c.id}/claim`);
                            actions.refresh();
                            actions.notify(`You joined ${c.ticket_number}.`);
                            onClaimed(c.id);
                          } catch (e) {
                            actions.notify(
                              e instanceof Error ? e.message : "Claim failed.",
                            );
                          } finally {
                            setBusy("");
                          }
                        }}
                      >
                        {busy === c.id ? "Claiming…" : "Claim chat"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashCard>
  );
}
