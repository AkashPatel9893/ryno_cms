"use client";
import { useState } from "react";
import {
  dateTime,
  label,
  post,
  RequestError,
  rupees,
  useApi,
  type Actions,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

type Admin = { user_id: string; phone_masked: string; name?: string | null };
type Refund = {
  id: string;
  refund_reference: string;
  status: string;
  amount: string;
  reason: string;
  order_number: string;
  customer: { name: string | null; phone_masked: string };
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
  { value: "PROCESSING", name: "Processing" },
  { value: "PROCESSED", name: "Refunded" },
  { value: "REJECTED", name: "Rejected" },
  { value: "FAILED", name: "Failed" },
  { value: "NEEDS_ATTENTION", name: "Needs attention" },
];

const tone = (status: string) =>
  status === "PROCESSED"
    ? "good"
    : ["REJECTED", "FAILED", "NEEDS_ATTENTION"].includes(status)
      ? "bad"
      : "live";

const who = (a: Admin | null) => (a ? a.name || a.phone_masked : "—");

function decisionError(error: unknown) {
  if (error instanceof RequestError && /SELF|REQUESTER/.test(error.code))
    return new Error("Someone other than the requester must approve it.");
  return error instanceof Error ? error : new Error("Request failed.");
}

function decide(actions: Actions, r: Refund, approve: boolean) {
  actions.dialog({
    title: `${approve ? "Approve" : "Reject"} ${rupees(r.amount)} refund`,
    body: (
      <p className="muted">
        {r.order_number} · {r.customer.name || r.customer.phone_masked} ·
        requested by {who(r.requested_by)}: “{r.reason}”
      </p>
    ),
    fields: [{ name: "reason", label: "Reason", required: true }],
    submitLabel: approve ? "Approve and refund" : "Reject",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Give a reason (at least 3 characters).");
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

/** Refunds across orders; ones above the requester's limit wait here for someone else to approve. */
export function RefundQueue({ actions }: { actions: Actions }) {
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
  const state = useApi<[RefundPage]>([`/admin/refunds?${params}`]);
  const page = state.data?.[0];
  const total = page
    ? Object.values(page.status_counts).reduce((n, c) => n + c, 0)
    : 0;

  return (
    <DashCard
      title="Refunds"
      sub="Ops agents can refund up to ₹1,000; larger refunds need finance or a super admin. Refunds only run on the mock gateway for now."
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
          placeholder="Search order number or refund reference"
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
                  <th>Order</th>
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
                      <small>
                        {r.customer.name || r.customer.phone_masked}
                      </small>
                    </td>
                    <td className="orders-num">{rupees(r.amount)}</td>
                    <td className="drivers-hint">
                      {r.reason}
                      {r.rejection_reason && (
                        <small>Rejected: {r.rejection_reason}</small>
                      )}
                      {r.failure_reason && <small>{r.failure_reason}</small>}
                    </td>
                    <td className="orders-date">
                      {dateTime(r.requested_at)}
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
