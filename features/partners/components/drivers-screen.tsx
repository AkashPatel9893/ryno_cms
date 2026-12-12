"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AccessDenied,
  dateTime,
  label,
  number,
  phoneOf,
  post,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Actions,
  type Aggregate,
  type Page,
} from "@/lib/cms/client";
import { clearOpenedRecord, useOpenedRecord } from "@/lib/cms/open-record";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard, KpiRow } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import {
  correctExpiry,
  hasExpiry,
  onboardingDecision,
  reviewDecision,
  type PendingDriver,
  type Verification,
} from "./driver-verification";
import { DriverSidePanel } from "./driver-side-panel";
import { ExpiringDocuments } from "./expiring-documents";
import {
  AvailabilityPill,
  KycPill,
  driverName,
  formatDriverRating,
  type Driver,
} from "./driver-pills";

type Tab =
  | "All drivers"
  | "Applications"
  | "Pending checks"
  | "Expiring documents"
  | "Invitations";

const ACCOUNT_STATUSES = [
  "ACTIVE",
  "ONBOARDING",
  "UNDER_REVIEW",
  "SUSPENDED",
  "BLOCKED",
  "REJECTED",
] as const;

const ONBOARDING_STATUSES = [
  "REGISTRATION_STARTED",
  "IN_PROGRESS",
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
] as const;

const COMPLIANCE_STATUSES = [
  "VALID",
  "PENDING",
  "MANUAL_REVIEW",
  "EXPIRED",
  "INVALID",
] as const;

const AVAILABILITY_CHIPS = [
  { name: "All", availability: "", suspendedOnly: false },
  { name: "Online", availability: "AVAILABLE", suspendedOnly: false },
  { name: "On delivery", availability: "ASSIGNED", suspendedOnly: false },
  { name: "Offline", availability: "OFFLINE", suspendedOnly: false },
  { name: "Suspended", availability: "", suspendedOnly: true },
] as const;

const CHECK_STATUS_TONE: Record<string, string> = {
  VERIFIED: "good",
  MANUAL_REVIEW: "wait",
  PROVIDER_UNAVAILABLE: "wait",
  PENDING: "wait",
  FAILED: "bad",
  MISMATCH: "bad",
  INVALID_INPUT: "bad",
  DOCUMENT_NOT_FOUND: "bad",
  EXPIRED: "bad",
  REJECTED: "bad",
};

type DriverInvitation = {
  id: string;
  name: string;
  phone_masked: string;
  phone_full?: string | null;
  market_id: string;
  status: "PENDING" | "JOINED" | "CANCELLED" | string;
  notice?: string;
  invited_by_user_id: string;
  created_at: string;
  cancelled_at: string | null;
};

/** Normalizes Indian mobile inputs (+91..., 91..., 0..., spaces/hyphens) down to 10 digits. */
function normalizeIndianPhoneDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

