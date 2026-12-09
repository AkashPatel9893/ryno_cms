"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  dateTime,
  label,
  phoneOf,
  useApi,
  type Actions,
} from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";
import {
  DocumentImages,
  reinstateDriverDialog,
  reviewDecision,
  suspendDriverDialog,
  type DriverReview,
  type Verification,
} from "./driver-verification";
import {
  AvailabilityPill,
  KycPill,
  driverName,
  type Driver,
} from "./driver-pills";
import { documentGroups } from "./document-groups";

const docTone: Record<string, string> = {
  VERIFIED: "good",
  APPROVED: "good",
  FAILED: "bad",
  REJECTED: "bad",
  EXPIRED: "bad",
  INVALID_INPUT: "bad",
  DOCUMENT_NOT_FOUND: "bad",
};

/** "DRIVER_DOC_MISSING:DRIVING_LICENCE" → "Driving licence: driver doc missing". */
function reasonText(reason: string) {
  const [code, subject] = reason.split(":");
  const text = label(code).toLowerCase();
  if (!subject) return text.charAt(0).toUpperCase() + text.slice(1);
  return `${label(subject)}: ${text}`;
}

/** Selected driver: profile and account actions, then documents and the checks waiting on a decision. */
export function DriverSidePanel({
  driver,
  actions,
}: {
  driver: Driver;
  actions: Actions;
}) {
  const router = useRouter();
  const state = useApi<[DriverReview, Verification[]]>([
    `/admin/drivers/${encodeURIComponent(driver.id)}/verification`,
    "/admin/verifications/pending",
  ]);
  const review = state.data?.[0];
  const name = driverName(driver);
  const bank = review?.bank_accounts[0];
  // Assigned vehicles, plus a fleet owner's vehicles known from their papers (as in Full review).
  const vehicleIds = new Set([
    ...(review?.vehicles.map((v) => v.id) ?? []),
    ...(review?.vehicle_documents.flatMap((d) =>
      d.vehicle_id ? [d.vehicle_id] : [],
    ) ?? []),
  ]);
  const [decided, setDecided] = useState<string[]>([]);
  const onDecided = (id: string) => setDecided((ids) => [...ids, id]);
  const checks =
    state.data?.[1].filter(
      (v) =>
        !decided.includes(v.verification_id) &&
        (v.subject === "DRIVER"
          ? v.subject_id === driver.id
          : vehicleIds.has(v.subject_id)),
    ) ?? [];
  const groups = review ? documentGroups(review) : [];

  return (
    <div className="order-side">
      <DashCard title={name} action={<AvailabilityPill driver={driver} />}>
        <dl className="order-facts">
          <dt>Driver no.</dt>
          <dd>{driver.driver_number}</dd>
          <dt>Phone</dt>
          <dd>{phoneOf(driver)}</dd>
          <dt>Vehicle</dt>
          <dd>
            {driver.current_vehicle
              ? `${driver.current_vehicle.name} · ${driver.current_vehicle.registration_number}`
              : "No approved vehicle"}
          </dd>
          <dt>KYC</dt>
          <dd>
            <KycPill status={driver.compliance_status} />
          </dd>
          <dt>Onboarding</dt>
          <dd>{label(driver.onboarding_status)}</dd>
          <dt>Joined</dt>
          <dd>{dateTime(driver.created_at)}</dd>
          <dt>Bank</dt>
          <dd>
            {!review
              ? "…"
              : bank
                ? `•• ${bank.account_number_last4} · ${label(bank.verification_status)}`
                : "Not added"}
          </dd>
          {driver.fleet_company?.name && (
            <>
              <dt>Fleet</dt>
              <dd>{driver.fleet_company.name}</dd>
            </>
          )}
        </dl>
        {review && review.eligibility.reasons.length > 0 && (
          <p className="drivers-blockers">
            Can&apos;t go online:{" "}
            {review.eligibility.reasons.map(reasonText).join(" · ")}
          </p>
        )}
        <div className="order-actions">
          {driver.account_status === "ACTIVE" && (
            <button
              type="button"
              className="dash-button drivers-danger"
              onClick={() => suspendDriverDialog(actions, driver.id, name)}
            >
              Suspend
            </button>
          )}
          {driver.account_status === "SUSPENDED" && (
            <button
              type="button"
              className="dash-button"
              onClick={() => reinstateDriverDialog(actions, driver.id, name)}
            >
              Reinstate
            </button>
          )}
          {driver.phone_full && (
            <a className="dash-button" href={`tel:${driver.phone_full}`}>
              Call
            </a>
          )}
          <button
            type="button"
            className="dash-button"
            onClick={() =>
              router.push(
                `/partners/drivers/${encodeURIComponent(driver.id)}/verification`,
              )
            }
          >
            Full review
          </button>
        </div>
      </DashCard>

      <DashCard title="Documents">
        {!review ? (
          <p className="dash-empty">{state.error ?? "Loading…"}</p>
        ) : groups.length === 0 ? (
          <p className="dash-empty">No documents uploaded.</p>
        ) : (
          groups.map((group) => (
            <section key={group.key} className="docs-group">
              <h4>
                {group.title}
                {group.sub && <small> · {group.sub}</small>}
              </h4>
              <ul className="drivers-docs">
                {group.documents.map((doc) => (
                  <li key={doc.id}>
                    <div>
                      <strong>{label(doc.document_type)}</strong>
                      <small>
                        {doc.expiry_date
                          ? `expires ${doc.expiry_date}`
                          : "no expiry"}{" "}
                        · <DocumentImages doc={doc} />
                      </small>
                    </div>
                    <span
                      className={
                        "order-pill " +
                        (docTone[doc.verification_status] ?? "wait")
                      }
                    >
                      {label(doc.verification_status)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </DashCard>

      {checks.length > 0 && (
        <DashCard
          title="Checks awaiting a decision"
          sub="Manual review of a document or vehicle."
        >
          <ul className="drivers-docs">
            {checks.map((c) => (
              <li key={c.verification_id}>
                <div>
                  <strong>{label(c.verification_type)}</strong>
                  <small>
                    {label(c.subject)} · requested {dateTime(c.requested_at)}
                  </small>
                </div>
                <div className="drivers-row-actions">
                  <button
                    type="button"
                    className="button primary drivers-small"
                    onClick={() =>
                      reviewDecision(actions, c, "approve", onDecided)
                    }
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="dash-button"
                    onClick={() =>
                      reviewDecision(actions, c, "reject", onDecided)
                    }
                  >
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </DashCard>
      )}
    </div>
  );
}
