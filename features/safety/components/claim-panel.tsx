"use client";
import { useState } from "react";
import {
  dateTime,
  label,
  post,
  rupees,
  useApi,
  type Actions,
} from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";
import { JsonDiffView } from "@/components/cms/json-diff";

/** One row of `GET /admin/claims`. */
export type ClaimItem = {
  id: string;
  claim_number: string;
  claim_type: string;
  status: string;
  order_id: string;
  order_number: string;
  customer_phone_masked: string;
  customer_phone_full?: string | null;
  claimed_amount: string | null;
  decided_amount: string | null;
  created_at: string;
  decided_at: string | null;
};

type ClaimHistoryEntry = {
  action_type: string;
  admin_user_id?: string;
  reason: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  created_at: string;
};

type Detail = ClaimItem & {
  description: string;
  decision_reason: string | null;
  customer: { name: string; phone_masked: string; phone_full?: string | null };
  order: { order_number: string; status: string; completed_at: string | null };
  photos: { upload_id: string; url: string }[];
  version: number;
  history: ClaimHistoryEntry[];
};

const MAX_CLAIM_AMOUNT = 10_000_000;

/** Validates external media URLs to allow only http(s) links and block `javascript:` XSS. */
export function safeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

/** The selected goods claim: what the customer says, photos, and the decision. */
export function ClaimPanel({
  item,
  actions,
}: {
  item: ClaimItem;
  actions: Actions;
}) {
  const state = useApi<[Detail]>([`/admin/claims/${item.id}`]);
  const [decision, setDecision] = useState("APPROVED");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const detail = state.data?.[0];
  const toReview = (detail?.status ?? item.status) === "SUBMITTED";
  const phone = detail?.customer.phone_full || detail?.customer.phone_masked;

  const claimedStr = detail?.claimed_amount ?? item.claimed_amount;
  const claimedNum =
    claimedStr != null && claimedStr !== "" ? Number(claimedStr) : null;
  const trimmedAmount = amount.trim();
  const parsedAmount = trimmedAmount ? Number(trimmedAmount) : null;

  const validationError = (() => {
    if (reason.trim().length < 3) {
      return "Enter a reason of at least 3 characters.";
    }
    if (decision === "REJECTED") {
      return "";
    }
    if (decision === "APPROVED") {
      if (claimedNum == null && !trimmedAmount) {
        return "Enter an approved amount (the customer did not specify a claimed amount).";
      }
      if (trimmedAmount) {
        if (
          parsedAmount == null ||
          !Number.isFinite(parsedAmount) ||
          parsedAmount <= 0
        ) {
          return "Approved amount must be greater than ₹0.";
        }
        if (parsedAmount > MAX_CLAIM_AMOUNT) {
          return `Amount cannot exceed ${rupees(MAX_CLAIM_AMOUNT)}.`;
        }
      }
      return "";
    }
    // PARTIAL
    if (
      parsedAmount == null ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    ) {
      return "Enter a partial approved amount above ₹0.";
    }
    if (parsedAmount > MAX_CLAIM_AMOUNT) {
      return `Amount cannot exceed ${rupees(MAX_CLAIM_AMOUNT)}.`;
    }
    if (claimedNum != null && parsedAmount >= claimedNum) {
      return `Partial amount must be less than the claimed amount (${rupees(claimedNum)}).`;
    }
    return "";
  })();

  const decide = async () => {
    if (validationError) {
      setError(validationError);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const normalizedAmount =
        decision === "REJECTED" || parsedAmount == null
          ? null
          : parsedAmount.toFixed(2);
      await post(`/admin/claims/${item.id}/decision`, {
        decision,
        reason: reason.trim(),
        amount: normalizedAmount,
        expected_version: detail?.version,
      });
      actions.refresh();
      actions.notify(`${item.claim_number}: ${label(decision)}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="safety-detail">
      <section className="safety-banner">
        <div>
          <strong>
            {label(item.claim_type)} goods · claimed{" "}
            {claimedStr ? rupees(claimedStr) : "no amount"}
          </strong>
          <small>
            {item.claim_number} · filed {dateTime(item.created_at)}
            {item.decided_at &&
              ` · ${label(item.status)} ${dateTime(item.decided_at)}`}
            {item.decided_amount && ` for ${rupees(item.decided_amount)}`}
          </small>
        </div>
        <div className="safety-banner-actions">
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
        </div>
      </section>

      {!detail ? (
        <DashCard title="Details">
          <p className="dash-empty">{state.error ?? "Loading…"}</p>
        </DashCard>
      ) : (
        <>
          <DashCard title="What the customer says">
            <p className="safety-description">{detail.description}</p>
            <p className="safety-description">
              <strong>Customer:</strong> {detail.customer.name} ·{" "}
              {detail.customer.phone_full ? (
                <a href={`tel:${phone}`}>{phone}</a>
              ) : (
                phone
              )}
            </p>
            <p className="safety-description">
              <strong>Order:</strong> {detail.order.order_number} ·{" "}
              {label(detail.order.status)}
              {detail.order.completed_at &&
                ` · ${dateTime(detail.order.completed_at)}`}
            </p>
          </DashCard>

          <DashCard
            title="Photos"
            sub="Links expire after a short time; reopen the claim to refresh."
          >
            {(() => {
              const validPhotos = detail.photos
                .map((p) => ({ ...p, safeUrl: safeHttpUrl(p.url) }))
                .filter(
                  (p): p is typeof p & { safeUrl: string } =>
                    p.safeUrl !== null,
                );
              return validPhotos.length === 0 ? (
                <p className="dash-empty">No photos.</p>
              ) : (
                <div className="claim-photos">
                  {validPhotos.map((p) => (
                    <a
                      key={p.upload_id}
                      href={p.safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URLs */}
                      <img src={p.safeUrl} alt="Claim photo" />
                    </a>
                  ))}
                </div>
              );
            })()}
          </DashCard>

          <DashCard title="Decision">
            {detail.history.length > 0 && (
              <ol className="safety-log">
                {detail.history.map((h, i) => (
                  <li key={h.created_at + i}>
                    <time>{dateTime(h.created_at)}</time>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <span className="internal">
                        {label(h.action_type)}
                        {h.admin_user_id
                          ? ` · admin ${h.admin_user_id.slice(0, 8)}`
                          : ""}
                      </span>
                      <p>{h.reason}</p>
                      {(h.before || h.after) && (
                        <JsonDiffView before={h.before} after={h.after} />
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {toReview ? (
              <div className="safety-note">
                <p className="safety-resolution">
                  This only records the decision. No money is paid: refund the
                  customer from the order if needed.
                </p>
                <div className="safety-note-actions">
                  <select
                    aria-label="Decision"
                    value={decision}
                    onChange={(e) => {
                      setDecision(e.target.value);
                      setError("");
                    }}
                  >
                    <option value="APPROVED">Approve</option>
                    <option value="PARTIAL">Approve part</option>
                    <option value="REJECTED">Reject</option>
                  </select>
                  {decision !== "REJECTED" && (
                    <input
                      aria-label="Amount in rupees"
                      inputMode="decimal"
                      placeholder={
                        decision === "APPROVED" && claimedStr
                          ? `₹${claimedStr} (defaults to claimed)`
                          : decision === "PARTIAL" && claimedStr
                            ? `< ₹${claimedStr} (required)`
                            : "Approved amount in ₹ (required)"
                      }
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value.replace(/[^0-9.]/g, ""));
                        setError("");
                      }}
                    />
                  )}
                </div>
                <label>
                  <span>Reason</span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    placeholder="Why, in a sentence the customer could read"
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setError("");
                    }}
                  />
                </label>
                {(amount || reason) && validationError && (
                  <p className="drivers-hint zones-invalid" role="alert">
                    {validationError}
                  </p>
                )}
                {error && (
                  <p className="order-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="safety-note-actions">
                  <button
                    type="button"
                    className="button primary"
                    disabled={busy || Boolean(validationError)}
                    onClick={decide}
                  >
                    {busy ? "Saving…" : "Save decision"}
                  </button>
                </div>
              </div>
            ) : (
              detail.decision_reason && (
                <p className="safety-resolution">
                  {label(item.status)}: {detail.decision_reason}
                </p>
              )
            )}
          </DashCard>
        </>
      )}
    </div>
  );
}
