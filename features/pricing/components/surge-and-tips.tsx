"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  api,
  label,
  post,
  rupees,
  useApi,
  type Actions,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { attempt } from "@/components/cms/screen-utils";
import type { Market, VehicleType } from "./fare-card-editor";

type SurgeRule = {
  id: string;
  name: string;
  zone_id: string | null;
  vehicle_type_id: string | null;
  trigger_type: "TIME_WINDOW" | "DEMAND_RATIO" | "MANUAL";
  days_of_week: number[] | null;
  start_time: string | null;
  end_time: string | null;
  demand_threshold: string | null;
  multiplier: string;
  cap_amount: string | null;
  is_active: boolean;
};
type Zone = { id: string; name: string };
type Tips = {
  enabled: boolean;
  amounts: number[];
  max_total: number;
  updated_at?: string | null;
};

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function when(r: SurgeRule) {
  if (r.trigger_type === "MANUAL") return "While switched on";
  if (r.trigger_type === "DEMAND_RATIO")
    return `Waiting orders ÷ free drivers above ${Number(r.demand_threshold)}`;
  // Backend days: 0 = Monday … 6 = Sunday (Python weekday()).
  const days =
    !r.days_of_week || r.days_of_week.length === 7
      ? "Every day"
      : r.days_of_week.map((d) => DAYS[d] ?? d).join(", ");
  return `${days} · ${r.start_time?.slice(0, 5)}–${r.end_time?.slice(0, 5)}`;
}

function addSurgeDialog(
  actions: Actions,
  market: Market,
  vehicles: VehicleType[],
  zones: Zone[],
) {
  actions.dialog({
    title: `New surge rule · ${market.name}`,
    body: (
      <p className="muted">
        When several rules match, the highest multiplier wins. Time windows use
        market local time. Days are optional (comma list like Mon,Fri; empty =
        every day).
      </p>
    ),
    fields: [
      { name: "name", label: "Name", required: true },
      {
        name: "trigger_type",
        label: "Trigger",
        options: [
          { value: "TIME_WINDOW", label: "Time window" },
          { value: "DEMAND_RATIO", label: "Demand ratio" },
          { value: "MANUAL", label: "Manual (on while switched on)" },
        ],
      },
      {
        name: "multiplier",
        label: "Multiplier (1.00 to 3.00)",
        type: "number",
        required: true,
        min: "1",
        max: "3",
      },
      {
        name: "cap_amount",
        label: "Cap on the extra (₹, optional)",
        type: "number",
        min: "0",
      },
      { name: "start_time", label: "Start (HH:MM, time window)" },
      { name: "end_time", label: "End (HH:MM, time window)" },
      { name: "days", label: "Days (time window, optional)" },
      {
        name: "demand_threshold",
        label: "Demand threshold (demand ratio)",
        type: "number",
        min: "0",
      },
      {
        name: "vehicle_type_id",
        label: "Vehicle type",
        options: [
          { value: "", label: "All vehicle types" },
          ...vehicles.map((v) => ({ value: v.id, label: v.display_name })),
        ],
      },
      {
        name: "zone_id",
        label: "Zone",
        options: [
          { value: "", label: "Whole market" },
          ...zones.map((z) => ({ value: z.id, label: z.name })),
        ],
      },
    ],
    submitLabel: "Create and switch on",
    submit: async (form) => {
      const get = (k: string) => String(form.get(k) || "").trim();
      const trigger = get("trigger_type");
      const multiplier = Number(get("multiplier"));
      if (!(multiplier >= 1 && multiplier <= 3))
        throw new Error("Multiplier must be between 1.00 and 3.00.");
      const body: Record<string, unknown> = {
        name: get("name"),
        market_id: market.id,
        trigger_type: trigger,
        multiplier: multiplier.toFixed(2),
        is_active: true,
      };
      if (get("cap_amount")) body.cap_amount = get("cap_amount");
      if (get("vehicle_type_id")) body.vehicle_type_id = get("vehicle_type_id");
      if (get("zone_id")) body.zone_id = get("zone_id");
      if (trigger === "TIME_WINDOW") {
        if (!TIME.test(get("start_time")) || !TIME.test(get("end_time")))
          throw new Error("Give start and end like 18:00 and 21:00.");
        body.start_time = get("start_time");
        body.end_time = get("end_time");
        if (get("days")) {
          const days = get("days")
            .split(",")
            .map((d) =>
              DAYS.findIndex(
                (n) => n.toLowerCase() === d.trim().slice(0, 3).toLowerCase(),
              ),
            );
          if (days.some((d) => d < 0))
            throw new Error("Days must be like Mon, Tue, Sat.");
          body.days_of_week = [...new Set(days)].sort();
        } else body.days_of_week = [0, 1, 2, 3, 4, 5, 6];
      }
      if (trigger === "DEMAND_RATIO") {
        if (!(Number(get("demand_threshold")) > 0))
          throw new Error("Give a demand threshold above 0.");
        body.demand_threshold = get("demand_threshold");
      }
      await post("/admin/surge-rules", body);
      actions.refresh();
      actions.notify("Surge rule created.");
    },
  });
}

