"use client";

import { useState } from "react";
import {
  api,
  dateTime,
  label,
  post,
  useApi,
  type Actions,
} from "@/lib/cms/client";
import { RequestError } from "@/lib/cms/error";
import {
  Badge,
  Button,
  LoadState,
  Panel,
  Table,
  TextButton,
} from "@/components/cms/ui";
import { documentGroups } from "./document-groups";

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
  identifier_masked: string | null;
  expiry_date: string | null;
  verification_status: string;
  rejection_reason: string | null;
  has_front?: boolean;
  has_back?: boolean;
  /** Short-lived signed links; present only for admins with kyc.review. */
  front_url?: string | null;
  back_url?: string | null;
  urls_expire_at?: string | null;
};
type Bank = {
  id: string;
  holder_name: string;
  account_number_last4: string;
  verification_status: string;
};
type Vehicle = {
  id: string;
  /** Needed to approve the assignment; the vehicle id is not accepted there. */
  assignment_id?: string | null;
  registration_number: string;
  /** Null until filled: the apps no longer ask for them (Ryno fills them from the RC). */
  make: string | null;
  model: string | null;
  fuel_type: string | null;
  /** make / model / fuel_type still unknown; information only, never blocks approval. */
  missing_details?: string[];
  status: string;
  assignment_status: string;
};

const FUEL_TYPES = ["PETROL", "DIESEL", "CNG", "ELECTRIC", "LPG", "HYBRID"];

