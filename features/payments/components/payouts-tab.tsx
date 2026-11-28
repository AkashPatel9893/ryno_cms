"use client";
import {
  dateTime,
  label,
  number,
  post,
  query,
  rupees,
  useApi,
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
  status: string;
  title: string;
  details: Record<string, unknown>;
  related_entity_type: string | null;
  related_entity_id: string | null;
  created_at: string;
};
type Payout = { payout_reference: string; status: string; net_amount: string };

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
        Sends every rider&apos;s due earnings to their verified bank account.
        This moves real money. Riders already paid for the period are skipped.
      </p>
    ),
    fields: [
      {
        name: "cadence",
        label: "Which riders",
        value: "MANUAL",
        options: [
          { value: "MANUAL", label: "Riders paid on request" },
          { value: "DAILY", label: "Riders paid daily" },
          { value: "WEEKLY", label: "Riders paid weekly" },
        ],
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Run payouts",
    submit: async (form) => {
      const made = await post<Payout[]>("/admin/payouts/run", {
        cadence: form.get("cadence"),
        reason: reasonOf(form),
      });
      actions.refresh();
      actions.notify(
        made.length
          ? `${made.length} payouts created.`
          : "Nothing was due. No payouts created.",
      );
    },
  });
}

function resolvePayout(actions: Actions, alert: Alert, paid: boolean) {
  actions.dialog({
    title: paid ? "Mark as paid" : "Reverse payout",
    body: (
      <p className="muted">
        {paid
          ? "Only when the bank confirmed the money reached the rider."
          : "Only when the bank confirmed the money did NOT reach the rider. The amount goes back to their wallet."}
      </p>
    ),
    fields: [
      { name: "reason", label: "Reason (what the bank said)", required: true },
    ],
    submitLabel: paid ? "Mark paid" : "Reverse",
    submit: async (form) => {
      const p = await post<Payout>(
        `/admin/payouts/${alert.related_entity_id}/${paid ? "mark-paid" : "reverse"}`,
        { reason: reasonOf(form) },
      );
      actions.refresh();
      actions.notify(`${p.payout_reference}: ${label(p.status)}.`);
    },
  });
}

/** Payout runs, and payouts stuck at the bank (known from their ops alerts: there is no payout list API). */
export function PayoutsTab({ actions }: { actions: Actions }) {
  const state = useApi<[Page<Alert>]>(["/admin/alerts?status=OPEN&limit=100"]);
  const acked = useApi<[Page<Alert>]>([
    "/admin/alerts?status=ACKNOWLEDGED&limit=100",
  ]);
  const stuck = [
    ...(state.data?.[0].items ?? []),
    ...(acked.data?.[0].items ?? []),
  ].filter(
    (a) =>
      a.alert_type === "PAYOUT_NEEDS_ATTENTION" &&
      a.related_entity_type === "driver_payout" &&
      a.related_entity_id,
  );

  return (
    <div className="pricing-body">
      <DashCard
        title="Payouts to riders"
        sub="Payouts normally run on their own. Run them by hand only if a run was missed."
        action={
          <button
            type="button"
            className="dash-button"
            onClick={() => runPayouts(actions)}
          >
            Run payouts now
          </button>
        }
      >
        <h3 className="payouts-subhead">Stuck at the bank</h3>
        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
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
                  <th />
                </tr>
              </thead>
              <tbody>
                {stuck.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.title}
                      {typeof a.details.last_error === "string" && (
                        <small>{a.details.last_error}</small>
                      )}
                    </td>
                    <td className="orders-num">
                      {a.details.amount != null
                        ? rupees(a.details.amount)
                        : "—"}
                    </td>
                    <td className="orders-date">{dateTime(a.created_at)}</td>
                    <td>
                      <div className="zones-head-actions">
                        <button
                          type="button"
                          className="dash-button"
                          onClick={async () => {
                            try {
                              const p = await post<Payout>(
                                `/admin/payouts/${a.related_entity_id}/retry`,
                              );
                              actions.refresh();
                              actions.notify(
                                `${p.payout_reference}: checking with the bank again.`,
                              );
                            } catch (e) {
                              actions.notify(
                                e instanceof Error
                                  ? e.message
                                  : "Could not retry.",
                              );
                            }
                          }}
                        >
                          Check again
                        </button>
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() => resolvePayout(actions, a, true)}
                        >
                          Mark paid
                        </button>
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() => resolvePayout(actions, a, false)}
                        >
                          Reverse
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
  actions,
}: {
  period: Period;
  actions: Actions;
}) {
  const state = useApi<[Reconciliation]>([
    `/admin/reports/reconciliation?${query(period)}`,
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const r = state.data[0].data;
  const money = (v: string | null) => (v == null ? "—" : rupees(v));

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