export function SurgeRules({
  market,
  vehicles,
  actions,
}: {
  market: Market;
  vehicles: VehicleType[];
  actions: Actions;
}) {
  const state = useApi<[SurgeRule[], Zone[]]>([
    `/admin/surge-rules?market_id=${market.id}`,
    `/admin/markets/${market.id}/zones`,
  ]);
  const vehicleName = (id: string | null) =>
    id
      ? (vehicles.find((v) => v.id === id)?.display_name ?? "One vehicle")
      : "All vehicles";
  const zones = state.data?.[1] ?? [];
  const zoneName = (id: string | null) =>
    id ? (zones.find((z) => z.id === id)?.name ?? "One zone") : "Whole market";

  return (
    <DashCard
      title="Surge"
      sub="Raises the fare when a rule matches. Highest multiplier wins; no stacking."
      action={
        <button
          type="button"
          className="dash-button pricing-icon-button"
          disabled={!state.data}
          onClick={() => addSurgeDialog(actions, market, vehicles, zones)}
        >
          <Plus size={14} aria-hidden="true" /> New rule
        </button>
      }
    >
      {!state.data ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : state.data[0].length === 0 ? (
        <p className="dash-empty">No surge rules in {market.name}.</p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Rule</th>
                <th>When</th>
                <th>Applies to</th>
                <th>Multiplier</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {state.data[0].map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.name}</strong>
                    <small className="drivers-hint">
                      {label(r.trigger_type)}
                    </small>
                  </td>
                  <td className="drivers-hint">{when(r)}</td>
                  <td className="drivers-hint">
                    {vehicleName(r.vehicle_type_id)} · {zoneName(r.zone_id)}
                  </td>
                  <td className="orders-num">
                    ×{Number(r.multiplier).toFixed(2)}
                    {r.cap_amount && (
                      <small className="drivers-hint">
                        max +{rupees(r.cap_amount)}
                      </small>
                    )}
                  </td>
                  <td className="staff-row-actions">
                    <button
                      type="button"
                      className={
                        "dash-button" + (r.is_active ? "" : " pricing-off")
                      }
                      aria-pressed={r.is_active}
                      onClick={() =>
                        attempt(actions, async () => {
                          await post(
                            `/admin/surge-rules/${r.id}/${r.is_active ? "off" : "on"}`,
                          );
                          actions.refresh();
                          actions.notify(
                            `${r.name} switched ${r.is_active ? "off" : "on"}.`,
                          );
                        })
                      }
                    >
                      {r.is_active ? "On" : "Off"}
                    </button>
                    <button
                      type="button"
                      className="dash-button drivers-danger"
                      aria-label={`Delete ${r.name}`}
                      onClick={() =>
                        actions.dialog({
                          title: `Delete ${r.name}?`,
                          body: (
                            <p className="muted">
                              The rule stops applying to new quotes.
                            </p>
                          ),
                          fields: [],
                          submitLabel: "Delete",
                          submit: async () => {
                            await api(`/admin/surge-rules/${r.id}`, {
                              method: "DELETE",
                            });
                            actions.refresh();
                            actions.notify("Surge rule deleted.");
                          },
                        })
                      }
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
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

export function TipSettings({
  market,
  actions,
}: {
  market: Market;
  actions: Actions;
}) {
  const state = useApi<[Tips]>([`/admin/markets/${market.id}/tip-settings`]);
  if (!state.data)
    return (
      <DashCard title="Customer tips">
        <LoadState error={state.error} retry={actions.refresh} />
      </DashCard>
    );
  return (
    <TipForm
      key={market.id + (state.data[0].updated_at ?? "")}
      market={market}
      tips={state.data[0]}
      actions={actions}
    />
  );
}

function TipForm({
  market,
  tips,
  actions,
}: {
  market: Market;
  tips: Tips;
  actions: Actions;
}) {
  const [enabled, setEnabled] = useState(tips.enabled);
  const [amounts, setAmounts] = useState(tips.amounts.join(", "));
  const [max, setMax] = useState(tips.max_total ? String(tips.max_total) : "");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const parsed = amounts
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
    .map(Number);
  const maxTotal = Number(max);
  const error = parsed.some((a) => !Number.isInteger(a) || a < 1 || a > 100)
    ? "Each amount must be a whole number from 1 to 100."
    : parsed.length > 6
      ? "Up to 6 amounts."
      : parsed.some((a, i) => i > 0 && a <= parsed[i - 1])
        ? "List the amounts from smallest to largest."
        : enabled && parsed.length === 0
          ? "Add at least one amount."
          : max !== "" &&
              (!Number.isInteger(maxTotal) || maxTotal < 0 || maxTotal > 100)
            ? "The total limit must be a whole number up to 100."
            : enabled && parsed.length > 0 && maxTotal < parsed[0]
              ? "The total limit must be at least the smallest amount."
              : "";
  const changed =
    enabled !== tips.enabled ||
    parsed.join(",") !== tips.amounts.join(",") ||
    (Number(max) || 0) !== tips.max_total;

  return (
    <DashCard
      title="Customer tips"
      sub={`While an order in ${market.name} is searching for a driver. Tips go 100% to the driver.`}
    >
      <form
        className="pricing-tips"
        onSubmit={(e) => {
          e.preventDefault();
          void attempt(actions, async () => {
            if (error) throw new Error(error);
            if (reason.trim().length < 3)
              throw new Error("Give a reason (at least 3 characters).");
            setSaving(true);
            try {
              await api(`/admin/markets/${market.id}/tip-settings`, {
                method: "PUT",
                body: JSON.stringify({
                  enabled,
                  amounts: parsed,
                  max_total: Number(max) || 0,
                  reason: reason.trim(),
                }),
              });
              setReason("");
              actions.refresh();
              actions.notify("Tip settings saved.");
            } finally {
              setSaving(false);
            }
          });
        }}
      >
        <label className="pricing-check">
          <input
            type="checkbox"
            checked={enabled}
            disabled={saving}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Customers can add a tip
        </label>
        <label>
          <span>Tip buttons (₹, comma separated)</span>
          <input
            value={amounts}
            placeholder="10, 20, 30"
            disabled={saving}
            onChange={(e) => setAmounts(e.target.value)}
          />
        </label>
        <label>
          <span>Most a customer can tip per order (₹)</span>
          <input
            inputMode="numeric"
            value={max}
            placeholder="100"
            disabled={saving}
            onChange={(e) => setMax(e.target.value)}
          />
        </label>
        {error && (
          <p className="order-error" role="alert">
            {error}
          </p>
        )}
        {changed && (
          <>
            <label>
              <span>Reason</span>
              <input
                value={reason}
                disabled={saving}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="button primary"
              disabled={saving || Boolean(error)}
            >
              {saving ? "Saving…" : "Save tip settings"}
            </button>
          </>
        )}
      </form>
    </DashCard>
  );
}