/** Fills or corrects make, model and fuel type from the RC; only changed fields are sent. */
function vehicleDetailsDialog(actions: Actions, vehicle: Vehicle) {
  actions.dialog({
    title: `Vehicle details · ${vehicle.registration_number}`,
    body: (
      <p className="muted">
        Copy them from the RC. Drivers no longer type them, so a vehicle
        can&apos;t be approved or go online until they are filled. The fuel
        decides whether PUC is required (not for electric).
      </p>
    ),
    fields: [
      { name: "make", label: "Make", value: vehicle.make ?? "" },
      { name: "model", label: "Model", value: vehicle.model ?? "" },
      {
        name: "fuel_type",
        label: "Fuel type",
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
      },
    ],
    submitLabel: "Save details",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      const body: Record<string, string> = {};
      for (const name of ["make", "model", "fuel_type"] as const) {
        const value = String(form.get(name) || "").trim();
        if (value && value !== (vehicle[name] ?? "")) body[name] = value;
      }
      if (Object.keys(body).length === 0)
        throw new Error("Change at least one of make, model or fuel type.");
      await api(`/admin/vehicles/${vehicle.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...body, reason }),
      });
      actions.refresh();
      actions.notify("Vehicle details saved.");
    },
  });
}
export type DriverReview = {
  driver_number: string;
  onboarding_status: string;
  account_status: string;
  documents: Document[];
  vehicle_documents: Document[];
  bank_accounts: Bank[];
  vehicles: Vehicle[];
  eligibility: { online_allowed: boolean; reasons: string[] };
};

/** Only web links open in a browser; storage-internal schemes such as local:// do not. */
function browserUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

export function DocumentImages({ doc }: { doc: Document }) {
  const links = [
    { name: "Front", url: browserUrl(doc.front_url), uploaded: doc.has_front },
    { name: "Back", url: browserUrl(doc.back_url), uploaded: doc.has_back },
  ].filter((link) => link.url || link.uploaded);
  if (links.length === 0) return <>—</>;
  return (
    <span>
      {links.map((link, index) =>
        link.url ? (
          <span key={link.name}>
            {index > 0 ? " · " : null}
            <a href={link.url} target="_blank" rel="noopener noreferrer">
              {link.name}
            </a>
          </span>
        ) : (
          <span key={link.name} className="muted">
            {index > 0 ? " · " : null}
            {link.name} unavailable
          </span>
        ),
      )}
    </span>
  );
}

export function reviewDecision(
  actions: Actions,
  item: Verification,
  decision: "approve" | "reject" | "request-resubmission",
  /** Called once the decision is saved, so the list can drop the card before the reload lands. */
  onDecided?: (verificationId: string) => void,
) {
  const approve = decision === "approve";
  const title =
    decision === "approve"
      ? "Approve verification"
      : decision === "reject"
        ? "Reject verification"
        : "Request resubmission";
  actions.dialog({
    title,
    body: (
      <p>
        Decision for {label(item.verification_type)} · {label(item.subject)}{" "}
        {item.subject_id}. Document images are not available in this panel;
        review the evidence separately before deciding.
      </p>
    ),
    // Approving needs no reason; the backend still wants a code, so it gets "VERIFIED".
    fields: [
      ...(approve
        ? []
        : [
            {
              name: "reason_code",
              label: "Reason code (at least 2 characters)",
              required: true,
            },
          ]),
      { name: "note", label: "Review note" },
      { name: "expiry_date", label: "Expiry date (optional)", type: "date" },
    ],
    submitLabel: title,
    submit: async (form) => {
      const reason = approve
        ? "VERIFIED"
        : String(form.get("reason_code") || "").trim();
      if (reason.length < 2 || reason.length > 64)
        throw new Error("Enter a reason code of 2 to 64 characters.");
      const note = String(form.get("note") || "").trim();
      const expiry = String(form.get("expiry_date") || "");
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

/** Document types with no expiry date; the backend refuses a correction for them. */
const NO_EXPIRY = ["PAN", "AADHAAR", "SELFIE", "RC", "BANK_ACCOUNT", "BANK"];

export function hasExpiry(item: Verification) {
  return !NO_EXPIRY.some((t) =>
    item.verification_type.toUpperCase().includes(t),
  );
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
      { name: "reason", label: "Reason", required: true },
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
  const readable = (text: string) =>
    text.replace(/[_:]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const walk = (value: unknown) => {
    if (typeof value === "string") lines.push(readable(value));
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object")
      Object.values(value as Record<string, unknown>).forEach(walk);
  };
  walk(details);
  return Array.from(new Set(lines.filter(Boolean)));
}

/** What the admin should do next, from the backend's reason codes. */
function nextStepHint(details: unknown): string {
  const raw = JSON.stringify(details ?? "");
  const hints: string[] = [];
  // The driver app registers the vehicle without make, model and fuel; only an admin can fill them.
  if (raw.includes("VEHICLE_DETAILS_MISSING"))
    hints.push(
      "Fill the vehicle's make, model and fuel type with “Fill details” under Vehicles",
    );
  const otherReasons = blockingChecks(details).filter(
    (line) => line !== "vehicle details missing",
  );
  if (otherReasons.length > 0 || hints.length === 0)
    hints.push("Decide the pending documents");
  return `${hints.join(", then ")} first.`;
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
          `${error instanceof Error ? error.message : "Request failed"}: ${blockers.join("; ")}. ${nextStepHint(error instanceof RequestError ? error.details : null)}`,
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
        Suspending will force the driver offline and block new order offers
        until reinstated.
      </p>
    ),
    fields: [
      {
        name: "suspension_type",
        label: "Suspension type",
        required: true,
        options: [
          { value: "COMPLIANCE", label: "Compliance (document/KYC issue)" },
          { value: "TEMPORARY", label: "Temporary suspension" },
          { value: "INDEFINITE", label: "Indefinite suspension" },
        ],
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
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      await post(`/admin/drivers/${driverId}/suspend`, {
        reason,
        suspension_type: suspensionType,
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
        label: "Approval reason",
        required: true,
        value: "Vehicle assignment verified by CMS admin",
      },
    ],
    submitLabel: "Approve assignment",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      await post(`/admin/assignments/${assignmentId}/approve`, {
        reason: reason || "Approved by CMS admin",
      });
      actions.refresh();
      actions.notify("Vehicle assignment approved.");
    },
  });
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
  const state = useApi<[DriverReview, Verification[]]>([
    `/admin/drivers/${encodeURIComponent(driverId)}/verification`,
    "/admin/verifications/pending",
  ]);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  const onDecided = (id: string) => setDoneIds((ids) => [...ids, id]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [review, queue] = state.data;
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
  return (
    <Panel
      title={`Verification · ${driverName}`}
      sub={`${review.driver_number} · ${label(review.onboarding_status)} · ${label(review.account_status)}`}
      action={
        <div className="flex items-center gap-2">
          {review.account_status === "ACTIVE" ? (
            <Button
              onClick={() => suspendDriverDialog(actions, driverId, driverName)}
            >
              Suspend driver
            </Button>
          ) : review.account_status === "SUSPENDED" ? (
            <Button
              primary
              onClick={() =>
                reinstateDriverDialog(actions, driverId, driverName)
              }
            >
              Reinstate driver
            </Button>
          ) : null}
          <Button onClick={onClose}>Close</Button>
        </div>
      }
    >
      <p className="muted">
        Document images open in a new tab through short-lived links. Reopen the
        review if a link has expired.
      </p>
      <h3>Documents</h3>
      {groups.length === 0 && <p className="muted">No documents submitted.</p>}
      {groups.map((group) => (
        <section key={group.key} className="docs-group">
          <h4>
            {group.title}
            {group.sub && <small> · {group.sub}</small>}
          </h4>
          <Table
            heads={["Document", "Reference", "Expiry", "Images", "Status"]}
            rows={group.documents.map((doc) => [
              label(doc.document_type),
              doc.identifier_masked || "—",
              doc.expiry_date || "—",
              <DocumentImages key={`${doc.id}-img`} doc={doc} />,
              <Badge key={doc.id}>{label(doc.verification_status)}</Badge>,
            ])}
            empty="No documents submitted."
          />
        </section>
      ))}
      <h3>Bank accounts</h3>
      <Table
        heads={["Holder", "Account", "Status"]}
        rows={review.bank_accounts.map((bank) => [
          bank.holder_name,
          `•• ${bank.account_number_last4}`,
          <Badge key={bank.id}>{label(bank.verification_status)}</Badge>,
        ])}
        empty="No bank account submitted."
      />
      <h3>Vehicles</h3>
      <Table
        heads={[
          "Vehicle",
          "Registration",
          "Vehicle status",
          "Assignment",
          "Action",
        ]}
        rows={review.vehicles.map((vehicle) => [
          <div key="details">
            {[
              vehicle.make,
              vehicle.model,
              vehicle.fuel_type && label(vehicle.fuel_type),
            ]
              .filter(Boolean)
              .join(" · ") || "—"}
            {vehicle.missing_details?.length ? (
              <>
                {" "}
                <Badge>Details missing</Badge>
              </>
            ) : null}
            <div>
              <TextButton
                onClick={() => vehicleDetailsDialog(actions, vehicle)}
              >
                {vehicle.missing_details?.length
                  ? "Fill details"
                  : "Edit details"}
              </TextButton>
            </div>
          </div>,
          vehicle.registration_number,
          label(vehicle.status),
          label(vehicle.assignment_status),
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
        heads={["Type", "Subject", "Requested", "Decision"]}
        rows={pending.map((item) => [
          label(item.verification_type),
          label(item.subject),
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
      <h3>Onboarding</h3>
      <p className="muted">
        {submitted
          ? "This application is awaiting review."
          : decided
            ? `This application is ${label(review.onboarding_status)}.`
            : `This application is ${label(review.onboarding_status)}. The driver must submit it before an onboarding decision can be made.`}
      </p>
      {review.eligibility.reasons.length > 0 && (
        <p className="muted">
          Current eligibility reasons:{" "}
          {review.eligibility.reasons.map(label).join(", ")}. The backend will
          check eligibility again when approving.
        </p>
      )}
      {decided ? null : (
        <div className="actions">
          <Button
            primary
            disabled={!submitted}
            onClick={() =>
              onboardingDecision(actions, driverId, driverName, "approve")
            }
          >
            Approve onboarding
          </Button>
          <Button
            disabled={!submitted}
            onClick={() =>
              onboardingDecision(actions, driverId, driverName, "reject")
            }
          >
            Reject onboarding
          </Button>
        </div>
      )}
    </Panel>
  );
}
