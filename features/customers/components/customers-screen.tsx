"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import {
  api,
  dateTime,
  label,
  number,
  phoneOf,
  query,
  rupees,
  useApi,
  type Actions,
  type Page,
  type Row,
} from "@/lib/cms/client";
import { clearOpenedRecord, useOpenedRecord } from "@/lib/cms/open-record";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { CustomerSidePanel, type Customer } from "./customer-side-panel";
import {
  createBusinessAccountDialog,
  editBusinessAccountDialog,
  triageWebEnquiryDialog,
} from "./customer-dialogs";

const segments = [
  { name: "All", type: "" },
  { name: "B2C", type: "INDIVIDUAL" },
  { name: "B2B", type: "BUSINESS" },
] as const;
const tabs = ["All customers", "B2B accounts", "Web enquiries"] as const;
type Tab = (typeof tabs)[number];
const openEnquiry = ["NEW", "ASSIGNED", "FOLLOW_UP"];

export function CustomersScreen({ period, actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("All customers");
  // A search pick always lands on the main list.
  const searched = useOpenedRecord<Customer>("customer");
  const shownTab: Tab = searched ? "All customers" : tab;
  const enquiries = useApi<[Page<Row>]>(["/admin/web-enquiries?limit=50"]);
  const openCount = enquiries.data?.[0].items.filter((e) =>
    openEnquiry.includes(String(e.status)),
  ).length;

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
                setTab(t);
              }}
            >
              {t}
              {t === "Web enquiries" && openCount ? ` (${openCount})` : ""}
            </button>
          ))}
        </div>
      </div>

      {shownTab === "All customers" && (
        <AllCustomers period={period} actions={actions} />
      )}
      {shownTab === "B2B accounts" && <BusinessAccounts actions={actions} />}
      {shownTab === "Web enquiries" && (
        <Enquiries
          actions={actions}
          rows={enquiries.data?.[0].items}
          error={enquiries.error}
        />
      )}
    </div>
  );
}

function AllCustomers({ period, actions }: ScreenProps) {
  const [segment, setSegment] = useState(0);
  const [search, setSearch] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // A record picked in global search: shown until another row is picked.
  const opened = useOpenedRecord<Customer>("customer");
  const pick = (id: string) => {
    clearOpenedRecord();
    setSelectedId(id);
  };
  const cursor = cursors.at(-1) || "";
  const list = useApi<[Page<Customer>]>([
    `/admin/customers?${query(period, { customer_type: segments[segment].type, q: search, cursor, limit: "12" })}`,
  ]);
  // Segment counts: one tiny page per segment, read for its total.
  const counts = useApi<[Page<Customer>, Page<Customer>, Page<Customer>]>(
    segments.map(
      (s) =>
        `/admin/customers?${query(period, { customer_type: s.type, q: search, limit: "1" })}`,
    ),
  );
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
          <input
            aria-label="Search customers"
            placeholder="Search name, phone, email or customer number"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursors([""]);
            }}
          />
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
                        <span
                          className={
                            "order-pill " +
                            (c.status === "ACTIVE" ? "good" : "bad")
                          }
                        >
                          {label(c.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="drivers-hint">
              Orders and spend cover the selected period.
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

function BusinessAccounts({ actions }: { actions: Actions }) {
  const list = useApi<[Page<Row>]>(["/admin/business-accounts?limit=50"]);
  const rows = list.data?.[0];
  return (
    <DashCard
      title="Business accounts"
      sub="Companies with a commercial profile. Billing terms are information only for now."
      action={
        <button
          type="button"
          className="button primary drivers-small"
          onClick={() => createBusinessAccountDialog(actions)}
        >
          <Plus size={13} aria-hidden="true" /> Add account
        </button>
      }
    >
      {!rows ? (
        <LoadState error={list.error} retry={actions.refresh} />
      ) : rows.items.length === 0 ? (
        <p className="dash-empty orders-empty">No business accounts yet.</p>
      ) : (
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
                <tr key={String(a.id)}>
                  <td>
                    <strong>{String(a.display_name)}</strong>
                    <small>{String(a.customer_number)}</small>
                  </td>
                  <td>
                    <code className="customers-code">
                      {String(a.account_code)}
                    </code>
                  </td>
                  <td>
                    {terms(String(a.payment_terms))}
                    {a.gstin ? <small>GSTIN {String(a.gstin)}</small> : null}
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
                        "order-pill " + (a.status === "ACTIVE" ? "good" : "")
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
                        onClick={() => editBusinessAccountDialog(actions, a)}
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
      )}
    </DashCard>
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

function Enquiries({
  actions,
  rows,
  error,
}: {
  actions: Actions;
  rows: Row[] | undefined;
  error: string | null;
}) {
  const [busy, setBusy] = useState("");
  const setStatus = async (enquiry: Row, status: string) => {
    setBusy(`${enquiry.id}:${status}`);
    try {
      await api(`/admin/web-enquiries/${enquiry.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          reason: `Marked ${label(status).toLowerCase()} from Customers`,
        }),
      });
      actions.refresh();
      actions.notify(`${enquiry.contact_name} marked ${label(status)}.`);
    } catch (e) {
      actions.notify(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setBusy("");
    }
  };

  return (
    <DashCard
      title="Web enquiries"
      sub="Contact requests from the website, newest first."
    >
      {!rows ? (
        <LoadState error={error} retry={actions.refresh} />
      ) : rows.length === 0 ? (
        <p className="dash-empty orders-empty">No enquiries yet.</p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Contact</th>
                <th>Reason</th>
                <th>Received</th>
                <th>Status</th>
                <th>Change status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={String(e.id)}>
                  <td>
                    <strong>{String(e.contact_name)}</strong>
                    <small>
                      {[e.company_name, e.email || phoneOf(e)]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </td>
                  <td className="customers-message">
                    {label(e.reason_code)}
                    {e.message ? <small>{String(e.message)}</small> : null}
                  </td>
                  <td className="orders-date">{dateTime(e.received_at)}</td>
                  <td>
                    <span
                      className={
                        "order-pill " + (enquiryTone[String(e.status)] ?? "")
                      }
                    >
                      {label(e.status)}
                    </span>
                  </td>
                  <td>
                    <div className="drivers-row-actions customers-status">
                      {["ASSIGNED", "RESOLVED", "SPAM"].map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="dash-button"
                          disabled={busy !== "" || e.status === s}
                          onClick={() => setStatus(e, s)}
                        >
                          {busy === `${e.id}:${s}` ? "…" : label(s)}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => triageWebEnquiryDialog(actions, e)}
                      >
                        Note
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
