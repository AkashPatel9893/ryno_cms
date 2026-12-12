"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  dateTime,
  label,
  phoneOf,
  rupees,
  useApi,
  useWorkspace,
  type Actions,
} from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";
import {
  DocumentImages,
  correctExpiry,
  hasExpiry,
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
  formatDriverRating,
  type Driver,
} from "./driver-pills";
import { documentGroups } from "./document-groups";
import {
  CompactKycEvidence,
  ImageLightbox,
  SignedUrlExpiryBar,
  browserUrl,
  formatIstDate,
  formatReason,
  type LightboxImage,
} from "./kyc-evidence";

const docTone: Record<string, string> = {
  VERIFIED: "good",
  APPROVED: "good",
  FAILED: "bad",
  REJECTED: "bad",
  RESUBMISSION_REQUIRED: "bad",
  EXPIRED: "bad",
  MISMATCH: "bad",
  INVALID_INPUT: "bad",
  DOCUMENT_NOT_FOUND: "bad",
};

/** Selected driver: profile and account actions, then documents and the checks waiting on a decision. */
export function DriverSidePanel({
  driver,
  actions,
}: {
  driver: Driver;
  actions: Actions;
}) {
  const router = useRouter();
  const { loaded, can } = useWorkspace();
  const canReviewKyc = loaded && can("kyc.review");
  const canManageDrivers = loaded && can("drivers.manage");

  const state = useApi<[DriverReview, Verification[]]>(
    [
      `/admin/drivers/${encodeURIComponent(driver.id)}/verification`,
      "/admin/verifications/pending",
    ],
    canReviewKyc,
  );
  const review = state.data?.[0];
  const name = driverName(driver);
  const bank =
    review?.bank_accounts.find((b) => b.is_primary) ?? review?.bank_accounts[0];

  // Assigned vehicles, plus a fleet owner's vehicles known from their papers (as in Full review).
  const vehicleIds = new Set([
    ...(review?.vehicles.map((v) => v.id) ?? []),
    ...(review?.vehicle_documents.flatMap((d) =>
      d.vehicle_id ? [d.vehicle_id] : [],
    ) ?? []),
  ]);
  const [decided, setDecided] = useState<string[]>([]);
  const [lightbox, setLightbox] = useState<{
    images: LightboxImage[];
    index: number;
  } | null>(null);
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

  const selfieDoc = review?.documents.find(
    (d) => d.document_type === "SELFIE" && browserUrl(d.front_url),
  );
  const earliestExpiry = review
    ? ([
        ...review.documents.map((d) => d.urls_expire_at),
        ...review.documents.map((d) => d.digilocker?.photo_url_expires_at),
        ...review.vehicle_documents.map((d) => d.urls_expire_at),
      ]
        .filter((x): x is string => Boolean(x))
        .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null)
    : null;

  const openLightbox = (images: LightboxImage[], initialIndex = 0) => {
    setLightbox({ images, index: initialIndex });
  };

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
          <dt>Rating</dt>
          <dd>{formatDriverRating(driver.rating, driver.rating_count)}</dd>
          {driver.period_fare_revenue != null && (
            <>
              <dt>Period fare</dt>
              <dd>
                {rupees(driver.period_fare_revenue, driver.currency || "INR")}
              </dd>
            </>
          )}
          <dt>Joined</dt>
          <dd>{dateTime(driver.created_at)}</dd>
          {canReviewKyc && (
            <>
              <dt>Bank</dt>
              <dd>
                {!review
                  ? "…"
                  : bank
                    ? `•• ${bank.account_number_last4} · ${label(bank.verification_status)}${bank.ifsc ? ` · ${bank.ifsc}` : ""}`
                    : "Not added"}
              </dd>
            </>
          )}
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
            {review.eligibility.reasons.map(formatReason).join(" · ")}
          </p>
        )}
        {review &&
          review.eligibility.warnings &&
          review.eligibility.warnings.length > 0 && (
            <p className="drivers-hint">
              Warnings:{" "}
              {review.eligibility.warnings.map(formatReason).join(" · ")}
            </p>
          )}
        <div className="order-actions">
          {canManageDrivers && driver.account_status === "ACTIVE" && (
            <button
              type="button"
              className="dash-button drivers-danger"
              onClick={() => suspendDriverDialog(actions, driver.id, name)}
            >
              Suspend
            </button>
          )}
          {canManageDrivers && driver.account_status === "SUSPENDED" && (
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
          {canReviewKyc && (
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
          )}
        </div>
      </DashCard>

      {canReviewKyc && (
        <DashCard
          title="Documents & KYC"
          action={
            review && (earliestExpiry || groups.length > 0) ? (
              <SignedUrlExpiryBar
                expiresAt={earliestExpiry}
                onRefresh={actions.refresh}
                compact
              />
            ) : undefined
          }
        >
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
                    <li key={doc.id} className="!items-start">
                      <div className="min-w-0 flex-1">
                        <strong>{label(doc.document_type)}</strong>
                        <small className="block">
                          {doc.expiry_date
                            ? `expires ${formatIstDate(doc.expiry_date)}`
                            : "no expiry"}{" "}
                          ·{" "}
                          <DocumentImages
                            doc={doc}
                            onRefresh={actions.refresh}
                            onOpenLightbox={openLightbox}
                          />
                        </small>
                        <CompactKycEvidence
                          verificationSource={doc.verification_source}
                          rejectionReason={doc.rejection_reason}
                          digilocker={doc.digilocker}
                          dlLookup={doc.dl_lookup}
                          rcLookup={doc.rc_lookup}
                          selfieUrl={selfieDoc?.front_url}
                          selfieExpiresAt={selfieDoc?.urls_expire_at}
                          onOpenLightbox={openLightbox}
                        />
                      </div>
                      <span
                        className={
                          "order-pill shrink-0 " +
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
      )}

      {canReviewKyc && checks.length > 0 && (
        <DashCard
          title="Checks awaiting a decision"
          sub="Manual review of a document or vehicle."
        >
          <ul className="drivers-docs">
            {checks.map((c) => (
              <li key={c.verification_id} className="!flex-col !items-stretch">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <strong>{label(c.verification_type)}</strong>
                    <small>
                      {label(c.subject)} · requested {dateTime(c.requested_at)}
                    </small>
                  </div>
                  <span
                    className={
                      "order-pill shrink-0 " + (docTone[c.status] ?? "wait")
                    }
                  >
                    {label(c.status)}
                  </span>
                </div>
                <div className="drivers-row-actions !justify-start">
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
                  <button
                    type="button"
                    className="dash-button"
                    onClick={() =>
                      reviewDecision(
                        actions,
                        c,
                        "request-resubmission",
                        onDecided,
                      )
                    }
                  >
                    Request resubmission
                  </button>
                  {hasExpiry(c) && (
                    <button
                      type="button"
                      className="dash-button"
                      onClick={() => correctExpiry(actions, c)}
                    >
                      Fix expiry
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </DashCard>
      )}

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          initialIndex={lightbox.index}
          onClose={() => setLightbox(null)}
          onRefresh={actions.refresh}
        />
      )}
    </div>
  );
}
