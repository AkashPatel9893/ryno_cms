"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  dateTime,
  label,
  number,
  phoneOf,
  post,
  query,
  useApi,
  type Actions,
  type Aggregate,
  type Page,
  type Row,
} from "@/lib/cms/client";
import { clearOpenedRecord, useOpenedRecord } from "@/lib/cms/open-record";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard, KpiRow } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { onboardingDecision, type PendingDriver } from "./driver-verification";
import { DriverSidePanel } from "./driver-side-panel";
import { ExpiringDocuments } from "./expiring-documents";
import {
  AvailabilityPill,
  KycPill,
  driverName,
  type Driver,
} from "./driver-pills";

/** Each chip is one backend filter: realtime availability, or the account status for Suspended. */
const chips = [
  { name: "All", params: {} },
  { name: "Online", params: { availability: "AVAILABLE" } },
  { name: "On delivery", params: { availability: "ASSIGNED" } },
  { name: "Offline", params: { availability: "OFFLINE" } },
  { name: "Suspended", params: { account_status: "SUSPENDED" } },
] as const;
const tabs = [
  "All drivers",
  "Applications",
  "Expiring documents",
  "Invitations",
] as const;
type Tab = (typeof tabs)[number];

export function DriversScreen({ period, actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("All drivers");
  // A search pick always lands on the main list.
  const searched = useOpenedRecord<Driver>("driver");
  const shownTab: Tab = searched ? "All drivers" : tab;
  const applications = useApi<[PendingDriver[]]>([
    "/admin/onboarding/pending?limit=100",
  ]);
  const waiting = applications.data?.[0].length;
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
  >([`/admin/partners/summary?${query(period)}`]);
  const s = summary.data?.[0].data;
  const n = (v: number | null | undefined) =>
    s ? (v == null ? "—" : number(v)) : "…";

  return (
    <div className="orders">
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
            note: s ? `${n(s.on_delivery_riders)} on a delivery` : "Right now",
          },
          {
            label: "Suspended",
            value: n(s?.suspended_riders),
            note: s ? `${number(s.blocked_riders)} blocked` : "Right now",
          },
        ]}
      />
      <div className="orders-tabs">
        <div role="tablist" aria-label="Drivers views">
          {tabs.map((t) => (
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
            </button>
          ))}
        </div>
      </div>

      {shownTab === "All drivers" && (
        <AllDrivers period={period} actions={actions} />
      )}
      {shownTab === "Applications" && (
        <Applications
          actions={actions}
          rows={applications.data?.[0]}
          error={applications.error}
        />
      )}
      {shownTab === "Expiring documents" && (
        <ExpiringDocuments actions={actions} />
      )}
      {shownTab === "Invitations" && <Invitations actions={actions} />}
    </div>
  );
}

function AllDrivers({ period, actions }: ScreenProps) {
  const [chip, setChip] = useState(0);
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
  const list = useApi<[Page<Driver>]>([
    `/admin/drivers?${query(period, { ...chips[chip].params, q: search, cursor, limit: "12" })}`,
  ]);
  const rows = list.data?.[0];
  const current =
    opened ??
    rows?.items.find((d) => d.id === selectedId) ??
    rows?.items[0] ??
    null;

  return (
    <div className="orders-body">
      <section className="dash-card orders-list">
        {opened && (
          <p className="drivers-hint">
            Showing{" "}
            {[opened.first_name, opened.last_name].filter(Boolean).join(" ")}.{" "}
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
            {chips.map((c, i) => (
              <button
                key={c.name}
                type="button"
                aria-pressed={chip === i}
                className={chip === i ? "active" : ""}
                onClick={() => {
                  setChip(i);
                  setCursors([""]);
                }}
              >
                {c.name}
              </button>
            ))}
          </div>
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
                        <small>{d.driver_number}</small>
                      </td>
                      <td className="orders-num">{phoneOf(d)}</td>
                      <td className="orders-nowrap">
                        {d.current_vehicle?.name ?? "—"}
                      </td>
                      <td>
                        <KycPill status={d.compliance_status} />
                      </td>
                      <td>
                        <AvailabilityPill driver={d} />
                      </td>
                      <td className="orders-num">
                        {d.rating == null ? "—" : Number(d.rating).toFixed(1)}
                      </td>
                      <td className="orders-num">
                        {number(d.period_delivered_count)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="drivers-hint">
              Trips are deliveries completed in the selected period.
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
                    {a.digilocker_status && (
                      <small>
                        DigiLocker:{" "}
                        {a.digilocker_status === "NOT_TRIED"
                          ? "not tried"
                          : label(a.digilocker_status).toLowerCase()}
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

function Invitations({ actions }: { actions: Actions }) {
  const list = useApi<[Page<Row>]>(["/admin/driver-invitations?limit=50"]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const digits = phone.replace(/\D/g, "");
  const valid = name.trim().length > 0 && digits.length === 10;
  const rows = list.data?.[0];
  const pending = rows?.items.filter((r) => r.status === "PENDING") ?? [];
  const joined = rows?.items.filter((r) => r.status === "JOINED") ?? [];
  const cancelled = rows?.items.filter((r) => r.status === "CANCELLED") ?? [];

  return (
    <div className="drivers-invite">
      <DashCard
        title="Invite a driver"
        sub="Records the invitation. No SMS is sent yet."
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
              });
              setName("");
              setPhone("");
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
              inputMode="numeric"
              placeholder="10-digit mobile"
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
        title="Pending invitations"
        sub={
          rows
            ? `${pending.length} pending · ${joined.length} joined${cancelled.length ? ` · ${cancelled.length} cancelled` : ""}`
            : ""
        }
      >
        {!rows ? (
          <LoadState error={list.error} retry={actions.refresh} />
        ) : rows.items.length === 0 ? (
          <p className="dash-empty">No invitations yet.</p>
        ) : (
          <ul className="drivers-invite-list">
            {[...pending, ...joined, ...cancelled].map((r) => (
              <li key={String(r.id)}>
                <div>
                  <strong>{String(r.name)}</strong>
                  <small>
                    {phoneOf(r)} · sent {dateTime(r.created_at)}
                  </small>
                </div>
                <span className="drivers-row-actions">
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
                  {r.status === "PENDING" && (
                    <button
                      type="button"
                      className="dash-button"
                      onClick={() =>
                        actions.dialog({
                          title: `Cancel invitation · ${String(r.name)}`,
                          fields: [
                            { name: "reason", label: "Reason", required: true },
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
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DashCard>
    </div>
  );
}