export function DriversScreen({ period, actions }: ScreenProps) {
  const { loaded, can, activeMarket } = useWorkspace();
  const canPartnersSummary = loaded && can("partners.manage");
  const canManageDrivers = loaded && can("drivers.manage");
  const canReviewKyc = loaded && can("kyc.review");

  const allowedTabs: Tab[] = [
    ...(canManageDrivers ? (["All drivers"] as Tab[]) : []),
    ...(canReviewKyc
      ? (["Applications", "Pending checks", "Expiring documents"] as Tab[])
      : []),
    ...(canManageDrivers ? (["Invitations"] as Tab[]) : []),
  ];

  const [tab, setTab] = useState<Tab | null>(null);
  // A search pick always lands on the main list when the admin can manage drivers.
  const searched = useOpenedRecord<Driver>("driver");
  const shownTab: Tab | null =
    searched && canManageDrivers
      ? "All drivers"
      : tab && allowedTabs.includes(tab)
        ? tab
        : (allowedTabs[0] ?? null);

  // Cache keys match components/cms/nav-counts.ts (no unbacked ?limit=100).
  const applications = useApi<[PendingDriver[]]>(
    ["/admin/onboarding/pending"],
    canReviewKyc,
  );
  const pendingChecks = useApi<[Verification[]]>(
    ["/admin/verifications/pending"],
    canReviewKyc,
  );
  const waiting = applications.data?.[0].length;
  const checksWaiting = pendingChecks.data?.[0].length;

  const summary = useApi<
    [
      Aggregate<{
        registered_riders: number;
        approved_riders: number;
        suspended_riders: number;
        blocked_riders: number;
        online_riders: number | null;
        on_delivery_riders: number | null;
      }>,
    ]
  >(
    [`/admin/partners/summary?${scopeQuery(period, activeMarket?.id)}`],
    canPartnersSummary,
  );
  const s = summary.data?.[0].data;
  const n = (v: number | null | undefined) =>
    s ? (v == null ? "—" : number(v)) : "…";

  if (loaded && allowedTabs.length === 0 && !canPartnersSummary) {
    return (
      <AccessDenied
        sectionLabel="Drivers & KYC"
        requiredPerms={["drivers.manage", "kyc.review", "partners.manage"]}
      />
    );
  }

  return (
    <div className="orders">
      {canPartnersSummary && (
        <KpiRow
          items={[
            {
              label: "Riders",
              value: n(s?.registered_riders),
              note: s ? `${number(s.approved_riders)} approved` : "Registered",
            },
            {
              label: "Online now",
              value: n(s?.online_riders),
              note: s
                ? `${n(s.on_delivery_riders)} on a delivery`
                : "Right now",
            },
            {
              label: "Suspended",
              value: n(s?.suspended_riders),
              note: s ? `${number(s.blocked_riders)} blocked` : "Right now",
            },
          ]}
        />
      )}

      {allowedTabs.length > 0 && (
        <div className="orders-tabs">
          <div role="tablist" aria-label="Drivers views">
            {allowedTabs.map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={shownTab === t}
                className={shownTab === t ? "active" : ""}
                onClick={() => {
                  clearOpenedRecord();
                  setTab(t);
                }}
              >
                {t}
                {t === "Applications" && waiting ? ` (${waiting})` : ""}
                {t === "Pending checks" && checksWaiting
                  ? ` (${checksWaiting})`
                  : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {shownTab === "All drivers" && canManageDrivers && (
        <AllDrivers period={period} actions={actions} />
      )}
      {shownTab === "Applications" && canReviewKyc && (
        <Applications
          actions={actions}
          rows={applications.data?.[0]}
          error={applications.error}
        />
      )}
      {shownTab === "Pending checks" && canReviewKyc && (
        <PendingChecks
          actions={actions}
          rows={pendingChecks.data?.[0]}
          error={pendingChecks.error}
        />
      )}
      {shownTab === "Expiring documents" && canReviewKyc && (
        <ExpiringDocuments actions={actions} />
      )}
      {shownTab === "Invitations" && canManageDrivers && (
        <Invitations actions={actions} />
      )}
    </div>
  );
}

function AllDrivers({ period, actions }: ScreenProps) {
  const { loaded, can, activeMarket } = useWorkspace();
  const canManageDrivers = loaded && can("drivers.manage");
  const canSeeMoney = loaded && can("payments.read");

  const [availability, setAvailability] = useState("");
  const [accountStatus, setAccountStatus] = useState("");
  const [onboardingStatus, setOnboardingStatus] = useState("");
  const [complianceStatus, setComplianceStatus] = useState("");
  const [search, setSearch] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // A record picked in global search: shown until another row is picked.
  const opened = useOpenedRecord<Driver>("driver");
  const pick = (id: string) => {
    clearOpenedRecord();
    setSelectedId(id);
  };
  const cursor = cursors.at(-1) || "";

  const list = useApi<[Page<Driver>]>(
    [
      `/admin/drivers?${scopeQuery(period, activeMarket?.id, {
        availability: availability || undefined,
        account_status: accountStatus || undefined,
        onboarding_status: onboardingStatus || undefined,
        compliance_status: complianceStatus || undefined,
        q: search || undefined,
        cursor: cursor || undefined,
        limit: "12",
      })}`,
    ],
    canManageDrivers,
  );
  const rows = list.data?.[0];
  const current =
    opened ??
    rows?.items.find((d) => d.id === selectedId) ??
    rows?.items[0] ??
    null;

  const hasFilters = Boolean(
    availability ||
    accountStatus ||
    onboardingStatus ||
    complianceStatus ||
    search,
  );
  const showFareCol =
    canSeeMoney ||
    Boolean(rows?.items.some((d) => d.period_fare_revenue != null));

  const activeChipIndex = AVAILABILITY_CHIPS.findIndex((c) =>
    c.suspendedOnly
      ? accountStatus === "SUSPENDED" && !availability
      : c.availability === availability && accountStatus !== "SUSPENDED",
  );

  return (
    <div className="orders-body">
      <section className="dash-card orders-list">
        {opened && (
          <p className="drivers-hint">
            Showing {driverName(opened)}.{" "}
            <button
              type="button"
              className="zones-link"
              onClick={clearOpenedRecord}
            >
              Back to the list
            </button>
          </p>
        )}
        <div className="drivers-filters">
          <input
            aria-label="Search drivers"
            placeholder="Search name, driver number or phone"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursors([""]);
            }}
          />
          <div className="dash-segmented" role="group" aria-label="Status">
            {AVAILABILITY_CHIPS.map((c, i) => (
              <button
                key={c.name}
                type="button"
                aria-pressed={activeChipIndex === i}
                className={activeChipIndex === i ? "active" : ""}
                onClick={() => {
                  if (c.suspendedOnly) {
                    setAvailability("");
                    setAccountStatus("SUSPENDED");
                  } else {
                    setAvailability(c.availability);
                    if (accountStatus === "SUSPENDED") setAccountStatus("");
                  }
                  setCursors([""]);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by account status"
            value={accountStatus}
            onChange={(e) => {
              setAccountStatus(e.target.value);
              setCursors([""]);
            }}
            className="h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">Account: All</option>
            {ACCOUNT_STATUSES.map((st) => (
              <option key={st} value={st}>
                Account: {label(st)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by onboarding status"
            value={onboardingStatus}
            onChange={(e) => {
              setOnboardingStatus(e.target.value);
              setCursors([""]);
            }}
            className="h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">Onboarding: All</option>
            {ONBOARDING_STATUSES.map((st) => (
              <option key={st} value={st}>
                Onboarding: {label(st)}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by compliance status"
            value={complianceStatus}
            onChange={(e) => {
              setComplianceStatus(e.target.value);
              setCursors([""]);
            }}
            className="h-9 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 text-xs text-[var(--ink)]"
          >
            <option value="">KYC: All</option>
            {COMPLIANCE_STATUSES.map((st) => (
              <option key={st} value={st}>
                KYC: {label(st)}
              </option>
            ))}
          </select>
          {hasFilters && (
            <button
              type="button"
              className="dash-button !py-1.5 !text-xs"
              onClick={() => {
                setAvailability("");
                setAccountStatus("");
                setOnboardingStatus("");
                setComplianceStatus("");
                setSearch("");
                setCursors([""]);
              }}
            >
              Clear filters
            </button>
          )}
        </div>

        {!rows ? (
          <LoadState error={list.error} retry={actions.refresh} />
        ) : rows.items.length === 0 ? (
          <p className="dash-empty orders-empty">No drivers match.</p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table orders-table">
                <thead>
                  <tr>
                    <th>Driver</th>
                    <th>Phone</th>
                    <th>Vehicle</th>
                    <th>KYC</th>
                    <th>Status</th>
                    <th>Rating</th>
                    <th>Trips</th>
                    {showFareCol && <th>Fare</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.items.map((d) => (
                    <tr
                      key={d.id}
                      className={current?.id === d.id ? "selected" : ""}
                      aria-selected={current?.id === d.id}
                      tabIndex={0}
                      onClick={() => pick(d.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick(d.id);
                        }
                      }}
                    >
                      <td>
                        <strong className="orders-customer drivers-name">
                          {driverName(d)}
                        </strong>
                        <small>
                          {d.driver_number}
                          {d.fleet_company?.name
                            ? ` · ${d.fleet_company.name}`
                            : ""}
                        </small>
                      </td>
                      <td className="orders-num">{phoneOf(d)}</td>
                      <td className="orders-nowrap">
                        <span>{d.current_vehicle?.name ?? "—"}</span>
                        {d.current_vehicle?.registration_number && (
                          <small className="block text-[var(--muted)]">
                            {d.current_vehicle.registration_number}
                          </small>
                        )}
                      </td>
                      <td>
                        <KycPill status={d.compliance_status} />
                      </td>
                      <td>
                        <AvailabilityPill driver={d} />
                      </td>
                      <td className="orders-num">
                        {formatDriverRating(d.rating, d.rating_count)}
                      </td>
                      <td className="orders-num">
                        {number(d.period_delivered_count)}
                      </td>
                      {showFareCol && (
                        <td className="orders-num">
                          {d.period_fare_revenue != null
                            ? rupees(d.period_fare_revenue, d.currency || "INR")
                            : "—"}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="drivers-hint">
              Trips{showFareCol ? " and fare revenue" : ""} reflect deliveries
              completed in the selected period
              {activeMarket ? ` · Market: ${activeMarket.name}` : ""}.
            </p>
            <Pager
              count={rows.total_count}
              cursor={cursor}
              next={rows.next_cursor}
              onNext={(next) => setCursors([...cursors, next])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </section>

      {current && (
        <DriverSidePanel key={current.id} driver={current} actions={actions} />
      )}
    </div>
  );
}

function Applications({
  actions,
  rows,
  error,
}: {
  actions: Actions;
  rows: PendingDriver[] | undefined;
  error: string | null;
}) {
  const router = useRouter();
  return (
    <DashCard
      title="Applications awaiting review"
      sub="Submitted onboarding applications, oldest first."
    >
      {!rows ? (
        <LoadState error={error} retry={actions.refresh} />
      ) : rows.length === 0 ? (
        <p className="dash-empty orders-empty">
          No applications waiting for review.
        </p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Applicant</th>
                <th>Vehicle</th>
                <th>Stage</th>
                <th>Submitted</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.driver_id}>
                  <td>
                    <strong>{a.name}</strong>
                    <small>{a.driver_number}</small>
                  </td>
                  <td>{a.vehicle_type?.name ?? "—"}</td>
                  <td>
                    <span className="order-pill wait">
                      {label(a.onboarding_status)}
                    </span>
                    {a.documents_required != null && (
                      <small>
                        {a.documents_uploaded ?? 0} of {a.documents_required}{" "}
                        documents
                      </small>
                    )}
                    {a.digilocker_status &&
                      a.digilocker_status !== "NOT_TRIED" && (
                        <small>
                          DigiLocker: {label(a.digilocker_status).toLowerCase()}
                        </small>
                      )}
                  </td>
                  <td className="orders-date">
                    {a.submitted_at ? dateTime(a.submitted_at) : "—"}
                  </td>
                  <td>
                    <div className="drivers-row-actions">
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() =>
                          router.push(
                            `/partners/drivers/${encodeURIComponent(a.driver_id)}/verification`,
                          )
                        }
                      >
                        Review documents
                      </button>
                      <button
                        type="button"
                        className="button primary drivers-small"
                        onClick={() =>
                          onboardingDecision(
                            actions,
                            a.driver_id,
                            a.name,
                            "approve",
                          )
                        }
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() =>
                          onboardingDecision(
                            actions,
                            a.driver_id,
                            a.name,
                            "reject",
                          )
                        }
                      >
                        Reject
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

function PendingChecks({
  actions,
  rows,
  error,
}: {
  actions: Actions;
  rows: Verification[] | undefined;
  error: string | null;
}) {
  const router = useRouter();
  const [subjectFilter, setSubjectFilter] = useState<
    "ALL" | "DRIVER" | "VEHICLE"
  >("ALL");
  const [decidedIds, setDecidedIds] = useState<string[]>([]);
  const onDecided = (id: string) => setDecidedIds((prev) => [...prev, id]);

  const filtered = rows?.filter(
    (c) =>
      !decidedIds.includes(c.verification_id) &&
      (subjectFilter === "ALL" || c.subject === subjectFilter),
  );

  return (
    <DashCard
      title="Pending verification checks"
      sub="Driver documents, vehicle documents and bank checks requiring manual KYC review."
      action={
        <div
          className="dash-segmented"
          role="group"
          aria-label="Filter by subject"
        >
          {(["ALL", "DRIVER", "VEHICLE"] as const).map((subj) => (
            <button
              key={subj}
              type="button"
              aria-pressed={subjectFilter === subj}
              className={subjectFilter === subj ? "active" : ""}
              onClick={() => setSubjectFilter(subj)}
            >
              {subj === "ALL" ? "All" : label(subj)}
            </button>
          ))}
        </div>
      }
    >
      {!filtered ? (
        <LoadState error={error} retry={actions.refresh} />
      ) : filtered.length === 0 ? (
        <p className="dash-empty orders-empty">
          No pending verification checks right now.
        </p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Subject</th>
                <th>Status</th>
                <th>Requested</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.verification_id}>
                  <td>
                    <strong>{label(c.verification_type)}</strong>
                  </td>
                  <td>
                    <span>{label(c.subject)}</span>
                    <small className="block font-mono text-[var(--muted)]">
                      {c.subject_id.slice(0, 8)}
                    </small>
                  </td>
                  <td>
                    <span
                      className={
                        "order-pill " + (CHECK_STATUS_TONE[c.status] ?? "wait")
                      }
                    >
                      {label(c.status)}
                    </span>
                  </td>
                  <td className="orders-date">{dateTime(c.requested_at)}</td>
                  <td>
                    <div className="drivers-row-actions">
                      {c.subject === "DRIVER" && (
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() =>
                            router.push(
                              `/partners/drivers/${encodeURIComponent(c.subject_id)}/verification`,
                            )
                          }
                        >
                          Review
                        </button>
                      )}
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
                        Resubmit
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

const INVITATION_STATUS_FILTERS = [
  "ALL",
  "PENDING",
  "JOINED",
  "CANCELLED",
] as const;

function Invitations({ actions }: { actions: Actions }) {
  const { loaded, can, activeMarket } = useWorkspace();
  const canManageDrivers = loaded && can("drivers.manage");

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<(typeof INVITATION_STATUS_FILTERS)[number]>("ALL");
  const [cursors, setCursors] = useState<string[]>([""]);

  const cursor = cursors.at(-1) || "";
  const params = new URLSearchParams({ limit: "25" });
  if (q.trim()) params.set("q", q.trim());
  if (statusFilter !== "ALL") params.set("status", statusFilter);
  if (cursor) params.set("cursor", cursor);

  const list = useApi<[Page<DriverInvitation>]>(
    [`/admin/driver-invitations?${params}`],
    canManageDrivers,
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const digits = normalizeIndianPhoneDigits(phone);
  const valid = name.trim().length > 0 && digits.length === 10;
  const rows = list.data?.[0];

  return (
    <div className="drivers-invite">
      <DashCard
        title="Invite a driver"
        sub={
          activeMarket
            ? `Records the invitation in ${activeMarket.name}. No SMS is sent yet.`
            : "Records the invitation. No SMS is sent yet."
        }
      >
        <form
          className="drivers-invite-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid) return;
            setBusy(true);
            setError("");
            try {
              await post("/admin/driver-invitations", {
                name: name.trim(),
                phone: `+91${digits}`,
                ...(activeMarket?.id ? { market_id: activeMarket.id } : {}),
              });
              setName("");
              setPhone("");
              setCursors([""]);
              actions.refresh();
              actions.notify("Invitation recorded.");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Invite failed.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            <span>Name</span>
            <input
              value={name}
              maxLength={160}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            <span>Phone (+91)</span>
            <input
              inputMode="tel"
              placeholder="10-digit mobile (or +91 / 0 prefix)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          {error && (
            <p className="order-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="button primary"
            disabled={busy || !valid}
          >
            {busy ? "Saving…" : "Record invitation"}
          </button>
        </form>
      </DashCard>

      <DashCard
        title="Driver invitations"
        sub={
          rows
            ? `${number(rows.total_count)} matching invitation${rows.total_count === 1 ? "" : "s"}`
            : ""
        }
      >
        <div className="drivers-filters mb-3">
          <input
            aria-label="Search invitations"
            placeholder="Search name or 4+ phone digits"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursors([""]);
            }}
          />
          <div
            className="dash-segmented"
            role="group"
            aria-label="Invitation status"
          >
            {INVITATION_STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                className={statusFilter === st ? "active" : ""}
                onClick={() => {
                  setStatusFilter(st);
                  setCursors([""]);
                }}
              >
                {st === "ALL" ? "All" : label(st)}
              </button>
            ))}
          </div>
        </div>

        {!rows ? (
          <LoadState error={list.error} retry={actions.refresh} />
        ) : rows.items.length === 0 ? (
          <p className="dash-empty">No matching invitations.</p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table orders-table">
                <thead>
                  <tr>
                    <th>Driver</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th>Invited</th>
                    <th>Cancelled</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {rows.items.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong>
                      </td>
                      <td className="orders-num">{phoneOf(r)}</td>
                      <td>
                        <span
                          className={
                            "order-pill " +
                            (r.status === "JOINED"
                              ? "good"
                              : r.status === "CANCELLED"
                                ? ""
                                : "wait")
                          }
                        >
                          {label(r.status)}
                        </span>
                      </td>
                      <td className="orders-date">{dateTime(r.created_at)}</td>
                      <td className="orders-date">
                        {r.cancelled_at ? dateTime(r.cancelled_at) : "—"}
                      </td>
                      <td>
                        {r.status === "PENDING" ? (
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() =>
                              actions.dialog({
                                title: `Cancel invitation · ${r.name}`,
                                fields: [
                                  {
                                    name: "reason",
                                    label: "Reason (at least 3 characters)",
                                    required: true,
                                  },
                                ],
                                submitLabel: "Cancel invitation",
                                submit: async (form) => {
                                  const reason = String(
                                    form.get("reason") || "",
                                  ).trim();
                                  if (reason.length < 3)
                                    throw new Error(
                                      "Give a reason (at least 3 characters).",
                                    );
                                  await post(
                                    `/admin/driver-invitations/${r.id}/cancel`,
                                    { reason },
                                  );
                                  actions.refresh();
                                  actions.notify("Invitation cancelled.");
                                },
                              })
                            }
                          >
                            Cancel
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              count={rows.total_count}
              cursor={cursor}
              next={rows.next_cursor}
              onNext={(next) => setCursors([...cursors, next])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </DashCard>
    </div>
  );
}
