"use client";
import { useEffect, useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";
import {
  AccessDenied,
  api,
  dateTime,
  exportData,
  label,
  number,
  phoneOf,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Actions,
  type Page,
} from "@/lib/cms/client";
import { clearOpenedRecord, useOpenedRecord } from "@/lib/cms/open-record";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import {
  BookingBlocksTab,
  type BookingBlockReviewItem,
} from "./booking-blocks-tab";
import { CustomerSidePanel, type Customer } from "./customer-side-panel";
import {
  BusinessAccountDetailModal,
  CreateBusinessAccountModal,
  editBusinessAccountDialog,
  triageWebEnquiryDialog,
  WebEnquiryDetailModal,
  type BusinessAccountItem,
  type StaffOption,
  type WebEnquiryItem,
} from "./customer-dialogs";

const segments = [
  { name: "All", type: "" },
  { name: "B2C", type: "INDIVIDUAL" },
  { name: "B2B", type: "BUSINESS" },
] as const;

const customerStatuses = [
  { value: "", label: "All statuses" },
  { value: "ACTIVE", label: "Active" },
  { value: "SUSPENDED", label: "Suspended" },
  { value: "BLOCKED", label: "Blocked" },
] as const;

const tabs = [
  "All customers",
  "Booking blocks",
  "B2B accounts",
  "Web enquiries",
] as const;
type Tab = (typeof tabs)[number];
const openEnquiry = ["NEW", "ASSIGNED", "FOLLOW_UP"];

export function CustomersScreen({ period, actions }: ScreenProps) {
  const { can, loaded } = useWorkspace();
  const canCustomers = loaded && can("customers.manage");
  const canReviewBlocks = loaded && can("customers.review");
  const canPartners = loaded && can("partners.manage");
  const canSupport = loaded && can("support.manage");

  const defaultTab: Tab = canCustomers
    ? "All customers"
    : canReviewBlocks
      ? "Booking blocks"
      : canPartners
        ? "B2B accounts"
        : "Web enquiries";
  const [selectedTab, setSelectedTab] = useState<Tab | null>(null);
  // A search pick always lands on the main list.
  const searched = useOpenedRecord<Customer>("customer");
  const shownTab: Tab = searched
    ? "All customers"
    : (selectedTab ?? defaultTab);

  // Strictly gate badge requests on their own permissions so narrow roles never hit 403.
  const blocksBadge = useApi<[Page<BookingBlockReviewItem>]>(
    ["/admin/customers/booking-blocks?status=PENDING_REVIEW&limit=1"],
    canReviewBlocks,
  );
  const pendingBlocksCount = blocksBadge.data?.[0]?.total_count ?? 0;

  const enquiryBadge = useApi<[Page<WebEnquiryItem>]>(
    ["/admin/web-enquiries?limit=50"],
    canSupport,
  );
  const openCount = enquiryBadge.data?.[0].items.filter((e) =>
    openEnquiry.includes(e.status),
  ).length;

  if (
    loaded &&
    !canCustomers &&
    !canReviewBlocks &&
    !canPartners &&
    !canSupport
  ) {
    return (
      <AccessDenied
        sectionLabel="Customers"
        requiredPerms={[
          "customers.manage",
          "customers.review",
          "partners.manage",
          "support.manage",
        ]}
      />
    );
  }

  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Customer views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={shownTab === t}
              className={shownTab === t ? "active" : ""}
              onClick={() => {
                clearOpenedRecord();
                setSelectedTab(t);
              }}
            >
              {t}
              {t === "Booking blocks" &&
              canReviewBlocks &&
              pendingBlocksCount > 0
                ? ` (${pendingBlocksCount})`
                : ""}
              {t === "Web enquiries" && canSupport && openCount
                ? ` (${openCount})`
                : ""}
            </button>
          ))}
        </div>
      </div>

      {shownTab === "All customers" && (
        <AllCustomers
          period={period}
          actions={actions}
          allowed={canCustomers}
          loaded={loaded}
        />
      )}
      {shownTab === "Booking blocks" && (
        <BookingBlocksTab
          actions={actions}
          allowed={canReviewBlocks}
          loaded={loaded}
        />
      )}
      {shownTab === "B2B accounts" && (
        <BusinessAccounts
          actions={actions}
          allowed={canPartners}
          loaded={loaded}
        />
      )}
      {shownTab === "Web enquiries" && (
        <Enquiries actions={actions} allowed={canSupport} loaded={loaded} />
      )}
    </div>
  );
}

