"use client";
import {
  dateTime,
  label,
  number,
  post,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Actions,
  type Aggregate,
  type Page,
  type Period,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

type Alert = {
  id: string;
  alert_type: string;
  severity?: string;
  status: string;
  title: string;
  details: Record<string, unknown>;
  related_entity_type: string | null;
  related_entity_id: string | null;
  created_at: string;
};

type Payout = {
  payout_reference: string;
  status: string;
  net_amount: string;
};

const PAYOUT_ALERT_TYPES = new Set([
  "PAYOUT_NEEDS_ATTENTION",
  "PAYOUT_PAID_AFTER_REVERSAL",
]);

function reasonOf(form: FormData) {
  const reason = String(form.get("reason") || "").trim();
  if (reason.length < 3)
    throw new Error("Write a reason (3 characters or more).");
  return reason;
}

function runPayouts(actions: Actions) {
  actions.dialog({
    title: "Run payouts now",
    body: (
      <p className="muted">
        Pays due earnings from all eligible driver and fleet wallets to their
        verified bank accounts. This moves real money. Wallets already paid for
        the period are skipped.
      </p>
    ),
    fields: [
      {
        name: "cadence",
        label: "Which cadence",
        value: "MANUAL",
        options: [
          { value: "MANUAL", label: "Manual (paid on request)" },
          { value: "DAILY", label: "Daily cadence" },
          { value: "WEEKLY", label: "Weekly cadence" },
        ],
      },
      {
        name: "period_end",
        label: "Period cutoff (optional, defaults to now)",
        type: "datetime-local",
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Run payouts",
    submit: async (form) => {
      const periodEndRaw = String(form.get("period_end") || "").trim();
      let periodEnd: string | undefined;
      if (periodEndRaw) {
        const dt = new Date(periodEndRaw);
        if (Number.isNaN(dt.getTime()))
          throw new Error("Enter a valid cutoff date and time.");
        periodEnd = dt.toISOString();
      }
      const body: Record<string, unknown> = {
        cadence: form.get("cadence"),
        reason: reasonOf(form),
      };
      if (periodEnd) body.period_end = periodEnd;
      const made = await post<Payout[]>("/admin/payouts/run", body);
      actions.refresh();
      actions.notify(
        made.length
          ? `${made.length} payout${made.length === 1 ? "" : "s"} created.`
          : "Nothing was due. No payouts created.",
      );
    },
  });
}

function retryPayoutDialog(actions: Actions, alert: Alert) {
  actions.dialog({
    title: "Check bank transfer again?",
    body: (
      <p className="muted">
        Re-checks or re-attempts the bank transfer for{" "}
        <strong>{alert.title}</strong> using the same idempotent payout
        reference. Continue only if you are ready to query the bank provider
        again.
      </p>
    ),
    fields: [],
    submitLabel: "Check again",
    submit: async () => {
      const p = await post<Payout>(
        `/admin/payouts/${alert.related_entity_id}/retry`,
      );
      actions.refresh();
      actions.notify(`${p.payout_reference}: ${label(p.status)}.`);
    },
  });
}

function resolvePayout(
  actions: Actions,
  alert: Alert,
  paid: boolean,
  canResolveAlert: boolean,
) {
  actions.dialog({
    title: paid ? "Mark as paid" : "Reverse payout",
    body: (
      <p className="muted">
        {paid
          ? "Only when the bank confirmed the money reached the beneficiary."
          : "Only when the bank confirmed the money did NOT reach the beneficiary. The amount goes back to their driver or fleet wallet."}
      </p>
    ),
    fields: [
      { name: "reason", label: "Reason (what the bank said)", required: true },
    ],
    submitLabel: paid ? "Mark paid" : "Reverse",
    submit: async (form) => {
      const reason = reasonOf(form);
      const p = await post<Payout>(
        `/admin/payouts/${alert.related_entity_id}/${paid ? "mark-paid" : "reverse"}`,
        { reason },
      );
      if (canResolveAlert) {
        try {
          await post(`/admin/alerts/${alert.id}/resolve`, {
            note: `Payout ${p.payout_reference} ${paid ? "marked paid" : "reversed"}: ${reason}`.slice(
              0,
              2000,
            ),
          });
        } catch {
          // Best-effort: payout resolution succeeded even if alert auto-resolve fails.
        }
      }
      actions.refresh();
      actions.notify(`${p.payout_reference}: ${label(p.status)}.`);
    },
  });
}

function resolveReversalAlertDialog(actions: Actions, alert: Alert) {
  actions.dialog({
    title: "Resolve double-payout alert",
    body: (
      <p className="muted">
        The bank confirmed payment after this payout had already been reversed
        back to the wallet. Resolve this alert only after finance has completed
        manual recovery or adjustment.
      </p>
    ),
    fields: [
      {
        name: "note",
        label: "Resolution note (3–2000 characters)",
        type: "textarea",
        required: true,
      },
    ],
    submitLabel: "Resolve alert",
    submit: async (form) => {
      const note = String(form.get("note") || "").trim();
      if (note.length < 3 || note.length > 2000)
        throw new Error(
          "Enter a resolution note between 3 and 2000 characters.",
        );
      await post(`/admin/alerts/${alert.id}/resolve`, { note });
      actions.refresh();
      actions.notify("Payout alert resolved.");
    },
  });
}

/** Payout runs, and payouts stuck at the bank (known from their ops alerts: there is no payout list API). */
export function PayoutsTab({
  actions,
  currency = "INR",
}: {
  actions: Actions;
  currency?: string;
}) {
  const { can } = useWorkspace();
  const canAlerts = can("alerts.manage");
  const canPayouts = can("payouts.manage");

  const openAlerts = useApi<[Page<Alert>]>(
    ["/admin/alerts?status=OPEN&limit=100"],
    canAlerts,
  );
  const ackedAlerts = useApi<[Page<Alert>]>(
    ["/admin/alerts?status=ACKNOWLEDGED&limit=100"],
    canAlerts,
  );

  const seen = new Set<string>();
  const stuck = [
    ...(openAlerts.data?.[0].items ?? []),
    ...(ackedAlerts.data?.[0].items ?? []),
  ]
    .filter((a) => {
      if (seen.has(a.id)) return false;
      seen.add(a.id);
      return (
        PAYOUT_ALERT_TYPES.has(a.alert_type) &&
        a.related_entity_type === "driver_payout" &&
        Boolean(a.related_entity_id)
      );
    })
    .sort((a, b) => {
      // Surface critical PAID_AFTER_REVERSAL alerts at the top.
      const aCrit = a.alert_type === "PAYOUT_PAID_AFTER_REVERSAL" ? 1 : 0;
      const bCrit = b.alert_type === "PAYOUT_PAID_AFTER_REVERSAL" ? 1 : 0;
      if (aCrit !== bCrit) return bCrit - aCrit;
      return b.created_at.localeCompare(a.created_at);
    });

  return (
    <div className="pricing-body">
      <DashCard
        title="Payouts to riders & fleets"
        sub="Payouts normally run on schedule for eligible driver and fleet wallets. Trigger manually only if a run was missed."
        action={
          canPayouts ? (
            <button
              type="button"
              className="dash-button"
              onClick={() => runPayouts(actions)}
            >
              Run payouts now
            </button>
          ) : undefined
        }
      >
        <h3 className="payouts-subhead">Stuck at the bank</h3>
        {!canAlerts ? (
          <p className="dash-empty">
            Viewing unresolved bank-payout alerts requires the{" "}
            <code>alerts.manage</code> permission.
          </p>
        ) : !openAlerts.data ? (
          <LoadState error={openAlerts.error} retry={actions.refresh} />
        ) : stuck.length === 0 ? (
          <p className="dash-empty">No payouts need attention.</p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Payout</th>
                  <th>Amount</th>
                  <th>Since</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {stuck.map((a) => {
                  const isPaidAfterReversal =
                    a.alert_type === "PAYOUT_PAID_AFTER_REVERSAL";
                  return (
                    <tr key={a.id}>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{a.title}</span>
                          {isPaidAfterReversal && (
                            <span className="order-pill bad">
                              CRITICAL · Paid after reversal
                            </span>
                          )}
                        </div>
                        {typeof a.details.last_error === "string" && (
                          <small>{a.details.last_error}</small>
                        )}
                        {typeof a.details.provider_reference === "string" && (
                          <small>
                            Bank ref:{" "}
                            <code className="customers-code">
                              {a.details.provider_reference}
                            </code>
                          </small>
                        )}
                      </td>
                      <td className="orders-num">
                        {a.details.amount != null
                          ? rupees(a.details.amount, currency)
                          : "—"}
                      </td>
                      <td className="orders-date">{dateTime(a.created_at)}</td>
                      <td>
                        <div className="zones-head-actions">
                          {isPaidAfterReversal ? (
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() =>
                                resolveReversalAlertDialog(actions, a)
                              }
                            >
                              Resolve alert
                            </button>
                          ) : canPayouts ? (
                            <>
                              <button
                                type="button"
                                className="dash-button"
                                onClick={() => retryPayoutDialog(actions, a)}
                              >
                                Check again
                              </button>
                              <button
                                type="button"
                                className="dash-button"
                                onClick={() =>
                                  resolvePayout(actions, a, true, canAlerts)
                                }
                              >
                                Mark paid
                              </button>
                              <button
                                type="button"
                                className="dash-button"
                                onClick={() =>
                                  resolvePayout(actions, a, false, canAlerts)
                                }
                              >
                                Reverse
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DashCard>
    </div>
  );
}

type Reconciliation = Aggregate<{
  status: "MATCHED" | "MISMATCH" | "NOT_CHECKED";
  checked_at: string | null;
  controls: {
    code: string;
    name: string;
    status: "MATCHED" | "MISMATCH" | "NOT_CHECKED";
    expected_amount: string | null;
    observed_amount: string | null;
    difference: string | null;
    reason: string;
  }[];
}>;

const tone = { MATCHED: "good", MISMATCH: "bad", NOT_CHECKED: "" };

export function ReconciliationTab({
  period,
  marketId,
  currency = "INR",
  actions,
}: {
  period: Period;
  marketId?: string | null;
  currency?: string;
  actions: Actions;
}) {
  const state = useApi<[Reconciliation]>([
    `/admin/reports/reconciliation?${scopeQuery(period, marketId)}`,
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const rec = state.data[0];
  const r = rec.data;
  const activeCurrency = rec.currency || currency;
  const money = (v: string | null) =>
    v == null ? "—" : rupees(v, activeCurrency);

  return (
    <div className="pricing-body">
      <DashCard
        title="Reconciliation"
        sub="Our records against the payment gateway and the bank, for the period."
        action={
          <span className={"order-pill " + tone[r.status]}>
            {label(r.status)}
          </span>
        }
      >
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Check</th>
                <th>Our records</th>
                <th>Gateway / bank</th>
                <th>Difference</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {r.controls.map((c) => (
                <tr key={c.code}>
                  <td>
                    {c.name}
                    <small>{c.reason}</small>
                  </td>
                  <td className="orders-num">{money(c.expected_amount)}</td>
                  <td className="orders-num">{money(c.observed_amount)}</td>
                  <td className="orders-num">{money(c.difference)}</td>
                  <td>
                    <span className={"order-pill " + tone[c.status]}>
                      {label(c.status)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="drivers-hint">
          {r.checked_at
            ? `Last checked ${dateTime(r.checked_at)}.`
            : `Not checked yet: no gateway settlement or bank statement is loaded. ${number(r.controls.length)} checks waiting.`}
        </p>
      </DashCard>
    </div>
  );
}
