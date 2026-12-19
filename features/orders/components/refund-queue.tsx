"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  dateTime,
  label,
  post,
  RequestError,
  rupees,
  useApi,
  useWorkspace,
  type Actions,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

type Admin = { user_id: string; phone_masked: string; name?: string | null };
type Refund = {
  id: string;
  refund_reference: string;
  status: string;
  kind?: string;
  destination?: string;
  amount: string;
  currency?: string;
  reason: string;
  order_number: string;
  customer: {
    name: string | null;
    phone_masked: string;
    phone_full?: string | null;
  };
  requested_by: Admin | null;
  approved_by: Admin | null;
  rejected_by: Admin | null;
  rejection_reason: string | null;
  failure_reason: string | null;
  requested_at: string;
};
type RefundPage = {
  items: Refund[];
  next_cursor: string | null;
  total_count: number;
  status_counts: Record<string, number>;
};

const statuses = [
  { value: "PENDING_APPROVAL", name: "Waiting for approval" },
  { value: "", name: "All refunds" },
  { value: "REQUESTED", name: "Requested" },
  { value: "PROCESSING", name: "Processing" },
  { value: "PROCESSED", name: "Refunded" },
  { value: "FAILED", name: "Failed" },
  { value: "NEEDS_ATTENTION", name: "Needs attention" },
  { value: "REJECTED", name: "Rejected" },
  { value: "CLOSED", name: "Closed" },
];

const RETRYABLE_STATUSES = new Set(["FAILED", "NEEDS_ATTENTION", "PROCESSING"]);
const CLOSABLE_STATUSES = new Set(["FAILED", "NEEDS_ATTENTION"]);
const IN_FLIGHT_REFUND_STATUSES = new Set(["REQUESTED", "PROCESSING"]);
const IN_FLIGHT_REFUND_POLL_MS = 15_000;
const QUEUE_REFUND_POLL_MS = 30_000;

const tone = (status: string) =>
  status === "PROCESSED"
    ? "good"
    : ["REJECTED", "FAILED", "NEEDS_ATTENTION"].includes(status)
      ? "bad"
      : status === "CLOSED"
        ? "wait"
        : "live";

const who = (a: Admin | null) => (a ? a.name || a.phone_masked : "—");

function decisionError(error: unknown) {
  if (error instanceof RequestError && /SELF|REQUESTER/.test(error.code))
    return new Error("Someone other than the requester must approve it.");
  return error instanceof Error ? error : new Error("Request failed.");
}

function validateReason(raw: FormDataEntryValue | null) {
  const reason = String(raw || "").trim();
  if (reason.length < 3)
    throw new Error("Give a reason (at least 3 characters).");
  if (reason.length > 500)
    throw new Error("Reason must be 500 characters or fewer.");
  return reason;
}

function decide(actions: Actions, r: Refund, approve: boolean) {
  actions.dialog({
    title: `${approve ? "Approve" : "Reject"} ${rupees(r.amount, r.currency)} refund`,
    body: (
      <p className="muted">
        {r.order_number} · {r.refund_reference} ·{" "}
        {r.customer.name || r.customer.phone_full || r.customer.phone_masked} ·
        requested by {who(r.requested_by)}: “{r.reason}”
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (3–500 characters)",
        required: true,
        placeholder: "Max 500 characters",
      },
    ],
    submitLabel: approve ? "Approve and refund" : "Reject",
    submit: async (form) => {
      const reason = validateReason(form.get("reason"));
      try {
        await post(`/admin/refunds/${r.id}/${approve ? "approve" : "reject"}`, {
          reason,
        });
      } catch (error) {
        throw decisionError(error);
      }
      actions.refresh();
      actions.notify(
        approve ? "Refund approved and sent." : "Refund rejected.",
      );
    },
  });
}

function retryRefundDialog(actions: Actions, r: Refund) {
  actions.dialog({
    title: `Retry ${rupees(r.amount, r.currency)} refund`,
    body: (
      <p className="muted">
        Start a fresh retry cycle for {r.refund_reference} ({r.order_number})
        using the same provider reference so the gateway de-duplicates it.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Retry reason (3–500 characters)",
        required: true,
        value: "Ops retry after verifying provider status",
        placeholder: "Max 500 characters",
      },
    ],
    submitLabel: "Retry refund",
    submit: async (form) => {
      const reason = validateReason(form.get("reason"));
      await post(`/payments/refunds/${r.id}/retry`, { reason });
      actions.refresh();
      actions.notify(`Refund ${r.refund_reference} queued for retry.`);
    },
  });
}

function closeRefundDialog(actions: Actions, r: Refund) {
  actions.dialog({
    title: `Close ${rupees(r.amount, r.currency)} refund`,
    body: (
      <p className="muted">
        Confirm with the payment provider that no money moved for{" "}
        <strong>{r.refund_reference}</strong> ({r.order_number}). Closing stops
        retries and frees {rupees(r.amount, r.currency)} back to the payment’s
        refundable balance.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Closure reason (3–500 characters)",
        required: true,
        placeholder: "Provider ticket / confirmation note (max 500 chars)",
      },
    ],
    submitLabel: "Close refund",
    submit: async (form) => {
      const reason = validateReason(form.get("reason"));
      await post(`/payments/refunds/${r.id}/close`, { reason });
      actions.refresh();
      actions.notify(
        `Refund ${r.refund_reference} closed and refundable balance freed.`,
      );
    },
  });
}

