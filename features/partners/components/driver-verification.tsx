"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, History } from "lucide-react";
import {
  api,
  dateTime,
  label,
  post,
  useApi,
  useWorkspace,
  type Actions,
  type AdminActionEntry,
  vehicleName,
} from "@/lib/cms/client";
import { RequestError } from "@/lib/cms/error";
import { JsonDiffView } from "@/components/cms/json-diff";
import {
  Badge,
  Button,
  LoadState,
  Panel,
  Table,
  TextButton,
} from "@/components/cms/ui";
import { documentGroups } from "./document-groups";
import {
  DigiLockerEvidenceCard,
  ImageLightbox,
  KycLookupEvidenceCard,
  SignedUrlExpiryBar,
  VerificationSourceBadge,
  browserUrl,
  formatIstDate,
  formatReason,
  type DigiLockerEvidence,
  type KycLookupEvidence,
  type LightboxImage,
} from "./kyc-evidence";

export type Verification = {
  verification_id: string;
  subject: "DRIVER" | "VEHICLE";
  subject_id: string;
  verification_type: string;
  status: string;
  requested_at: string;
};

export type PendingDriver = {
  driver_id: string;
  driver_number: string;
  name: string;
  onboarding_status: string;
  submitted_at: string | null;
  vehicle_type?: { id: string; code: string; name: string } | null;
  digilocker_status?: "FETCHED" | "FAILED" | "NOT_TRIED";
  documents_uploaded?: number;
  documents_required?: number;
};

export type Document = {
  id: string;
  document_type: string;
  /** Set on vehicle documents. */
  vehicle_id?: string;
  registration_number?: string | null;
  vehicle_type_code?: string | null;
  identifier_masked: string | null;
  name_on_document?: string | null;
  issue_date?: string | null;
  expiry_date: string | null;
  verification_status: string;
  verification_source?:
    "DIGILOCKER" | "PROVIDER" | "MANUAL_ADMIN" | string | null;
  verified_at?: string | null;
  rejection_reason: string | null;
  has_front?: boolean;
  has_back?: boolean;
  /** Short-lived signed links; present only for admins with kyc.review. */
  front_url?: string | null;
  back_url?: string | null;
  urls_expire_at?: string | null;
  /** PR #31 Easebuzz KYC evidence envelopes. */
  digilocker?: DigiLockerEvidence | null;
  dl_lookup?: KycLookupEvidence | null;
  rc_lookup?: KycLookupEvidence | null;
};

export type Bank = {
  id: string;
  holder_name: string;
  account_number_last4: string;
  ifsc?: string | null;
  bank_name?: string | null;
  verification_status: string;
  is_primary?: boolean;
  verified_at?: string | null;
  rejection_reason?: string | null;
};

export type OwnerAuthorization = {
  id: string;
  status: string;
  noc_uploaded: boolean;
  owner_otp_verified: boolean;
  owner_phone_masked: string;
  valid_from: string;
  valid_until: string | null;
};

export type RejectedVehicleDocument = {
  document_type: string;
  verification_status: string;
  rejection_reason: string | null;
};

export type Vehicle = {
  id: string;
  /** Needed to approve the assignment; the vehicle id is not accepted there. */
  assignment_id?: string | null;
  registration_number: string;
  vehicle_type_code?: string;
  /** Null until filled: the apps no longer ask for them (Ryno fills them from the RC). */
  make: string | null;
  model: string | null;
  fuel_type: string | null;
  color?: string | null;
  /** make / model / fuel_type still unknown; information only, never blocks approval. */
  missing_details?: string[];
  /** make / model / fuel_type typed by the driver and not yet confirmed by RC or admin. */
  unconfirmed_details?: string[];
  status: string;
  relationship_type?: string;
  assignment_status: string;
  verification_status?: string;
  rejected_documents?: RejectedVehicleDocument[];
  fleet?: { fleet_id: string; company_name: string } | null;
  owner_authorization?: OwnerAuthorization | null;
};

export type DriverReview = {
  driver_id?: string;
  driver_number: string;
  onboarding_status: string;
  account_status: string;
  documents: Document[];
  vehicle_documents: Document[];
  bank_accounts: Bank[];
  vehicles: Vehicle[];
  eligibility: {
    online_allowed: boolean;
    reasons: string[];
    vehicle_id?: string | null;
    warnings?: string[];
  };
};

const FUEL_TYPES = ["PETROL", "DIESEL", "CNG", "ELECTRIC", "LPG", "HYBRID"];

/** Exact backend allowlist of document types that support expiry date entry/correction. */
const EXPIRY_TYPES = new Set([
  "DRIVING_LICENCE",
  "INSURANCE",
  "PUC",
  "FITNESS",
  "STATE_PERMIT",
  "NATIONAL_PERMIT",
  "RC",
]);