function AllCustomers({
  period,
  actions,
  allowed,
  loaded,
}: ScreenProps & { allowed: boolean; loaded: boolean }) {
  const { activeMarket, can } = useWorkspace();
  const canExport = loaded && can("data.export");
  const [segment, setSegment] = useState(0);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  // A record picked in global search: shown until another row is picked.
  const opened = useOpenedRecord<Customer>("customer");
  const pick = (id: string) => {
    clearOpenedRecord();
    setSelectedId(id);
  };
  const cursor = cursors.at(-1) || "";
  const marketId = activeMarket?.id;

  const list = useApi<[Page<Customer>]>(
    [
      `/admin/customers?${scopeQuery(period, marketId, {
        customer_type: segments[segment].type,
        status,
        q,
        cursor,
        limit: "12",
      })}`,
    ],
    allowed,
  );
  // Segment counts: one tiny page per segment, read for its total.
  const counts = useApi<[Page<Customer>, Page<Customer>, Page<Customer>]>(
    segments.map(
      (s) =>
        `/admin/customers?${scopeQuery(period, marketId, {
          customer_type: s.type,
          status,
          q,
          limit: "1",
        })}`,
    ),
    allowed,
  );

  if (!loaded) return <LoadState error={null} retry={actions.refresh} />;
  if (!allowed) {
    return (
      <DashCard
        title="Customers"
        sub="Requires the customers.manage permission."
      >
        <p className="dash-empty orders-empty">
          Ask a super admin for <code>customers.manage</code> to view the
          customer registry.
        </p>
      </DashCard>
    );
  }

  const rows = list.data?.[0];
  const current =
    opened ??
    rows?.items.find((c) => c.id === selectedId) ??
    rows?.items[0] ??
    null;

  return (
    <div className="orders-body">
      <section className="dash-card orders-list">
        {opened && (
          <p className="drivers-hint">
            Showing {opened.display_name}.{" "}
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
          <div className="dash-segmented" role="group" aria-label="Segment">
            {segments.map((s, i) => (
              <button
                key={s.name}
                type="button"
                aria-pressed={segment === i}
                className={segment === i ? "active" : ""}
                onClick={() => {
                  setSegment(i);
                  setCursors([""]);
                }}
              >
                {s.name}
                {counts.data && ` (${number(counts.data[i].total_count)})`}
              </button>
            ))}
          </div>
          <select
            aria-label="Customer status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setCursors([""]);
            }}
          >
            {customerStatuses.map((st) => (
              <option key={st.value || "all"} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>
          <input
            aria-label="Search customers"
            placeholder="Search name, phone, email or customer number"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursors([""]);
            }}
          />
          {canExport && (
            <button
              type="button"
              className="dash-button live-refresh"
              disabled={exporting}
              onClick={async () => {
                setExporting(true);
                await attempt(actions, async () => {
                  const n = await exportData(
                    "customers",
                    period,
                    {
                      customer_type: segments[segment].type,
                      status,
                      q,
                    },
                    { marketId },
                  );
                  actions.notify(`${number(n)} customers exported.`);
                });
                setExporting(false);
              }}
            >
              <Download size={13} aria-hidden="true" />{" "}
              {exporting ? "Exporting…" : "Export CSV"}
            </button>
          )}
        </div>

        {!rows ? (
          <LoadState error={list.error} retry={actions.refresh} />
        ) : rows.items.length === 0 ? (
          <p className="dash-empty orders-empty">No customers match.</p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table orders-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th>Type</th>
                    <th>Orders</th>
                    <th>Spent</th>
                    <th>Joined</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.items.map((c) => (
                    <tr
                      key={c.id}
                      className={current?.id === c.id ? "selected" : ""}
                      aria-selected={current?.id === c.id}
                      tabIndex={0}
                      onClick={() => pick(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          pick(c.id);
                        }
                      }}
                    >
                      <td>
                        <strong className="orders-customer drivers-name">
                          {c.display_name}
                        </strong>
                        <small>{c.customer_number}</small>
                      </td>
                      <td className="orders-num">{phoneOf(c)}</td>
                      <td>
                        <span
                          className={
                            "orders-type " +
                            (c.customer_type === "BUSINESS" ? "b2b" : "b2c")
                          }
                        >
                          {c.customer_type === "BUSINESS" ? "B2B" : "B2C"}
                        </span>
                      </td>
                      <td className="orders-num">
                        {number(c.period_bookings_count)}
                      </td>
                      <td className="orders-num">
                        {c.period_fare_revenue == null
                          ? "—"
                          : rupees(c.period_fare_revenue)}
                      </td>
                      <td className="orders-date">
                        {new Date(c.created_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={
                              "order-pill " +
                              (c.status === "ACTIVE" ? "good" : "bad")
                            }
                          >
                            {label(c.status)}
                          </span>
                          {c.booking_blocked && (
                            <span className="order-pill bad">
                              Booking blocked
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="drivers-hint">
              Orders and spend cover the selected period
              {activeMarket ? ` in ${activeMarket.name}` : ""}.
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
        <CustomerSidePanel
          key={current.id}
          customer={current}
          period={period}
          actions={actions}
        />
      )}
    </div>
  );
}

function BusinessAccounts({
  actions,
  allowed,
  loaded,
}: {
  actions: Actions;
  allowed: boolean;
  loaded: boolean;
}) {
  const { can } = useWorkspace();
  const canExport = loaded && can("data.export");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const cursor = cursors.at(-1) || "";
  const params = new URLSearchParams({ limit: "25" });
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  if (cursor) params.set("cursor", cursor);

  const list = useApi<[Page<BusinessAccountItem>]>(
    [`/admin/business-accounts?${params}`],
    allowed,
  );

  if (!loaded) return <LoadState error={null} retry={actions.refresh} />;
  if (!allowed) {
    return (
      <DashCard
        title="Business accounts"
        sub="Requires the partners.manage permission."
      >
        <p className="dash-empty orders-empty">
          Ask a super admin for <code>partners.manage</code> to view or manage
          B2B commercial accounts.
        </p>
      </DashCard>
    );
  }

  const rows = list.data?.[0];

  return (
    <>
      <DashCard
        title="Business accounts"
        sub="Companies with a commercial profile. Billing terms are information only for now."
        action={
          <div className="drivers-row-actions">
            {canExport && (
              <button
                type="button"
                className="dash-button live-refresh"
                disabled={exporting}
                onClick={async () => {
                  setExporting(true);
                  await attempt(actions, async () => {
                    const n = await exportData("business_accounts", null, {
                      q,
                      status,
                    });
                    actions.notify(`${number(n)} business accounts exported.`);
                  });
                  setExporting(false);
                }}
              >
                <Download size={13} aria-hidden="true" />{" "}
                {exporting ? "Exporting…" : "Export CSV"}
              </button>
            )}
            <button
              type="button"
              className="button primary drivers-small"
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={13} aria-hidden="true" /> Add account
            </button>
          </div>
        }
      >
        <div className="drivers-filters">
          <input
            aria-label="Search business accounts"
            placeholder="Search company name or account code"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursors([""]);
            }}
          />
          <select
            aria-label="Business account status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setCursors([""]);
            }}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </div>

        {!rows ? (
          <LoadState error={list.error} retry={actions.refresh} />
        ) : rows.items.length === 0 ? (
          <p className="dash-empty orders-empty">
            {q || status
              ? "No business accounts match."
              : "No business accounts yet."}
          </p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Code</th>
                    <th>Billing</th>
                    <th>Credit</th>
                    <th>Status</th>
                    <th>Since</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.items.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.display_name}</strong>
                        <small>{a.customer_number}</small>
                      </td>
                      <td>
                        <code className="customers-code">{a.account_code}</code>
                      </td>
                      <td>
                        {terms(a.payment_terms)}
                        {a.gstin ? <small>GSTIN {a.gstin}</small> : null}
                      </td>
                      <td>
                        {a.credit_limit == null ? "—" : rupees(a.credit_limit)}
                        <small>
                          {a.credit_used == null
                            ? "Used: n/a until postpaid"
                            : `Used ${rupees(a.credit_used)}`}
                        </small>
                      </td>
                      <td>
                        <span
                          className={
                            "order-pill " +
                            (a.status === "ACTIVE" ? "good" : "")
                          }
                        >
                          {label(a.status)}
                        </span>
                      </td>
                      <td className="orders-date">{dateTime(a.created_at)}</td>
                      <td>
                        <div className="drivers-row-actions">
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => setDetailId(a.id)}
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() =>
                              editBusinessAccountDialog(actions, a)
                            }
                          >
                            Edit terms
                          </button>
                        </div>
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

      {createOpen && (
        <CreateBusinessAccountModal
          actions={actions}
          onClose={() => setCreateOpen(false)}
        />
      )}
      {detailId && (
        <BusinessAccountDetailModal
          accountId={detailId}
          actions={actions}
          onClose={() => setDetailId(null)}
        />
      )}
    </>
  );
}

function terms(value: string) {
  return value === "PREPAID"
    ? "Prepaid"
    : value === "NET_15"
      ? "Postpaid (15 days)"
      : value === "NET_30"
        ? "Postpaid (30 days)"
        : label(value);
}

const enquiryTone: Record<string, string> = {
  NEW: "wait",
  ASSIGNED: "live",
  FOLLOW_UP: "wait",
  RESOLVED: "good",
  SPAM: "",
};

const ENQUIRY_STATUSES = [
  "",
  "NEW",
  "ASSIGNED",
  "FOLLOW_UP",
  "RESOLVED",
  "SPAM",
] as const;

function Enquiries({
  actions,
  allowed,
  loaded,
}: {
  actions: Actions;
  allowed: boolean;
  loaded: boolean;
}) {
  const { user, can } = useWorkspace();
  const myId = user?.id ?? null;
  const canStaff = loaded && can("staff.manage");

  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [busy, setBusy] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const cursor = cursors.at(-1) || "";
  const params = new URLSearchParams({ limit: "25" });
  if (q) params.set("q", q);
  if (statusFilter) params.set("status", statusFilter);
  if (cursor) params.set("cursor", cursor);

  const list = useApi<[Page<WebEnquiryItem>]>(
    [`/admin/web-enquiries?${params}`],
    allowed,
  );
  const staffQuery = useApi<[Page<StaffOption>]>(
    ["/admin/staff?status=ACTIVE&limit=100"],
    allowed && canStaff,
  );
  const staffList = useMemo(
    () => staffQuery.data?.[0].items ?? [],
    [staffQuery.data],
  );
  const staffById = useMemo(
    () => new Map(staffList.map((s) => [s.id, s])),
    [staffList],
  );

  if (!loaded) return <LoadState error={null} retry={actions.refresh} />;
  if (!allowed) {
    return (
      <DashCard
        title="Web enquiries"
        sub="Requires the support.manage permission."
      >
        <p className="dash-empty orders-empty">
          Ask a super admin for <code>support.manage</code> to triage website
          enquiries.
        </p>
      </DashCard>
    );
  }

  const page = list.data?.[0] ?? null;

  const ownerLabel = (uid: string | null) => {
    if (!uid) return "Unassigned";
    if (uid === myId) return "You";
    const s = staffById.get(uid);
    return s?.name || s?.email || `Admin ${uid.slice(0, 8)}`;
  };

  const setStatus = async (enquiry: WebEnquiryItem, nextStatus: string) => {
    setBusy(`${enquiry.id}:${nextStatus}`);
    try {
      await api(`/admin/web-enquiries/${enquiry.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          version: enquiry.version,
          reason: `Marked ${label(nextStatus).toLowerCase()} from Customers`,
        }),
      });
      actions.refresh();
      actions.notify(`${enquiry.contact_name} marked ${label(nextStatus)}.`);
    } catch (e) {
      actions.notify(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <DashCard
        title="Web enquiries"
        sub="Contact requests from the website, newest first."
      >
        <div className="drivers-filters">
          <input
            aria-label="Search web enquiries"
            placeholder="Search contact name, email, or phone digits"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursors([""]);
            }}
          />
          <div className="dash-segmented" role="group" aria-label="Status">
            {ENQUIRY_STATUSES.map((s) => (
              <button
                key={s || "all"}
                type="button"
                aria-pressed={statusFilter === s}
                className={statusFilter === s ? "active" : ""}
                onClick={() => {
                  setStatusFilter(s);
                  setCursors([""]);
                }}
              >
                {s ? label(s) : "All"}
              </button>
            ))}
          </div>
        </div>

        {!page ? (
          <LoadState error={list.error} retry={actions.refresh} />
        ) : page.items.length === 0 ? (
          <p className="dash-empty orders-empty">
            {q || statusFilter ? "No enquiries match." : "No enquiries yet."}
          </p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Contact</th>
                    <th>Reason & message</th>
                    <th>Triage</th>
                    <th>Received</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <strong>{e.contact_name}</strong>
                        <small>
                          {[e.email || phoneOf(e), label(e.source)]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </td>
                      <td className="customers-message">
                        {label(e.reason_code)}
                        {e.message ? <small>{e.message}</small> : null}
                      </td>
                      <td>
                        <span>{ownerLabel(e.owner_user_id)}</span>
                        {e.follow_up_at && (
                          <small>Follow-up: {dateTime(e.follow_up_at)}</small>
                        )}
                        {e.note && <small>Note: {e.note}</small>}
                      </td>
                      <td className="orders-date">{dateTime(e.received_at)}</td>
                      <td>
                        <span
                          className={
                            "order-pill " + (enquiryTone[e.status] ?? "")
                          }
                        >
                          {label(e.status)}
                        </span>
                      </td>
                      <td>
                        <div className="drivers-row-actions customers-status">
                          {["ASSIGNED", "FOLLOW_UP", "RESOLVED", "SPAM"].map(
                            (s) => (
                              <button
                                key={s}
                                type="button"
                                className="dash-button"
                                disabled={busy !== "" || e.status === s}
                                onClick={() => void setStatus(e, s)}
                              >
                                {busy === `${e.id}:${s}` ? "…" : label(s)}
                              </button>
                            ),
                          )}
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() =>
                              triageWebEnquiryDialog(actions, e, {
                                staff: staffList,
                                myId,
                              })
                            }
                          >
                            Triage
                          </button>
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => setDetailId(e.id)}
                          >
                            Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager
              count={page.total_count}
              cursor={cursor}
              next={page.next_cursor}
              onNext={(next) => setCursors([...cursors, next])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </DashCard>

      {detailId && (
        <WebEnquiryDetailModal
          enquiryId={detailId}
          staffById={staffById}
          myId={myId}
          actions={actions}
          onClose={() => setDetailId(null)}
        />
      )}
    </>
  );
}
