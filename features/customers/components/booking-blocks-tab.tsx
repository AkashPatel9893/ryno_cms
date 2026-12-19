"use client";

import Link from "next/link";
import { useState } from "react";
import { RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  dateTime,
  label,
  number,
  post,
  useApi,
  useWorkspace,
  type Actions,
  type Page,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

export type TriggeringOrder = {
  order_id: string;
  order_number: string;
  cancelled_at: string;
  reason_code: string;
  reason_text: string | null;
  stage_at_cancel: string;
};

export type BookingBlockReviewItem = {
  id: string;
  status: "PENDING_REVIEW" | "RESOLVED";
  outcome: "UNBLOCKED" | "KEPT" | null;
  customer_id: string;
  customer_number: string;
  display_name: string;
  phone_masked: string;
  blocked_at: string;
  booking_blocked: boolean;
  triggering_orders: TriggeringOrder[];
  resolved_at: string | null;
  resolved_by_user_id: string | null;
  resolution_reason: string | null;
  created_at: string;
};

export type BookingBlockState = {
  customer_id: string;
  booking_blocked: boolean;
  booking_blocked_at: string | null;
  booking_block_reason: string | null;
};

type ReviewStatus = "PENDING_REVIEW" | "RESOLVED";

export function unblockBookingDialog(
  actions: Actions,
  customerId: string,
  displayName: string,
) {
  actions.dialog({
    title: `Unblock bookings · ${displayName}`,
    body: (
      <p className="muted">
        Allow <strong>{displayName}</strong> to book again. Their consecutive
        cancellation counter resets to zero and any open booking-block review is
        resolved as Unblocked.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (3–1000 characters)",
        type: "textarea",
        required: true,
        placeholder:
          "Explain why the booking block is being lifted (min 3 characters)…",
      },
    ],
    submitLabel: "Unblock customer",
    submit: async (form) => {
      const reason = String(form.get("reason") ?? "").trim();
      if (reason.length < 3 || reason.length > 1000) {
        throw new Error("Reason must be between 3 and 1000 characters.");
      }
      await post<BookingBlockState>(
        `/admin/customers/${encodeURIComponent(customerId)}/booking-block/unblock`,
        { reason },
      );
      actions.refresh();
      actions.notify(`Unblocked bookings for ${displayName}.`);
    },
  });
}

export function keepBookingBlockDialog(
  actions: Actions,
  customerId: string,
  displayName: string,
) {
  actions.dialog({
    title: `Keep booking block · ${displayName}`,
    body: (
      <p className="muted">
        Keep <strong>{displayName}</strong> blocked from placing new bookings
        and close this review as Kept. Their account status stays active so they
        can still pay existing orders and contact support; you can unblock them
        later if needed.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (3–1000 characters)",
        type: "textarea",
        required: true,
        placeholder:
          "Explain why the booking block is being kept (min 3 characters)…",
      },
    ],
    submitLabel: "Keep block",
    submit: async (form) => {
      const reason = String(form.get("reason") ?? "").trim();
      if (reason.length < 3 || reason.length > 1000) {
        throw new Error("Reason must be between 3 and 1000 characters.");
      }
      await post<BookingBlockState>(
        `/admin/customers/${encodeURIComponent(customerId)}/booking-block/keep`,
        { reason },
      );
      actions.refresh();
      actions.notify(`Kept booking block for ${displayName}.`);
    },
  });
}