const REJECTION_REASON_OPTIONS = [
  { value: "BLURRY_IMAGE", label: "Blurry / unclear image" },
  { value: "NAME_MISMATCH", label: "Name mismatch" },
  { value: "EXPIRED_DOCUMENT", label: "Expired document" },
  { value: "WRONG_DOCUMENT", label: "Wrong document uploaded" },
  { value: "UNREADABLE", label: "Unreadable / cut off" },
  { value: "INCOMPLETE_DOCUMENT", label: "Incomplete document" },
  { value: "FRAUD_SUSPECTED", label: "Fraud / tampering suspected" },
  { value: "OTHER", label: "Other (explain in note)" },
];

const STATUS_TONE: Record<string, string> = {
  VERIFIED: "good",
  APPROVED: "good",
  ACTIVE: "good",
  VALID: "good",
  PENDING: "wait",
  MANUAL_REVIEW: "wait",
  PROCESSING: "wait",
  INCOMPLETE: "wait",
  PROVIDER_UNAVAILABLE: "wait",
  FAILED: "bad",
  REJECTED: "bad",
  RESUBMISSION_REQUIRED: "bad",
  RESUBMIT_REQUIRED: "bad",
  EXPIRED: "bad",
  MISMATCH: "bad",
  INVALID_INPUT: "bad",
  DOCUMENT_NOT_FOUND: "bad",
};

function statusPillClass(status: string | null | undefined): string {
  if (!status) return "order-pill";
  return "order-pill " + (STATUS_TONE[status.toUpperCase()] ?? "wait");
}

