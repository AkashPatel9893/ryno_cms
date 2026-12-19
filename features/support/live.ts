"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useQueryClient, type Query } from "@tanstack/react-query";
import {
  useLiveSocket,
  type LiveFrame,
  type LiveStatus,
} from "@/lib/cms/live-socket";
import type { QueueItem, SupportTicket } from "./components/support-screen";

const INBOX = "/admin/support/inbox";
export const QUEUE_PATH = "/admin/support/chats/queue";
const REFETCH_DEBOUNCE_MS = 1500;

/* ---- small shared state: socket status and tickets with an unread reply ---- */
type LiveState = {
  inbox: LiveStatus;
  queue: LiveStatus;
  replied: ReadonlySet<string>;
};
let state: LiveState = { inbox: "off", queue: "off", replied: new Set() };
const listeners = new Set<() => void>();
function setState(patch: Partial<LiveState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const serverState: LiveState = {
  inbox: "off",
  queue: "off",
  replied: new Set(),
};

/** Socket status and the "new reply" set, for the support screen. */
export function useSupportLiveState(): LiveState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

/** The agent opened the ticket: its reply is no longer new. */
export function markReplySeen(ticketId: string) {
  if (!state.replied.has(ticketId)) return;
  const replied = new Set(state.replied);
  replied.delete(ticketId);
  setState({ replied });
}

const firstPath = (query: Query) => {
  const paths = query.queryKey[1];
  return Array.isArray(paths) && typeof paths[0] === "string" ? paths[0] : "";
};

type InboxPage = [
  {
    items: SupportTicket[];
    status_counts: Record<string, number>;
  } & Record<string, unknown>,
];

/**
 * Keeps the support inbox, the sidebar's ticket count and the live-chat queue current while the CMS is open
 * (API_CONTRACTS §7.3 and §7.4). Rows are replaced in place by ticket id (older versions are ignored), then
 * every inbox view and its counts are re-read from REST after a short pause, which also places new tickets
 * correctly under any filter.
 */
export function useSupportLive(enabled: boolean) {
  const queryClient = useQueryClient();
  const versions = useRef(new Map<string, number>());
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const isInbox = (query: Query) =>
    query.queryKey[0] === "cms" && firstPath(query).startsWith(INBOX);
  const refetchInbox = () => {
    clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(() => {
      void queryClient.invalidateQueries({ predicate: isInbox });
    }, REFETCH_DEBOUNCE_MS);
  };
  useEffect(() => () => clearTimeout(refetchTimer.current), []);

  const onInbox = (frame: LiveFrame) => {
    if (frame.type === "snapshot") return;
    const ticket = frame.ticket as SupportTicket | undefined;
    const version = Number(frame.version ?? 0);
    if (!ticket?.id) return;
    if (version < (versions.current.get(ticket.id) ?? 0)) return;
    versions.current.set(ticket.id, version);

    queryClient.setQueriesData<InboxPage>({ predicate: isInbox }, (data) => {
      const page = data?.[0];
      if (!page?.items?.some((row) => row.id === ticket.id)) return data;
      return [
        {
          ...page,
          items: page.items.map((row) =>
            row.id === ticket.id ? { ...row, ...ticket } : row,
          ),
        },
      ];
    });
    if (frame.type === "ticket_message" || frame.type === "ticket_created") {
      const message = frame.message as { sender_type?: string } | undefined;
      if (frame.type === "ticket_message" || message) {
        void queryClient.invalidateQueries({
          predicate: (q) =>
            firstPath(q) === `/admin/support/tickets/${ticket.id}/messages`,
        });
      }
      if (
        message?.sender_type === "CUSTOMER" ||
        message?.sender_type === "DRIVER"
      )
        setState({ replied: new Set(state.replied).add(ticket.id) });
    }
    refetchInbox();
  };

  const queueKey = ["cms", [QUEUE_PATH]];
  const onQueue = (frame: LiveFrame) => {
    if (frame.type === "snapshot") {
      queryClient.setQueryData(queueKey, [frame.items ?? []]);
      return;
    }
    const id = String(frame.id ?? "");
    queryClient.setQueryData<[QueueItem[]]>(queueKey, (data) => {
      const rows = data?.[0] ?? [];
      if (frame.type === "chat_waiting") {
        const { type: _type, ...item } = frame;
        void _type;
        return [
          [...rows.filter((r) => r.id !== id), item as unknown as QueueItem],
        ];
      }
      if (frame.type === "chat_claimed" || frame.type === "chat_left_queue")
        return [rows.filter((r) => r.id !== id)];
      return data;
    });
  };

  const inbox = useLiveSocket(
    "/ws/admin/support/inbox",
    enabled,
    onInbox,
    refetchInbox,
  );
  const queue = useLiveSocket("/ws/admin/support/queue", enabled, onQueue);
  useEffect(() => setState({ inbox, queue }), [inbox, queue]);
}