export function BookingBlocksTab({
  actions,
  allowed,
  loaded,
}: {
  actions: Actions;
  allowed: boolean;
  loaded: boolean;
}) {
  const { activeMarket } = useWorkspace();
  const tz = activeMarket?.timezone || "Asia/Kolkata";
  const [status, setStatus] = useState<ReviewStatus>("PENDING_REVIEW");
  const [cursorState, setCursorState] = useState<{
    status: ReviewStatus;
    stack: string[];
  }>({ status: "PENDING_REVIEW", stack: [""] });

  const cursors = cursorState.status === status ? cursorState.stack : [""];
  const cursor = cursors.at(-1) || "";

  const params = new URLSearchParams({ status, limit: "25" });
  if (cursor) params.set("cursor", cursor);

  const state = useApi<[Page<BookingBlockReviewItem>]>(
    [`/admin/customers/booking-blocks?${params}`],
    allowed,
  );

  if (!loaded) return <LoadState error={null} retry={actions.refresh} />;
  if (!allowed) {
    return (
      <DashCard
        title="Booking blocks"
        sub="Requires the customers.review permission."
      >
        <p className="dash-empty orders-empty">
          Ask a super admin for <code>customers.review</code> to review and
          resolve customer booking blocks.
        </p>
      </DashCard>
    );
  }

  const page = state.data?.[0] ?? null;

  return (
    <DashCard
      title="Customer booking blocks"
      sub="Customers paused from booking after repeated post-acceptance cancellations (PR #33 §14.2)."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="dash-segmented"
            role="group"
            aria-label="Review status"
          >
            {(
              [
                { value: "PENDING_REVIEW", label: "Pending review" },
                { value: "RESOLVED", label: "Resolved" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={status === opt.value}
                className={status === opt.value ? "active" : ""}
                onClick={() => {
                  setStatus(opt.value);
                  setCursorState({ status: opt.value, stack: [""] });
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="dash-button"
            onClick={actions.refresh}
          >
            <RefreshCw size={13} aria-hidden="true" /> Refresh
          </button>
        </div>
      }
    >
      {!page ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : page.items.length === 0 ? (
        <p className="dash-empty orders-empty">
          {status === "PENDING_REVIEW"
            ? "No customers are currently awaiting booking-block review."
            : "No resolved booking-block reviews yet."}
        </p>
      ) : (
        <>
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Blocked at &amp; state</th>
                  <th>Triggering cancellations</th>
                  <th>Review outcome</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.display_name}</strong>
                      <small>
                        {item.customer_number} · {item.phone_masked}
                      </small>
                    </td>
                    <td className="orders-date">
                      <div>{dateTime(item.blocked_at, tz)}</div>
                      <span
                        className={
                          "order-pill mt-1 inline-flex items-center gap-1 " +
                          (item.booking_blocked ? "bad" : "good")
                        }
                      >
                        {item.booking_blocked ? (
                          <>
                            <ShieldAlert size={11} aria-hidden="true" />{" "}
                            Currently blocked
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={11} aria-hidden="true" />{" "}
                            Unblocked
                          </>
                        )}
                      </span>
                    </td>
                    <td>
                      {item.triggering_orders.length === 0 ? (
                        <span className="muted">—</span>
                      ) : (
                        <ul className="m-0 list-none space-y-1 p-0 text-xs">
                          {item.triggering_orders.map((ord) => (
                            <li
                              key={ord.order_id}
                              className="rounded border border-[var(--line)] bg-[var(--surface-subtle)] px-2 py-1"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Link
                                  href={`/orders?order_id=${encodeURIComponent(ord.order_id)}`}
                                  className="font-mono font-semibold underline decoration-dotted"
                                >
                                  {ord.order_number}
                                </Link>
                                <span className="order-pill wait">
                                  {label(ord.stage_at_cancel)}
                                </span>
                                <span className="text-[var(--muted)]">
                                  {dateTime(ord.cancelled_at, tz)}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-[var(--muted)]">
                                {label(ord.reason_code)}
                                {ord.reason_text ? ` — ${ord.reason_text}` : ""}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>
                      <span
                        className={
                          "order-pill " +
                          (item.outcome === "UNBLOCKED"
                            ? "good"
                            : item.outcome === "KEPT"
                              ? "bad"
                              : "wait")
                        }
                      >
                        {item.outcome ? label(item.outcome) : "Pending review"}
                      </span>
                      {item.resolution_reason && (
                        <small className="mt-1 block whitespace-pre-wrap">
                          {item.resolution_reason}
                        </small>
                      )}
                      {item.resolved_at && (
                        <small className="block text-[var(--muted)]">
                          Resolved {dateTime(item.resolved_at, tz)}
                        </small>
                      )}
                    </td>
                    <td>
                      <div className="drivers-row-actions">
                        {item.booking_blocked && (
                          <button
                            type="button"
                            className="button primary drivers-small"
                            onClick={() =>
                              unblockBookingDialog(
                                actions,
                                item.customer_id,
                                item.display_name,
                              )
                            }
                          >
                            Unblock
                          </button>
                        )}
                        {item.status === "PENDING_REVIEW" &&
                          item.booking_blocked && (
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() =>
                                keepBookingBlockDialog(
                                  actions,
                                  item.customer_id,
                                  item.display_name,
                                )
                              }
                            >
                              Keep block
                            </button>
                          )}
                        {!item.booking_blocked && (
                          <span className="muted text-xs">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="drivers-hint">
            {number(page.total_count)} review
            {page.total_count === 1 ? "" : "s"} in {label(status)}.
          </p>
          <Pager
            count={page.total_count}
            cursor={cursor}
            next={page.next_cursor}
            onNext={(next) =>
              setCursorState({ status, stack: [...cursors, next] })
            }
            onPrevious={() =>
              setCursorState({
                status,
                stack: cursors.length > 1 ? cursors.slice(0, -1) : [""],
              })
            }
          />
        </>
      )}
    </DashCard>
  );
}