/** Fills, corrects, or confirms driver-entered make, model and fuel type from the RC. */
function vehicleDetailsDialog(actions: Actions, vehicle: Vehicle) {
  const unconfirmed = new Set(vehicle.unconfirmed_details ?? []);
  const hasUnconfirmed = unconfirmed.size > 0;
  actions.dialog({
    title: `Vehicle details · ${vehicle.registration_number}`,
    body: (
      <div className="stack">
        <p className="muted">
          Copy, correct, or confirm make, model and fuel type from the RC.
          Missing details are informational only and never block approval or
          going online. Fuel type decides whether PUC is required (not required
          once Electric is confirmed).
        </p>
        {hasUnconfirmed && (
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
            Driver-entered details awaiting confirmation:{" "}
            {Array.from(unconfirmed).map(label).join(", ")}. Submitting the same
            value promotes it to admin-confirmed.
          </p>
        )}
      </div>
    ),
    fields: [
      {
        name: "make",
        label: unconfirmed.has("make")
          ? "Make (driver-entered · unconfirmed)"
          : "Make",
        value: vehicle.make ?? "",
      },
      {
        name: "model",
        label: unconfirmed.has("model")
          ? "Model (driver-entered · unconfirmed)"
          : "Model",
        value: vehicle.model ?? "",
      },
      {
        name: "fuel_type",
        label: unconfirmed.has("fuel_type")
          ? "Fuel type (driver-entered · unconfirmed)"
          : "Fuel type",
        value: vehicle.fuel_type ?? "",
        options: [
          { value: "", label: "Choose…" },
          ...FUEL_TYPES.map((fuel) => ({ value: fuel, label: label(fuel) })),
        ],
      },
      {
        name: "reason",
        label: "Reason (at least 3 characters)",
        required: true,
        value: hasUnconfirmed
          ? "Confirmed driver-entered vehicle details against RC"
          : "",
      },
    ],
    submitLabel: hasUnconfirmed ? "Confirm & save details" : "Save details",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      const body: Record<string, string> = {};
      for (const name of ["make", "model", "fuel_type"] as const) {
        const value = String(form.get(name) || "").trim();
        if (!value) continue;
        // Allow submitting unchanged values when the field is in unconfirmed_details so backend confirms it.
        if (value !== (vehicle[name] ?? "") || unconfirmed.has(name)) {
          body[name] = value;
        }
      }
      if (Object.keys(body).length === 0)
        throw new Error(
          hasUnconfirmed
            ? "Fill or confirm at least one of make, model or fuel type."
            : "Change at least one of make, model or fuel type.",
        );
      await api(`/admin/vehicles/${vehicle.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...body, reason }),
      });
      actions.refresh();
      actions.notify(
        hasUnconfirmed
          ? "Vehicle details confirmed and saved."
          : "Vehicle details saved.",
      );
    },
  });
}

/**
 * Renders clickable Front / Back / DigiLocker Photo buttons that open an in-app zoomable lightbox.
 */
export function DocumentImages({
  doc,
  onRefresh,
  onOpenLightbox,
}: {
  doc: Document;
  onRefresh?: () => void;
  onOpenLightbox?: (images: LightboxImage[], initialIndex: number) => void;
}) {
  const [localLightbox, setLocalLightbox] = useState<{
    images: LightboxImage[];
    index: number;
  } | null>(null);

  const frontUrl = browserUrl(doc.front_url);
  const backUrl = browserUrl(doc.back_url);
  const digilockerPhotoUrl = browserUrl(doc.digilocker?.photo_url);

  const entries: {
    key: string;
    name: string;
    url: string | null;
    uploaded: boolean;
    expiresAt?: string | null;
  }[] = [
    {
      key: "front",
      name: "Front",
      url: frontUrl,
      uploaded: Boolean(doc.has_front || frontUrl),
      expiresAt: doc.urls_expire_at,
    },
    {
      key: "back",
      name: "Back",
      url: backUrl,
      uploaded: Boolean(doc.has_back || backUrl),
      expiresAt: doc.urls_expire_at,
    },
    ...(digilockerPhotoUrl
      ? [
          {
            key: "digilocker",
            name: "DigiLocker Photo",
            url: digilockerPhotoUrl,
            uploaded: true,
            expiresAt: doc.digilocker?.photo_url_expires_at,
          },
        ]
      : []),
  ].filter((entry) => entry.url || entry.uploaded);

  if (entries.length === 0) return <>—</>;

  const viewableImages: LightboxImage[] = entries
    .filter((e): e is typeof e & { url: string } => Boolean(e.url))
    .map((e) => ({
      label: `${label(doc.document_type)} · ${e.name}`,
      url: e.url,
      expiresAt: e.expiresAt,
    }));

  const openAt = (url: string) => {
    const idx = Math.max(
      0,
      viewableImages.findIndex((img) => img.url === url),
    );
    if (onOpenLightbox) {
      onOpenLightbox(viewableImages, idx);
    } else {
      setLocalLightbox({ images: viewableImages, index: idx });
    }
  };

  return (
    <>
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {entries.map((entry) =>
          entry.url ? (
            <button
              key={entry.key}
              type="button"
              className="text-button inline-flex items-center gap-1 !text-xs"
              onClick={() => openAt(entry.url!)}
            >
              <Eye size={12} aria-hidden="true" />
              {entry.name}
            </button>
          ) : (
            <span key={entry.key} className="muted text-xs">
              {entry.name} unavailable
            </span>
          ),
        )}
      </span>
      {localLightbox && (
        <ImageLightbox
          images={localLightbox.images}
          initialIndex={localLightbox.index}
          onClose={() => setLocalLightbox(null)}
          onRefresh={onRefresh}
        />
      )}
    </>
  );
}

export function hasExpiry(item: Verification): boolean {
  return EXPIRY_TYPES.has(item.verification_type.toUpperCase());
}

export function reviewDecision(
  actions: Actions,
  item: Verification,
  decision: "approve" | "reject" | "request-resubmission",
  /** Called once the decision is saved, so the list can drop the card before the reload lands. */
  onDecided?: (verificationId: string) => void,
) {
  const approve = decision === "approve";
  const showExpiry = approve && hasExpiry(item);
  const title =
    decision === "approve"
      ? "Approve verification"
      : decision === "reject"
        ? "Reject verification"
        : "Request resubmission";
  actions.dialog({
    title,
    body: (
      <p className="muted">
        Decision for <strong>{label(item.verification_type)}</strong> ·{" "}
        {label(item.subject)} ({item.subject_id.slice(0, 8)}). Review the
        uploaded document images and Easebuzz KYC evidence before submitting.
      </p>
    ),
    // Approving auto-sends "VERIFIED"; reject/resubmit uses preset reason_code + custom note.
    fields: [
      ...(approve
        ? []
        : [
            {
              name: "reason_code",
              label: "Reason",
              required: true,
              value: REJECTION_REASON_OPTIONS[0].value,
              options: REJECTION_REASON_OPTIONS,
            },
          ]),
      {
        name: "note",
        label: approve
          ? "Review note (optional)"
          : "Custom note (optional; required if Other)",
        placeholder: approve
          ? "Optional audit note"
          : "Explain what the driver should fix or why it was rejected",
      },
      ...(showExpiry
        ? [
            {
              name: "expiry_date",
              label: "Expiry date (optional)",
              type: "date",
            },
          ]
        : []),
    ],
    submitLabel: title,
    submit: async (form) => {
      const reason = approve
        ? "VERIFIED"
        : String(form.get("reason_code") || "").trim();
      if (reason.length < 2 || reason.length > 64)
        throw new Error("Select a valid reason code.");
      const note = String(form.get("note") || "").trim();
      if (!approve && reason === "OTHER" && note.length < 3) {
        throw new Error(
          "Add a short note (at least 3 characters) when selecting Other.",
        );
      }
      const expiry = showExpiry ? String(form.get("expiry_date") || "") : "";
      await post(`/admin/verifications/${item.verification_id}/${decision}`, {
        reason_code: reason,
        ...(note ? { note } : {}),
        ...(expiry ? { expiry_date: expiry } : {}),
      });
      onDecided?.(item.verification_id);
      actions.refresh();
      actions.notify("Verification decision saved.");
    },
  });
}

/** Corrects a misread expiry date on a pending document, before approving or rejecting it. */
export function correctExpiry(actions: Actions, item: Verification) {
  actions.dialog({
    title: `Fix expiry date · ${label(item.verification_type)}`,
    body: (
      <p className="muted">
        Use this when the date was read wrong. Then approve or reject as usual.
        A past date marks the document as expired.
      </p>
    ),
    fields: [
      {
        name: "expiry_date",
        label: "Correct expiry date",
        type: "date",
        required: true,
      },
      {
        name: "reason",
        label: "Reason (at least 3 characters)",
        required: true,
      },
    ],
    submitLabel: "Save date",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Write a reason (3 characters or more).");
      await api(`/admin/verifications/${item.verification_id}/expiry`, {
        method: "PATCH",
        body: JSON.stringify({
          expiry_date: String(form.get("expiry_date")),
          reason,
        }),
      });
      actions.refresh();
      actions.notify("Expiry date saved.");
    },
  });
}

/** Turns a backend error's `details` into short readable lines, whatever shape it has. */
function blockingChecks(details: unknown): string[] {
  const lines: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === "string") lines.push(formatReason(value));
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object")
      Object.values(value as Record<string, unknown>).forEach(walk);
  };
  walk(details);
  return Array.from(new Set(lines.filter(Boolean)));
}

export function onboardingDecision(
  actions: Actions,
  driverId: string,
  driverName: string,
  decision: "approve" | "reject",
) {
  const title =
    decision === "approve"
      ? "Approve driver onboarding"
      : "Reject driver onboarding";
  actions.dialog({
    title,
    body: (
      <p>
        {title} for {driverName}? The backend checks eligibility before
        approval.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (at least 3 characters)",
        required: true,
      },
    ],
    submitLabel: title,
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      try {
        await post(`/admin/onboarding/${driverId}/${decision}`, { reason });
      } catch (error) {
        // The backend says which checks failed in `details`; show them, not just "failed".
        const blockers = blockingChecks(
          error instanceof RequestError ? error.details : null,
        );
        if (blockers.length === 0) throw error;
        throw new Error(
          `${error instanceof Error ? error.message : "Request failed"}: ${blockers.join("; ")}. Resolve the pending documents or checks first.`,
        );
      }
      actions.refresh();
      actions.notify(
        decision === "approve"
          ? "Driver onboarding approved."
          : "Driver onboarding rejected.",
      );
    },
  });
}

export function suspendDriverDialog(
  actions: Actions,
  driverId: string,
  driverName: string,
) {
  actions.dialog({
    title: `Suspend Driver ${driverName}`,
    body: (
      <p className="muted">
        Suspending forces the driver offline and blocks new order offers until
        reinstated or until the end timestamp passes. For{" "}
        <strong>Temporary</strong> suspensions, set an optional end date and
        time below.
      </p>
    ),
    fields: [
      {
        name: "suspension_type",
        label: "Suspension type",
        required: true,
        options: [
          { value: "COMPLIANCE", label: "Compliance (document/KYC issue)" },
          { value: "TEMPORARY", label: "Temporary suspension (set ends at)" },
          { value: "INDEFINITE", label: "Indefinite suspension" },
        ],
      },
      {
        name: "ends_at",
        label: "Ends at (optional — recommended for Temporary suspension)",
        type: "datetime-local",
      },
      {
        name: "reason",
        label: "Reason for suspension (min 3 characters)",
        required: true,
      },
    ],
    submitLabel: "Suspend driver",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      const suspensionType = String(
        form.get("suspension_type") || "COMPLIANCE",
      );
      const endsAtRaw = String(form.get("ends_at") || "").trim();
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      let endsAtIso: string | undefined;
      if (endsAtRaw) {
        const parsed = new Date(endsAtRaw);
        if (Number.isNaN(parsed.getTime())) {
          throw new Error("Enter a valid end date and time.");
        }
        endsAtIso = parsed.toISOString();
      }
      await post(`/admin/drivers/${driverId}/suspend`, {
        reason,
        suspension_type: suspensionType,
        ...(endsAtIso ? { ends_at: endsAtIso } : {}),
      });
      actions.refresh();
      actions.notify(`Driver ${driverName} suspended.`);
    },
  });
}

export function reinstateDriverDialog(
  actions: Actions,
  driverId: string,
  driverName: string,
) {
  actions.dialog({
    title: `Reinstate Driver ${driverName}`,
    body: (
      <p className="muted">
        Reinstating restores the driver account to active status and allows
        going online.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason for reinstatement (min 3 characters)",
        required: true,
      },
    ],
    submitLabel: "Reinstate driver",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      await post(`/admin/drivers/${driverId}/reinstate`, { reason });
      actions.refresh();
      actions.notify(`Driver ${driverName} reinstated.`);
    },
  });
}

function approveAssignmentDialog(actions: Actions, assignmentId: string) {
  actions.dialog({
    title: "Approve Vehicle Assignment",
    body: <p className="muted">Confirm vehicle assignment to this driver.</p>,
    fields: [
      {
        name: "reason",
        label: "Approval reason (at least 3 characters)",
        required: true,
        value: "Vehicle assignment verified by CMS admin",
      },
    ],
    submitLabel: "Approve assignment",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      await post(`/admin/assignments/${assignmentId}/approve`, { reason });
      actions.refresh();
      actions.notify("Vehicle assignment approved.");
    },
  });
}

function earliestSignedUrlExpiry(review: DriverReview): string | null {
  const candidates: string[] = [];
  for (const doc of [...review.documents, ...review.vehicle_documents]) {
    if (doc.urls_expire_at) candidates.push(doc.urls_expire_at);
    if (doc.digilocker?.photo_url_expires_at) {
      candidates.push(doc.digilocker.photo_url_expires_at);
    }
  }
  if (!candidates.length) return null;
  return candidates.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

function DriverAuditHistory({
  driverId,
  actions,
}: {
  driverId: string;
  actions: Actions;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const audit = useApi<[AdminActionEntry[]]>([
    `/admin/admin-actions?entity_type=driver&entity_id=${encodeURIComponent(driverId)}`,
  ]);

  const entries = audit.data?.[0];

  return (
    <section className="mt-6 space-y-3">
      <div className="flex items-center gap-2">
        <History size={16} aria-hidden="true" className="text-[var(--muted)]" />
        <h3 className="!m-0">Driver audit history</h3>
      </div>
      {!entries ? (
        <LoadState error={audit.error} retry={actions.refresh} />
      ) : entries.length === 0 ? (
        <p className="muted text-sm">
          No admin actions recorded for this driver yet.
        </p>
      ) : (
        <div className="space-y-2">
          {[...entries].reverse().map((entry) => {
            const hasDiff =
              (entry.before_state &&
                Object.keys(entry.before_state).length > 0) ||
              (entry.after_state && Object.keys(entry.after_state).length > 0);
            const open = expandedId === entry.id;
            return (
              <div
                key={entry.id}
                className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="order-pill">
                      {label(entry.action_type)}
                    </span>
                    <span className="text-xs font-medium text-[var(--ink)]">
                      {entry.admin_name ||
                        `Admin ${entry.admin_user_id.slice(0, 8)}`}
                    </span>
                    <span className="text-xs text-[var(--muted)]">
                      {dateTime(entry.created_at)}
                    </span>
                  </div>
                  {hasDiff && (
                    <TextButton
                      onClick={() => setExpandedId(open ? null : entry.id)}
                    >
                      {open ? "Hide state diff" : "View state diff"}
                    </TextButton>
                  )}
                </div>
                {entry.reason && (
                  <p className="mt-1.5 text-xs text-[var(--muted)]">
                    Reason: {entry.reason}
                  </p>
                )}
                {open && hasDiff && (
                  <div className="mt-2.5">
                    <JsonDiffView
                      before={entry.before_state}
                      after={entry.after_state}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function DriverReviewPanel({
  driverId,
  driverName,
  actions,
  onClose,
}: {
  driverId: string;
  driverName: string;
  actions: Actions;
  onClose: () => void;
}) {
  const { loaded, can } = useWorkspace();
  const canManageDrivers = loaded && can("drivers.manage");
  const canReadAudit = loaded && can("audit.read");

  const state = useApi<[DriverReview, Verification[]]>([
    `/admin/drivers/${encodeURIComponent(driverId)}/verification`,
    "/admin/verifications/pending",
  ]);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const [lightbox, setLightbox] = useState<{
    images: LightboxImage[];
    index: number;
  } | null>(null);

  const onDecided = (id: string) => setDoneIds((ids) => [...ids, id]);

  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;

  const [review, queue] = state.data;
  const resolvedName = driverName.trim() || review.driver_number;

  // Assigned vehicles, plus a fleet owner's vehicles that have no driver yet (known from their documents).
  const vehicleIds = new Set([
    ...review.vehicles.map((vehicle) => vehicle.id),
    ...review.vehicle_documents.flatMap((document) =>
      document.vehicle_id ? [document.vehicle_id] : [],
    ),
  ]);
  const pending = queue.filter(
    (item) =>
      !doneIds.includes(item.verification_id) &&
      (item.subject === "DRIVER"
        ? item.subject_id === driverId
        : vehicleIds.has(item.subject_id)),
  );
  const submitted = ["SUBMITTED", "UNDER_REVIEW"].includes(
    review.onboarding_status,
  );
  // An approved or rejected application has no further onboarding decision.
  const decided = ["APPROVED", "REJECTED"].includes(review.onboarding_status);
  const groups = documentGroups(review);
  const earliestExpiry = earliestSignedUrlExpiry(review);

  // Locate driver's uploaded SELFIE for side-by-side comparison with DigiLocker Aadhaar photo.
  const selfieDoc = review.documents.find(
    (d) => d.document_type === "SELFIE" && browserUrl(d.front_url),
  );

  const openLightbox = (images: LightboxImage[], initialIndex = 0) => {
    setLightbox({ images, index: initialIndex });
  };

  return (
    <Panel
      title={`Verification · ${resolvedName}`}
      sub={`${review.driver_number} · ${label(review.onboarding_status)} · ${label(review.account_status)}`}
      action={
        <div className="flex flex-wrap items-center gap-2">
          {canManageDrivers && review.account_status === "ACTIVE" ? (
            <Button
              onClick={() =>
                suspendDriverDialog(actions, driverId, resolvedName)
              }
            >
              Suspend driver
            </Button>
          ) : canManageDrivers && review.account_status === "SUSPENDED" ? (
            <Button
              primary
              onClick={() =>
                reinstateDriverDialog(actions, driverId, resolvedName)
              }
            >
              Reinstate driver
            </Button>
          ) : null}
          <Button onClick={onClose}>Close</Button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-3 py-2">
        <span className="text-xs text-[var(--muted)]">
          Click any document image or Aadhaar photo to inspect in the zoomable
          viewer.
        </span>
        <SignedUrlExpiryBar
          expiresAt={earliestExpiry}
          onRefresh={actions.refresh}
        />
      </div>

      <h3>Documents &amp; Easebuzz KYC Evidence</h3>
      {groups.length === 0 && <p className="muted">No documents submitted.</p>}
      {groups.map((group) => {
        const evidenceDocs = group.documents.filter(
          (doc) => doc.digilocker || doc.dl_lookup || doc.rc_lookup,
        );
        return (
          <section key={group.key} className="docs-group">
            <h4>
              {group.title}
              {group.sub && <small> · {group.sub}</small>}
            </h4>
            <Table
              heads={[
                "Document",
                "Reference & Name",
                "Dates",
                "Source",
                "Images",
                "Status",
              ]}
              rows={group.documents.map((doc) => [
                <div key={`${doc.id}-type`}>
                  <strong>{label(doc.document_type)}</strong>
                </div>,
                <div key={`${doc.id}-ref`} className="space-y-0.5">
                  <div>{doc.identifier_masked || "—"}</div>
                  {doc.name_on_document && (
                    <small className="block text-[var(--muted)]">
                      Name: {doc.name_on_document}
                    </small>
                  )}
                </div>,
                <div key={`${doc.id}-dates`} className="space-y-0.5 text-xs">
                  <div>
                    Exp:{" "}
                    {doc.expiry_date ? formatIstDate(doc.expiry_date) : "—"}
                  </div>
                  {doc.issue_date && (
                    <small className="block text-[var(--muted)]">
                      Issued: {formatIstDate(doc.issue_date)}
                    </small>
                  )}
                  {doc.verified_at && (
                    <small className="block text-[var(--muted)]">
                      Verified: {dateTime(doc.verified_at)}
                    </small>
                  )}
                </div>,
                <div key={`${doc.id}-src`}>
                  {doc.verification_source ? (
                    <VerificationSourceBadge source={doc.verification_source} />
                  ) : (
                    <span className="muted">—</span>
                  )}
                </div>,
                <DocumentImages
                  key={`${doc.id}-img`}
                  doc={doc}
                  onRefresh={actions.refresh}
                  onOpenLightbox={openLightbox}
                />,
                <div key={doc.id} className="space-y-1">
                  <span className={statusPillClass(doc.verification_status)}>
                    {label(doc.verification_status)}
                  </span>
                  {doc.rejection_reason && (
                    <small className="block text-red-600 dark:text-red-400">
                      {label(doc.rejection_reason)}
                    </small>
                  )}
                </div>,
              ])}
              empty="No documents submitted."
            />

            {evidenceDocs.map((doc) => (
              <div key={`${doc.id}-evidence`} className="space-y-2">
                {doc.digilocker && (
                  <DigiLockerEvidenceCard
                    evidence={doc.digilocker}
                    driverName={resolvedName}
                    selfieUrl={selfieDoc?.front_url}
                    selfieExpiresAt={selfieDoc?.urls_expire_at}
                    onOpenLightbox={openLightbox}
                    onRefresh={actions.refresh}
                  />
                )}
                {doc.dl_lookup && (
                  <KycLookupEvidenceCard
                    evidence={doc.dl_lookup}
                    driverName={resolvedName}
                  />
                )}
                {doc.rc_lookup && (
                  <KycLookupEvidenceCard
                    evidence={doc.rc_lookup}
                    driverName={resolvedName}
                  />
                )}
              </div>
            ))}
          </section>
        );
      })}

      <h3>Bank accounts</h3>
      <Table
        heads={["Holder", "Account", "Bank & IFSC", "Status"]}
        rows={review.bank_accounts.map((bank) => [
          <div
            key={`${bank.id}-holder`}
            className="flex flex-wrap items-center gap-1.5"
          >
            <span>{bank.holder_name}</span>
            {bank.is_primary && <Badge orange>Primary</Badge>}
          </div>,
          `•• ${bank.account_number_last4}`,
          <div key={`${bank.id}-bank`} className="space-y-0.5">
            <div>{bank.bank_name || "—"}</div>
            {bank.ifsc && (
              <small className="block font-mono text-[var(--muted)]">
                {bank.ifsc}
              </small>
            )}
          </div>,
          <div key={bank.id} className="space-y-0.5">
            <span className={statusPillClass(bank.verification_status)}>
              {label(bank.verification_status)}
            </span>
            {bank.rejection_reason && (
              <small className="block text-red-600 dark:text-red-400">
                {label(bank.rejection_reason)}
              </small>
            )}
            {bank.verified_at && (
              <small className="block text-[var(--muted)]">
                Verified {dateTime(bank.verified_at)}
              </small>
            )}
          </div>,
        ])}
        empty="No bank account submitted."
      />

      <h3>Vehicles</h3>
      <Table
        heads={[
          "Vehicle",
          "Registration & Fleet",
          "Compliance",
          "Owner authorization",
          "Assignment",
          "Action",
        ]}
        rows={review.vehicles.map((vehicle) => [
          <div key="details" className="space-y-1">
            <div>
              {[
                vehicleName(vehicle.make, vehicle.model),
                vehicle.fuel_type && label(vehicle.fuel_type),
                vehicle.color,
              ]
                .filter(Boolean)
                .join(" · ") || "—"}
              {vehicle.vehicle_type_code && (
                <small className="block text-[var(--muted)]">
                  Type: {label(vehicle.vehicle_type_code)}
                </small>
              )}
            </div>
            {vehicle.unconfirmed_details?.length ? (
              <div className="flex flex-wrap items-center gap-1">
                <Badge orange>
                  Unconfirmed:{" "}
                  {vehicle.unconfirmed_details.map(label).join(", ")}
                </Badge>
              </div>
            ) : null}
            {vehicle.missing_details?.length ? (
              <div className="flex flex-wrap items-center gap-1">
                <Badge>
                  Missing: {vehicle.missing_details.map(label).join(", ")}
                </Badge>
              </div>
            ) : null}
            <div>
              <TextButton
                onClick={() => vehicleDetailsDialog(actions, vehicle)}
              >
                {vehicle.unconfirmed_details?.length
                  ? "Confirm details"
                  : vehicle.missing_details?.length
                    ? "Fill details"
                    : "Edit details"}
              </TextButton>
            </div>
          </div>,
          <div key="reg" className="space-y-0.5">
            <strong>{vehicle.registration_number}</strong>
            {vehicle.relationship_type && (
              <small className="block text-[var(--muted)]">
                {label(vehicle.relationship_type)}
              </small>
            )}
            {vehicle.fleet?.company_name && (
              <small className="block font-medium text-[var(--accent-text)]">
                Fleet: {vehicle.fleet.company_name}
              </small>
            )}
          </div>,
          <div key="compliance" className="space-y-1">
            <div className="flex flex-wrap items-center gap-1">
              <span className={statusPillClass(vehicle.status)}>
                {label(vehicle.status)}
              </span>
              {vehicle.verification_status && (
                <span className={statusPillClass(vehicle.verification_status)}>
                  Docs: {label(vehicle.verification_status)}
                </span>
              )}
            </div>
            {vehicle.rejected_documents &&
              vehicle.rejected_documents.length > 0 && (
                <ul className="m-0 list-none space-y-0.5 p-0 text-xs text-red-600 dark:text-red-400">
                  {vehicle.rejected_documents.map((rd, idx) => (
                    <li key={`${rd.document_type}-${idx}`}>
                      {label(rd.document_type)}: {label(rd.verification_status)}
                      {rd.rejection_reason
                        ? ` (${label(rd.rejection_reason)})`
                        : ""}
                    </li>
                  ))}
                </ul>
              )}
          </div>,
          <div key="auth" className="space-y-0.5 text-xs">
            {vehicle.owner_authorization ? (
              <>
                <span
                  className={statusPillClass(
                    vehicle.owner_authorization.status,
                  )}
                >
                  {label(vehicle.owner_authorization.status)}
                </span>
                <div className="text-[var(--muted)]">
                  NOC: {vehicle.owner_authorization.noc_uploaded ? "Yes" : "No"}{" "}
                  · OTP:{" "}
                  {vehicle.owner_authorization.owner_otp_verified
                    ? "Verified"
                    : "Pending"}
                </div>
                <div className="text-[var(--muted)]">
                  Owner: {vehicle.owner_authorization.owner_phone_masked}
                </div>
                <div className="text-[var(--muted)]">
                  Valid: {dateTime(vehicle.owner_authorization.valid_from)}
                  {vehicle.owner_authorization.valid_until
                    ? ` → ${dateTime(vehicle.owner_authorization.valid_until)}`
                    : ""}
                </div>
              </>
            ) : (
              <span className="muted">Not required</span>
            )}
          </div>,
          <span
            key="asgn"
            className={statusPillClass(vehicle.assignment_status)}
          >
            {label(vehicle.assignment_status)}
          </span>,
          vehicle.assignment_status !== "PENDING" ? (
            "—"
          ) : vehicle.assignment_id ? (
            <TextButton
              key="appr"
              onClick={() =>
                approveAssignmentDialog(actions, vehicle.assignment_id!)
              }
            >
              Approve assignment
            </TextButton>
          ) : review.onboarding_status !== "APPROVED" ? (
            <span key="appr" className="muted">
              Activates when onboarding is approved
            </span>
          ) : (
            <span key="appr" className="muted">
              Assignment id unavailable
            </span>
          ),
        ])}
        empty="No vehicle registered."
      />

      <h3>Pending verification decisions</h3>
      <Table
        heads={["Type", "Subject", "Status", "Requested", "Decision"]}
        rows={pending.map((item) => [
          label(item.verification_type),
          label(item.subject),
          <span
            key={`${item.verification_id}-st`}
            className={statusPillClass(item.status)}
          >
            {label(item.status)}
          </span>,
          dateTime(item.requested_at),
          <div className="row-actions" key={item.verification_id}>
            <TextButton
              onClick={() =>
                reviewDecision(actions, item, "approve", onDecided)
              }
            >
              Approve
            </TextButton>
            <TextButton
              onClick={() => reviewDecision(actions, item, "reject", onDecided)}
            >
              Reject
            </TextButton>
            <TextButton
              onClick={() =>
                reviewDecision(actions, item, "request-resubmission", onDecided)
              }
            >
              Request resubmission
            </TextButton>
            {hasExpiry(item) && (
              <TextButton onClick={() => correctExpiry(actions, item)}>
                Fix expiry
              </TextButton>
            )}
          </div>,
        ])}
        empty="No pending manual verifications for this driver or their vehicles."
      />

      <h3>Onboarding &amp; Eligibility</h3>
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              "order-pill " +
              (review.eligibility.online_allowed ? "good" : "bad")
            }
          >
            {review.eligibility.online_allowed ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 size={12} aria-hidden="true" /> Eligible to go
                online
              </span>
            ) : (
              "Not eligible to go online"
            )}
          </span>
          <span className="muted text-xs">
            {submitted
              ? "This application is awaiting review."
              : decided
                ? `This application is ${label(review.onboarding_status)}.`
                : `This application is ${label(review.onboarding_status)}. The driver must submit it before an onboarding decision can be made.`}
          </span>
        </div>

        {review.eligibility.reasons.length > 0 && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs">
            <strong className="block font-semibold text-red-700 dark:text-red-300">
              Blocking eligibility reasons
            </strong>
            <ul className="mt-1 mb-0 list-disc space-y-0.5 pl-4 text-[var(--ink)]">
              {review.eligibility.reasons.map((r) => (
                <li key={r}>{formatReason(r)}</li>
              ))}
            </ul>
            <p className="mt-1 mb-0 text-[11px] text-[var(--muted)]">
              The backend re-checks eligibility automatically when approving.
            </p>
          </div>
        )}

        {review.eligibility.warnings &&
          review.eligibility.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              <strong className="inline-flex items-center gap-1 font-semibold">
                <AlertTriangle size={13} aria-hidden="true" /> Non-blocking
                warnings
              </strong>
              <ul className="mt-1 mb-0 list-disc space-y-0.5 pl-4">
                {review.eligibility.warnings.map((w) => (
                  <li key={w}>{formatReason(w)}</li>
                ))}
              </ul>
            </div>
          )}

        {decided ? null : (
          <div className="actions">
            <Button
              primary
              disabled={!submitted}
              onClick={() =>
                onboardingDecision(actions, driverId, resolvedName, "approve")
              }
            >
              Approve onboarding
            </Button>
            <Button
              disabled={!submitted}
              onClick={() =>
                onboardingDecision(actions, driverId, resolvedName, "reject")
              }
            >
              Reject onboarding
            </Button>
          </div>
        )}
      </div>

      {canReadAudit && (
        <DriverAuditHistory driverId={driverId} actions={actions} />
      )}

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          initialIndex={lightbox.index}
          onClose={() => setLightbox(null)}
          onRefresh={actions.refresh}
        />
      )}
    </Panel>
  );
}
