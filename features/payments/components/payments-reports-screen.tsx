"use client";
import { Fragment, useState } from "react";
import { ChevronDown, ChevronUp, Download } from "lucide-react";
import {
  AccessDenied,
  api,
  dateLabel,
  dateTime,
  exportData,
  label,
  number,
  post,
  RequestError,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Actions,
  type Aggregate,
  type Period,
} from "@/lib/cms/client";
import { JsonDiffView } from "@/components/cms/json-diff";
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
  mtd_period?: { from_date: string; to_date: string };
  ytd_period?: { from_date: string; to_date: string } | null;
  reconciled_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rows: StatementRow[];
  coverage?: Record<string, string>;
}>;

const ALL_TABS = [
  "Collections",
  "Statement",
  "Payouts",
  "Reconciliation",
  "Audit history",
] as const;
type Tab = (typeof ALL_TABS)[number];

export function PaymentsReportsScreen({ period, actions }: ScreenProps) {
  const {
    activeMarket,
    can,
    loaded: workspaceLoaded,
    error: workspaceError,
  } = useWorkspace();

  const canReports = can("reports.read");
  const canPayments = can("payments.read");
  const canPayouts = can("payouts.manage");
  const canAudit = can("audit.read");
  const canExport = can("data.export");
  const marketId = activeMarket?.id ?? null;

  const allowedTabs: Tab[] = ALL_TABS.filter((t) => {
    if (t === "Collections") return canReports || canPayments;
    if (t === "Statement" || t === "Reconciliation") return canReports;
    if (t === "Payouts") return canPayouts;
    if (t === "Audit history") return canAudit;
    return false;
  });

  const [selectedTab, setSelectedTab] = useState<Tab>("Collections");
  const tab: Tab | null = allowedTabs.includes(selectedTab)
    ? selectedTab
    : (allowedTabs[0] ?? null);

  const statementState = useApi<[Statement]>(
    [`/admin/reports/statement?${scopeQuery(period, marketId)}`],
    workspaceLoaded && canReports,
  );

  if (!workspaceLoaded) {
    return <LoadState error={workspaceError} retry={actions.refresh} />;
  }

  if (!tab) {
    return (
      <AccessDenied
        sectionLabel="Payments & reports"
        requiredPerms={[
          "payments.read",
          "reports.read",
          "payouts.manage",
          "audit.read",
        ]}
      />
    );
  }

  const statement = statementState.data?.[0] ?? null;
  const currency = statement?.currency || activeMarket?.currency || "INR";

  const value = (m: string) =>
    statement?.data.rows.find((r) => r.measure === m)?.value ?? null;

  const money = (m: string): string | null => {
    if (!statement) return null;
    if (!canPayments) return "—";
    const v = value(m);
    return v == null ? "—" : rupees(v, currency);
  };

  const onlineValue = (): string | null => {
    if (!statement) return null;
    if (!canPayments) return "—";
    const gateway = value("gateway_collections");
    const wallet = value("wallet_funded_collections");
    if (gateway == null && wallet == null) return "—";
    return rupees(Number(gateway ?? 0) + Number(wallet ?? 0), currency);
  };

  return (
    <div className="orders">
      {canReports && (
        <KpiRow
          items={[
            {
              label: "Collected online",
              value: onlineValue(),
              note: canPayments
                ? "Online collections (UPI, cards, netbanking, wallets)"
                : "Requires payments.read",
            },
            {
              label: "Collected as cash",
              value: money("cash_collections"),
              note: canPayments
                ? "Pay-on-delivery, held by drivers until deposit"
                : "Requires payments.read",
            },
            {
              label: "Refunded",
              value: money("processed_refunds"),
              note: canPayments
                ? "Processed refunds in the period"
                : "Requires payments.read",
            },
            {
              label: "Gross fares",
              value: money("gross_fare_revenue"),
              note: canPayments
                ? "Delivered orders in the period"
                : "Requires payments.read",
            },
          ]}
        />
      )}

      <div className="orders-tabs">
        <div role="tablist" aria-label="Payments and reports views">
          {allowedTabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "active" : ""}
              onClick={() => setSelectedTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
        {canReports && canExport && (
          <button
            type="button"
            className="dash-button orders-export"
            onClick={() =>
              attempt(actions, async () => {
                await exportData("finance_statement", period, {}, { marketId });
                actions.notify("Statement exported.");
              })
            }
          >
            <Download size={14} aria-hidden="true" /> Export statement CSV
          </button>
        )}
      </div>

      {tab === "Collections" &&
        (!canReports ? (
          <DashCard
            title="Money collected by method"
            sub={`${dateLabel(period)} · captured payments, before refunds`}
          >
            <p className="dash-empty">
              Collection breakdowns require the <code>reports.read</code>{" "}
              permission in addition to <code>payments.read</code>.
            </p>
          </DashCard>
        ) : !statement ? (
          <LoadState error={statementState.error} retry={actions.refresh} />
        ) : (
          <Collections
            value={value}
            period={period}
            currency={currency}
            canPayments={canPayments}
          />
        ))}

      {tab === "Statement" &&
        (!statement ? (
          <LoadState error={statementState.error} retry={actions.refresh} />
        ) : (
          <StatementTab
            statement={statement}
            period={period}
            marketId={marketId}
            currency={currency}
            canPayments={canPayments}
            actions={actions}
          />
        ))}

      {tab === "Payouts" && (
        <PayoutsTab actions={actions} currency={currency} />
      )}

      {tab === "Reconciliation" && (
        <ReconciliationTab
          period={period}
          marketId={marketId}
          currency={currency}
          actions={actions}
        />
      )}

      {tab === "Audit history" && <AuditHistory />}
    </div>
  );
}

function Collections({
  value,
  period,
  currency,
  canPayments,
}: {
  value: (m: string) => number | string | null;
  period: Period;
  currency: string;
  canPayments: boolean;
}) {
  const rawRows = [
    {
      label: "Online gateway (UPI, cards, netbanking)",
      measure: "gateway_collections",
    },
    { label: "Customer wallet", measure: "wallet_funded_collections" },
    { label: "Cash on delivery", measure: "cash_collections" },
  ].map((r) => ({ label: r.label, raw: value(r.measure) }));

  const hasMoneyValues = canPayments && rawRows.some((r) => r.raw != null);
  const rows = rawRows.map((r) => ({
    label: r.label,
    value: Number(r.raw ?? 0),
  }));
  const total = rows.reduce((n, r) => n + r.value, 0);
  const refundsRaw = value("processed_refunds");

  return (
    <DashCard
      title="Money collected by method"
      sub={`${dateLabel(period)} · captured payments, before refunds`}
    >
      {!hasMoneyValues ? (
        <p className="dash-empty">
          Amounts need the <code>payments.read</code> permission.
        </p>
      ) : total === 0 ? (
        <p className="dash-empty">No money collected in this period.</p>
      ) : (
        <RankBars
          rows={rows.map((r) => ({
            label: r.label,
            value: r.value,
            display: rupees(r.value, currency),
          }))}
        />
      )}
      {hasMoneyValues && (
        <p className="drivers-hint">
          Total {rupees(total, currency)}. Refunds of{" "}
          {refundsRaw == null ? "—" : rupees(refundsRaw, currency)} are counted
          separately.
        </p>
      )}
    </DashCard>
  );
}

const COVERAGE_LABELS: Record<string, string> = {
  ytd: "Year-to-date figures",
  finance_reconciliation: "External reconciliation",
  money: "Monetary columns",
  delivered_orders: "Delivered orders basis",
  rider_paid_payouts: "Paid payouts scope",
  rider_wallet_balance: "Wallet balance basis",
  payouts_processing: "Processing payouts basis",
  reserved_orders_excluded: "Excluded draft/reserved orders",
};

function StatementTab({
  statement,
  period,
  marketId,
  currency,
  canPayments,
  actions,
}: {
  statement: Statement;
  period: Period;
  marketId: string | null;
  currency: string;
  canPayments: boolean;
  actions: Actions;
}) {
  const reviewedAt = statement.data.reviewed_at;
  const reviewedBy = statement.data.reviewed_by;
  const reconciledAt = statement.data.reconciled_at;
  const coverageEntries = Object.entries(statement.data.coverage ?? {});

  return (
    <DashCard
      title={`Operational statement · ${dateLabel(period)}`}
      sub={`Amounts in ${currency}, ${statement.timezone} dates.`}
      action={
        <div className="zones-head-actions">
          <span
            className={"order-pill " + (reconciledAt ? "good" : "")}
            title={
              reconciledAt
                ? `Reconciled at ${dateTime(reconciledAt)}`
                : "No external gateway or bank settlement has been reconciled yet."
            }
          >
            {reconciledAt
              ? `Reconciled ${dateTime(reconciledAt)}`
              : "Not reconciled"}
          </span>
          <span
            className={"order-pill " + (reviewedAt ? "good" : "wait")}
            title={reviewedBy ? `Reviewed by ${reviewedBy}` : undefined}
          >
            {reviewedAt
              ? `Reviewed ${dateTime(reviewedAt)}${reviewedBy ? ` · ${reviewedBy.slice(0, 8)}` : ""}`
              : "Not reviewed"}
          </span>
          <button
            type="button"
            className="button primary drivers-small"
            onClick={() => reviewDialog(actions, period, marketId)}
          >
            Record finance review
          </button>
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
        <span>
          <strong>Reviewed by:</strong>{" "}
          {reviewedBy ? (
            <code className="customers-code" title={reviewedBy}>
              {reviewedBy}
            </code>
          ) : (
            "No sign-off yet"
          )}
        </span>
        <span>
          <strong>Reconciled at:</strong>{" "}
          {reconciledAt ? dateTime(reconciledAt) : "Not reconciled"}
        </span>
      </div>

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
                    {r.value == null || (r.unit === "MONEY" && !canPayments)
                      ? "—"
                      : r.unit === "MONEY"
                        ? rupees(r.value, currency)
                        : number(r.value)}
                  </strong>
                </td>
                <td className="drivers-hint">{r.audit_basis}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {coverageEntries.length > 0 && (
        <div className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-3">
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Statement coverage &amp; basis notes
          </h3>
          <dl className="grid gap-1.5 text-xs sm:grid-cols-2">
            {coverageEntries.map(([key, val]) => (
              <div key={key} className="flex flex-wrap items-baseline gap-1.5">
                <dt className="font-medium text-[var(--ink)]">
                  {COVERAGE_LABELS[key] ?? label(key)}:
                </dt>
                <dd className="text-[var(--muted)]">{label(val)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </DashCard>
  );
}

function reviewDialog(
  actions: Actions,
  period: Period,
  marketId: string | null,
) {
  actions.dialog({
    title: "Record finance review",
    body: (
      <p className="muted">
        Records that finance reviewed this statement for {dateLabel(period)}. A
        review is a sign-off note; it doesn&apos;t change any money or mark the
        period reconciled.
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (3–500 characters)",
        required: true,
        value: "Periodic statement review",
      },
      {
        name: "note",
        label: "Findings (1–2000 characters)",
        type: "textarea",
        required: true,
        placeholder:
          "Summarize reconciliation findings, variances, or sign-off notes…",
      },
    ],
    submitLabel: "Record review",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      const note = String(form.get("note") || "").trim();
      if (reason.length < 3 || reason.length > 500)
        throw new Error("Reason must be between 3 and 500 characters.");
      if (!note || note.length > 2000)
        throw new Error("Add your findings (1 to 2000 characters).");
      await post("/admin/reports/reviews", {
        ...(marketId ? { market_id: marketId } : {}),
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
  correlation_id?: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

type AdminAction = {
  id: string;
  admin_user_id: string | null;
  admin_name?: string | null;
  action_type: string;
  reason: string | null;
  before_state?: Record<string, unknown> | null;
  after_state?: Record<string, unknown> | null;
  created_at: string;
};

type MergedHistoryRow = {
  id: string;
  at: string;
  who: string;
  what: string;
  rawAction: string;
  reason: string;
  kind: "Admin action" | "Audit event";
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  details: Record<string, unknown> | null;
  correlationId: string | null;
};

type Found = {
  title: string;
  rows: MergedHistoryRow[];
};

const recordTypes = [
  { value: "order", label: "Order" },
  { value: "driver", label: "Driver" },
  { value: "customer", label: "Customer" },
  { value: "payment", label: "Payment" },
  { value: "refund", label: "Refund" },
  { value: "driver_payout", label: "Driver payout" },
  { value: "finance_review", label: "Finance review" },
  { value: "pricing_plan", label: "Pricing plan / fare card" },
  { value: "payment_option", label: "Payment option" },
  { value: "incentive_program", label: "Incentive programme" },
  { value: "partner_reward", label: "Partner reward" },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `record_admin_action` writes both an `admin_actions` row and a mirrored `audit_logs` row
 * (`actor_type="ADMIN"`, `action=action_type`, `actor_user_id=admin_user_id`, `details={"reason": reason}`).
 * Deduplicate matching pairs 1-to-1 while preserving `before_state`/`after_state` plus `correlation_id`/`details`.
 */
function mergeAuditAndAdminActions(
  audit: AuditEntry[],
  admin: AdminAction[],
): MergedHistoryRow[] {
  const consumedAuditIds = new Set<string>();
  const merged: MergedHistoryRow[] = [];

  for (const adm of admin) {
    const admMs = new Date(adm.created_at).getTime();
    let bestMatch: AuditEntry | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const aud of audit) {
      if (consumedAuditIds.has(aud.id)) continue;
      if (aud.actor_type !== "ADMIN") continue;
      if (aud.action !== adm.action_type) continue;
      if (
        adm.admin_user_id &&
        aud.actor_user_id &&
        aud.actor_user_id !== adm.admin_user_id
      ) {
        continue;
      }
      const deltaMs = Math.abs(new Date(aud.created_at).getTime() - admMs);
      if (!Number.isFinite(deltaMs) || deltaMs > 5000) continue;
      const reasonMatches =
        adm.reason != null &&
        typeof aud.details?.reason === "string" &&
        aud.details.reason === adm.reason;
      const score = deltaMs - (reasonMatches ? 1000 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestMatch = aud;
      }
    }

    if (bestMatch) consumedAuditIds.add(bestMatch.id);

    merged.push({
      id: `admin:${adm.id}`,
      at: adm.created_at,
      who:
        adm.admin_name ||
        bestMatch?.actor_name ||
        (adm.admin_user_id
          ? `Staff ${adm.admin_user_id.slice(0, 8)}`
          : "System"),
      what: label(adm.action_type),
      rawAction: adm.action_type,
      reason: adm.reason ?? "",
      kind: "Admin action",
      beforeState: adm.before_state ?? null,
      afterState: adm.after_state ?? null,
      details: bestMatch?.details ?? null,
      correlationId: bestMatch?.correlation_id ?? null,
    });
  }

  for (const aud of audit) {
    if (consumedAuditIds.has(aud.id)) continue;
    const detailReason =
      typeof aud.details?.reason === "string" ? aud.details.reason : "";
    merged.push({
      id: `audit:${aud.id}`,
      at: aud.created_at,
      who: aud.actor_name
        ? `${aud.actor_name} (${label(aud.actor_type)})`
        : aud.actor_user_id
          ? `${label(aud.actor_type)} ${aud.actor_user_id.slice(0, 8)}`
          : label(aud.actor_type),
      what: label(aud.action),
      rawAction: aud.action,
      reason: detailReason,
      kind: "Audit event",
      beforeState: null,
      afterState: null,
      details: aud.details ?? null,
      correlationId: aud.correlation_id ?? null,
    });
  }

  return merged.sort((a, b) => b.at.localeCompare(a.at));
}

function hasInspectableData(row: MergedHistoryRow): boolean {
  const hasBefore =
    row.beforeState != null && Object.keys(row.beforeState).length > 0;
  const hasAfter =
    row.afterState != null && Object.keys(row.afterState).length > 0;
  const hasDetails = row.details != null && Object.keys(row.details).length > 0;
  return Boolean(hasBefore || hasAfter || hasDetails || row.correlationId);
}

function AuditHistory() {
  const [type, setType] = useState("order");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const find = async () => {
    setBusy(true);
    setError("");
    setFound(null);
    setExpanded({});
    try {
      let id = ref.trim();
      let title = id;
      // Orders can be found by their number; everything else needs its UUID.
      if (type === "order" && !UUID.test(id)) {
        try {
          const order = await api<{ id: string; order_number: string }>(
            `/admin/orders/by-number/${encodeURIComponent(id)}`,
          );
          id = order.id;
          title = order.order_number;
        } catch (err) {
          if (
            err instanceof RequestError &&
            (err.code === "FORBIDDEN" || err.code === "PERMISSION_DENIED")
          ) {
            throw new Error(
              "Order-number lookup requires orders.manage; paste the order UUID instead.",
            );
          }
          throw new Error(`No order numbered ${id}.`);
        }
      } else if (!UUID.test(id)) {
        throw new Error("Paste the record's UUID.");
      }
      const params = new URLSearchParams({ entity_type: type, entity_id: id });
      const [audit, admin] = await Promise.all([
        api<AuditEntry[]>(`/admin/audit?${params}`),
        api<AdminAction[]>(`/admin/admin-actions?${params}`),
      ]);
      const rows = mergeAuditAndAdminActions(audit, admin);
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
      sub="Deduplicated timeline of admin actions and audit events for one record, newest first."
    >
      <form
        className="payments-audit-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ref.trim()) void find();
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
          placeholder={
            type === "order" ? "Order number or UUID" : "Record UUID"
          }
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
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {found.rows.map((r) => {
                  const inspectable = hasInspectableData(r);
                  const isOpen = Boolean(expanded[r.id]);
                  const hasDiff =
                    (r.beforeState != null &&
                      Object.keys(r.beforeState).length > 0) ||
                    (r.afterState != null &&
                      Object.keys(r.afterState).length > 0);
                  return (
                    <Fragment key={r.id}>
                      <tr>
                        <td className="orders-date">{dateTime(r.at)}</td>
                        <td>{r.who}</td>
                        <td>
                          <strong>{r.what}</strong>
                          <small className="drivers-hint">{r.kind}</small>
                        </td>
                        <td>{r.reason || "—"}</td>
                        <td>
                          {inspectable ? (
                            <button
                              type="button"
                              className="dash-button pricing-icon-button"
                              aria-expanded={isOpen}
                              onClick={() =>
                                setExpanded((prev) => ({
                                  ...prev,
                                  [r.id]: !prev[r.id],
                                }))
                              }
                            >
                              {isOpen ? (
                                <>
                                  <ChevronUp size={13} aria-hidden="true" />{" "}
                                  Hide
                                </>
                              ) : (
                                <>
                                  <ChevronDown size={13} aria-hidden="true" />{" "}
                                  {hasDiff ? "State diff" : "Metadata"}
                                </>
                              )}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td
                            colSpan={5}
                            className="bg-[var(--surface-subtle)] p-3"
                          >
                            <div className="flex flex-col gap-3">
                              {r.correlationId && (
                                <p className="text-xs text-[var(--muted)]">
                                  <strong>Correlation ID:</strong>{" "}
                                  <code className="customers-code">
                                    {r.correlationId}
                                  </code>
                                </p>
                              )}
                              {hasDiff && (
                                <div>
                                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                                    Before / after state diff
                                  </p>
                                  <JsonDiffView
                                    before={r.beforeState}
                                    after={r.afterState}
                                  />
                                </div>
                              )}
                              {r.details &&
                                Object.keys(r.details).length > 0 && (
                                  <div>
                                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                                      Audit details
                                    </p>
                                    <pre className="overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 font-mono text-[11px] text-[var(--ink)]">
                                      {JSON.stringify(r.details, null, 2)}
                                    </pre>
                                  </div>
                                )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
    </DashCard>
  );
}
