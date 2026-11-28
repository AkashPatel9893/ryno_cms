"use client";
import { useState } from "react";
import { Download } from "lucide-react";
import {
  api,
  dateLabel,
  dateTime,
  exportData,
  label,
  number,
  post,
  query,
  rupees,
  useApi,
  type Actions,
  type Aggregate,
  type Period,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard, KpiRow, RankBars } from "@/components/cms/ops-ui";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import { PayoutsTab, ReconciliationTab } from "./payouts-tab";

type StatementRow = {
  measure: string;
  label: string;
  value: number | string | null;
  unit: "COUNT" | "MONEY";
  audit_basis: string;
};
type Statement = Aggregate<{
  reviewed_by: string | null;
  reviewed_at: string | null;
  rows: StatementRow[];
}>;
const tabs = [
  "Collections",
  "Statement",
  "Payouts",
  "Reconciliation",
  "Audit history",
] as const;
type Tab = (typeof tabs)[number];

export function PaymentsReportsScreen({ period, actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Collections");
  const state = useApi<[Statement]>([
    `/admin/reports/statement?${query(period)}`,
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [statement] = state.data;
  const value = (m: string) =>
    statement.data.rows.find((r) => r.measure === m)?.value ?? null;
  const money = (m: string) => {
    const v = value(m);
    return v == null ? "—" : rupees(v);
  };
  const online =
    Number(value("gateway_collections") ?? 0) +
    Number(value("wallet_funded_collections") ?? 0);

  return (
    <div className="orders">
      <KpiRow
        items={[
          {
            label: "Collected online",
            value: value("gateway_collections") == null ? "—" : rupees(online),
            note: "UPI and wallet, in the period",
          },
          {
            label: "Collected as cash",
            value: money("cash_collections"),
            note: "Pay-on-delivery, held by drivers until deposit",
          },
          {
            label: "Refunded",
            value: money("processed_refunds"),
            note: "Processed refunds in the period",
          },
          {
            label: "Gross fares",
            value: money("gross_fare_revenue"),
            note: "Delivered orders in the period",
          },
        ]}
      />

      <div className="orders-tabs">
        <div role="tablist" aria-label="Payments and reports views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="dash-button orders-export"
          onClick={() =>
            attempt(actions, async () => {
              await exportData("finance_statement", period);
              actions.notify("Statement exported.");
            })
          }
        >
          <Download size={14} aria-hidden="true" /> Export statement CSV
        </button>
      </div>

      {tab === "Collections" && <Collections value={value} period={period} />}
      {tab === "Statement" && (
        <StatementTab statement={statement} period={period} actions={actions} />
      )}
      {tab === "Payouts" && <PayoutsTab actions={actions} />}
      {tab === "Reconciliation" && (
        <ReconciliationTab period={period} actions={actions} />
      )}
      {tab === "Audit history" && <AuditHistory />}
    </div>
  );
}

function Collections({
  value,
  period,
}: {
  value: (m: string) => number | string | null;
  period: Period;
}) {
  const rows = [
    { label: "UPI / gateway", measure: "gateway_collections" },
    { label: "Customer wallet", measure: "wallet_funded_collections" },
    { label: "Cash on delivery", measure: "cash_collections" },
  ].map((r) => ({ label: r.label, value: Number(value(r.measure) ?? 0) }));
  const total = rows.reduce((n, r) => n + r.value, 0);
  return (
    <>
      <DashCard
        title="Money collected by method"
        sub={`${dateLabel(period)} · captured payments, before refunds`}
      >
        {value("gateway_collections") == null ? (
          <p className="dash-empty">
            Amounts need the payments.read permission.
          </p>
        ) : total === 0 ? (
          <p className="dash-empty">No money collected in this period.</p>
        ) : (
          <RankBars
            rows={rows.map((r) => ({
              label: r.label,
              value: r.value,
              display: rupees(r.value),
            }))}
          />
        )}
        <p className="drivers-hint">
          Total {rupees(total)}. Refunds of{" "}
          {rupees(value("processed_refunds") ?? 0)} are counted separately.
        </p>
      </DashCard>
    </>
  );
}

function StatementTab({
  statement,
  period,
  actions,
}: {
  statement: Statement;
  period: Period;
  actions: Actions;
}) {
  const reviewed = statement.data.reviewed_at;
  return (
    <DashCard
      title={`Operational statement · ${dateLabel(period)}`}
      sub={`Amounts in ${statement.currency}, ${statement.timezone} dates.`}
      action={
        <div className="zones-head-actions">
          <span className={"order-pill " + (reviewed ? "good" : "wait")}>
            {reviewed ? `Reviewed ${dateTime(reviewed)}` : "Not reviewed"}
          </span>
          <button
            type="button"
            className="button primary drivers-small"
            onClick={() => reviewDialog(actions, period)}
          >
            Record finance review
          </button>
        </div>
      }
    >
      <div className="orders-table-wrap">
        <table className="dash-table">
          <thead>
            <tr>
              <th>Line</th>
              <th>Value</th>
              <th>How it is calculated</th>
            </tr>
          </thead>
          <tbody>
            {statement.data.rows.map((r) => (
              <tr key={r.measure}>
                <td>{r.label}</td>
                <td className="orders-num">
                  <strong>
                    {r.value == null
                      ? "—"
                      : r.unit === "MONEY"
                        ? rupees(r.value)
                        : number(r.value)}
                  </strong>
                </td>
                <td className="drivers-hint">{r.audit_basis}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashCard>
  );
}

function reviewDialog(actions: Actions, period: Period) {
  actions.dialog({
    title: "Record finance review",
    body: (
      <p className="muted">
        Records that finance reviewed this statement for {dateLabel(period)}. A
        review is a sign-off note; it doesn&apos;t change any money.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (at least 3 characters)",
        required: true,
        value: "Periodic statement review",
      },
      { name: "note", label: "Findings", required: true },
    ],
    submitLabel: "Record review",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      const note = String(form.get("note") || "").trim();
      if (reason.length < 3)
        throw new Error("Reason must be at least 3 characters.");
      if (!note) throw new Error("Add your findings.");
      await post("/admin/reports/reviews", {
        from_date: period.from,
        to_date: period.to,
        reason,
        note,
      });
      actions.refresh();
      actions.notify("Finance review recorded.");
    },
  });
}

type AuditEntry = {
  id: string;
  actor_type: string;
  actor_user_id: string | null;
  actor_name?: string | null;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
};
type AdminAction = {
  id: string;
  admin_user_id: string | null;
  admin_name?: string | null;
  action_type: string;
  reason: string | null;
  created_at: string;
};
type Found = {
  title: string;
  rows: { at: string; who: string; what: string; reason: string }[];
};

const recordTypes = [
  { value: "order", label: "Order" },
  { value: "driver", label: "Driver" },
  { value: "customer", label: "Customer" },
  { value: "payment", label: "Payment" },
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function AuditHistory() {
  const [type, setType] = useState("order");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<Found | null>(null);

  const find = async () => {
    setBusy(true);
    setError("");
    setFound(null);
    try {
      let id = ref.trim();
      let title = id;
      // Orders can be found by their number; everything else needs its ID.
      if (type === "order" && !UUID.test(id)) {
        // Exact match on the number, with no date window.
        const order = await api<{ id: string; order_number: string }>(
          `/admin/orders/by-number/${encodeURIComponent(id)}`,
        ).catch(() => {
          throw new Error(`No order numbered ${id}.`);
        });
        id = order.id;
        title = order.order_number;
      } else if (!UUID.test(id)) {
        throw new Error("Paste the record's ID.");
      }
      const params = new URLSearchParams({ entity_type: type, entity_id: id });
      const [audit, admin] = await Promise.all([
        api<AuditEntry[]>(`/admin/audit?${params}`),
        api<AdminAction[]>(`/admin/admin-actions?${params}`),
      ]);
      const rows = [
        ...audit.map((a) => ({
          at: a.created_at,
          who: a.actor_name
            ? `${a.actor_name} (${label(a.actor_type)})`
            : a.actor_user_id
              ? `${label(a.actor_type)} ${a.actor_user_id.slice(0, 8)}`
              : label(a.actor_type),
          what: label(a.action),
          reason: "",
        })),
        ...admin.map((a) => ({
          at: a.created_at,
          who:
            a.admin_name ||
            (a.admin_user_id
              ? `Staff ${a.admin_user_id.slice(0, 8)}`
              : "System"),
          what: label(a.action_type),
          reason: a.reason ?? "",
        })),
      ].sort((a, b) => b.at.localeCompare(a.at));
      setFound({ title, rows });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashCard
      title="Audit history"
      sub="Everything that happened to one record, newest first."
    >
      <form
        className="payments-audit-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ref.trim()) find();
        }}
      >
        <select
          aria-label="Record type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          {recordTypes.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <input
          aria-label="Record"
          placeholder={type === "order" ? "Order number or ID" : "Record ID"}
          value={ref}
          onChange={(e) => setRef(e.target.value)}
        />
        <button
          type="submit"
          className="button primary"
          disabled={busy || !ref.trim()}
        >
          {busy ? "Finding…" : "Find"}
        </button>
      </form>
      {error && (
        <p className="order-error" role="alert">
          {error}
        </p>
      )}
      {found &&
        (found.rows.length === 0 ? (
          <p className="dash-empty">No history recorded for {found.title}.</p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {found.rows.map((r, i) => (
                  <tr key={r.at + i}>
                    <td className="orders-date">{dateTime(r.at)}</td>
                    <td>{r.who}</td>
                    <td>{r.what}</td>
                    <td>{r.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </DashCard>
  );
}