/** Refunds across orders; ones above the requester's limit wait here for someone else to approve. */
export function RefundQueue({ actions }: { actions: Actions }) {
  const { activeMarket } = useWorkspace();
  const tz = activeMarket?.timezone || "Asia/Kolkata";
  const [status, setStatus] = useState("PENDING_APPROVAL");
  const [q, setQ] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const params = new URLSearchParams(
    Object.entries({
      status,
      q,
      cursor: cursors.at(-1) || "",
      limit: "20",
    }).filter(([, v]) => v),
  );
  const isFirstPage = cursors.length === 1 && !q;
  const pollMsForPage = (pageData?: RefundPage): number | undefined => {
    if (!isFirstPage) return undefined;
    const items = pageData?.items ?? [];
    if (items.some((r) => IN_FLIGHT_REFUND_STATUSES.has(r.status))) {
      return IN_FLIGHT_REFUND_POLL_MS;
    }
    if (
      status === "PENDING_APPROVAL" ||
      IN_FLIGHT_REFUND_STATUSES.has(status)
    ) {
      return QUEUE_REFUND_POLL_MS;
    }
    return undefined;
  };
  const state = useApi<[RefundPage]>(
    [`/admin/refunds?${params}`],
    true,
    (data) => pollMsForPage(data?.[0]),
  );
  const page = state.data?.[0];
  const pollMs = pollMsForPage(page);
  const total = page
    ? Object.values(page.status_counts).reduce((n, c) => n + c, 0)
    : 0;

  return (
    <DashCard
      title="Refunds"
      sub="Ops agents can refund up to ₹1,000; larger refunds need finance or a super admin."
      action={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {pollMs != null && (
            <span
              className="order-pill good"
              title={`Auto-refreshing every ${pollMs / 1000}s`}
            >
              <span
                className="live-dot motion-safe:animate-pulse"
                style={{ width: 6, height: 6, background: "currentColor" }}
                aria-hidden="true"
              />
              Live · updating
            </span>
          )}
          <button
            type="button"
            className="dash-button inline-flex items-center gap-1.5"
            onClick={actions.refresh}
            disabled={state.fetching}
            aria-busy={state.fetching}
          >
            <RefreshCw
              size={13}
              aria-hidden="true"
              className={
                state.fetching ? "motion-safe:animate-spin" : undefined
              }
            />
            {state.fetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      }
    >
      <div
        className="dash-segmented refund-statuses"
        role="group"
        aria-label="Refund status"
      >
        {statuses.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={status === s.value}
            className={status === s.value ? "active" : ""}
            onClick={() => {
              setStatus(s.value);
              setCursors([""]);
            }}
          >
            {s.name}
            {page && (
              <span className="refund-count">
                {s.value ? (page.status_counts[s.value] ?? 0) : total}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="orders-filters">
        <input
          aria-label="Search refunds"
          placeholder="Search order number, refund reference or phone"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setCursors([""]);
          }}
        />
      </div>
      {!page ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : page.items.length === 0 ? (
        <p className="dash-empty orders-empty">No refunds here.</p>
      ) : (
        <>
          <div className="orders-table-wrap">
            <table className="dash-table orders-table">
              <thead>
                <tr>
                  <th>Order & ref</th>
                  <th>Amount</th>
                  <th>Reason</th>
                  <th>Requested</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {page.items.map((r) => (
                  <tr key={r.id}>
                    <td className="orders-number">
                      {r.order_number}
                      {r.kind === "DUPLICATE_CAPTURE" && (
                        <span className="order-pill wait orders-flag">
                          Duplicate capture
                        </span>
                      )}
                      <small className="font-mono text-[10px]">
                        {r.refund_reference}
                      </small>
                      <small>
                        {r.customer.name || "Customer"} ·{" "}
                        {r.customer.phone_full ? (
                          <a
                            href={`tel:${r.customer.phone_full}`}
                            className="underline decoration-dotted"
                          >
                            {r.customer.phone_full}
                          </a>
                        ) : (
                          r.customer.phone_masked
                        )}
                      </small>
                    </td>
                    <td className="orders-num">
                      {rupees(r.amount, r.currency || activeMarket?.currency)}
                      {r.destination && (
                        <small>
                          {r.destination === "WALLET"
                            ? "To wallet"
                            : "To source"}
                        </small>
                      )}
                    </td>
                    <td className="drivers-hint">
                      {r.reason}
                      {r.rejection_reason && (
                        <small>Rejected: {r.rejection_reason}</small>
                      )}
                      {r.failure_reason && <small>{r.failure_reason}</small>}
                    </td>
                    <td className="orders-date">
                      {dateTime(r.requested_at, tz)}
                      <small>by {who(r.requested_by)}</small>
                    </td>
                    <td>
                      <span className={"order-pill " + tone(r.status)}>
                        {label(r.status)}
                      </span>
                      {r.approved_by && (
                        <small>approved by {who(r.approved_by)}</small>
                      )}
                      {r.rejected_by && (
                        <small>rejected by {who(r.rejected_by)}</small>
                      )}
                    </td>
                    <td className="staff-row-actions">
                      {r.status === "PENDING_APPROVAL" && (
                        <>
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => decide(actions, r, true)}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="dash-button drivers-danger"
                            onClick={() => decide(actions, r, false)}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {RETRYABLE_STATUSES.has(r.status) && (
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() => retryRefundDialog(actions, r)}
                        >
                          Retry
                        </button>
                      )}
                      {CLOSABLE_STATUSES.has(r.status) && (
                        <button
                          type="button"
                          className="dash-button drivers-danger"
                          onClick={() => closeRefundDialog(actions, r)}
                        >
                          Close
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager
            count={page.total_count}
            cursor={cursors.at(-1) || ""}
            next={page.next_cursor}
            onPrevious={() => setCursors((c) => c.slice(0, -1))}
            onNext={(next) => setCursors((c) => [...c, next])}
          />
        </>
      )}
    </DashCard>
  );
}
