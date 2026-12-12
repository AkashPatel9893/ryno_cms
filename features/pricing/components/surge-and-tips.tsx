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
import type { Market, VehicleType, ZoneOption } from "./fare-card-editor";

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
  serviceableZones: ZoneOption[],
) {
  actions.dialog({
    title: `New surge rule · ${market.name}`,
    body: (
      <p className="muted">
        When several rules match, the highest multiplier wins. Time windows use
        market local time. Days are optional (comma list like Mon,Fri; empty =
        every day). Restricted zones cannot have surge rules.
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
        step: "0.05",
      },
      {
        name: "cap_amount",
        label: `Cap on the extra (${market.currency || "INR"}, optional)`,
        type: "number",
        min: "0",
      },
      { name: "start_time", label: "Start (HH:MM, time window)" },
      { name: "end_time", label: "End (HH:MM, time window)" },
      { name: "days", label: "Days (time window, optional)" },
      {
        name: "demand_threshold",
        label: "Demand threshold (0.01 to 100, demand ratio)",
        type: "number",
        min: "0.01",
        max: "100",
        step: "0.01",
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
        label: "Serviceable zone",
        options: [
          { value: "", label: "Whole market" },
          ...serviceableZones.map((z) => ({
            value: z.id,
            label: z.is_active ? z.name : `${z.name} (paused)`,
          })),
        ],
      },
      {
        name: "is_active",
        label: "Initial status",
        value: "true",
        options: [
          { value: "true", label: "Active (switch on immediately)" },
          { value: "false", label: "Off (save switched off)" },
        ],
      },
    ],
    submitLabel: "Create rule",
    submit: async (form) => {
      const get = (k: string) => String(form.get(k) || "").trim();
      const name = get("name");
      if (!name || name.length > 120)
        throw new Error("Enter a name (1–120 characters).");
      const trigger = get("trigger_type");
      const multiplier = Number(get("multiplier"));
      if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 3)
        throw new Error("Multiplier must be between 1.00 and 3.00.");
      const isActive = form.get("is_active") !== "false";
      const body: Record<string, unknown> = {
        name,
        market_id: market.id,
        trigger_type: trigger,
        multiplier: multiplier.toFixed(2),
        is_active: isActive,
      };
      if (get("cap_amount")) {
        const cap = Number(get("cap_amount"));
        if (!Number.isFinite(cap) || cap < 0)
          throw new Error("Cap amount must be 0 or greater.");
        body.cap_amount = get("cap_amount");
      }
      if (get("vehicle_type_id")) body.vehicle_type_id = get("vehicle_type_id");
      if (get("zone_id")) body.zone_id = get("zone_id");
      if (trigger === "TIME_WINDOW") {
        const start = get("start_time");
        const end = get("end_time");
        if (!TIME.test(start) || !TIME.test(end))
          throw new Error("Give start and end like 18:00 and 21:00.");
        if (start === end)
          throw new Error("Start time and end time must differ.");
        body.start_time = start;
        body.end_time = end;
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
        } else {
          body.days_of_week = [0, 1, 2, 3, 4, 5, 6];
        }
      }
      if (trigger === "DEMAND_RATIO") {
        const threshold = Number(get("demand_threshold"));
        if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 100)
          throw new Error(
            "Demand threshold must be greater than 0 and at most 100.",
          );
        body.demand_threshold = get("demand_threshold");
      }
      await post("/admin/surge-rules", body);
      actions.refresh();
      actions.notify(
        isActive
          ? "Surge rule created and switched on."
          : "Surge rule created (off).",
      );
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
  const [filterZoneId, setFilterZoneId] = useState("");
  const [filterVehicleId, setFilterVehicleId] = useState("");
  const [filterActive, setFilterActive] = useState<"" | "true" | "false">("");

  const surgeParams = new URLSearchParams({ market_id: market.id });
  if (filterZoneId) surgeParams.set("zone_id", filterZoneId);
  if (filterVehicleId) surgeParams.set("vehicle_type_id", filterVehicleId);
  if (filterActive) surgeParams.set("active", filterActive);

  const state = useApi<[SurgeRule[], ZoneOption[]]>([
    `/admin/surge-rules?${surgeParams.toString()}`,
    `/admin/markets/${market.id}/zones`,
  ]);

  const vehicleName = (id: string | null) =>
    id
      ? (vehicles.find((v) => v.id === id)?.display_name ?? "One vehicle")
      : "All vehicles";
  const allZones = state.data?.[1] ?? [];
  const serviceableZones = allZones.filter(
    (z) => z.zone_type === "SERVICEABLE",
  );
  const zoneName = (id: string | null) =>
    id
      ? (allZones.find((z) => z.id === id)?.name ?? "One zone")
      : "Whole market";
  const hasFilters = Boolean(filterZoneId || filterVehicleId || filterActive);

  return (
    <DashCard
      title="Surge"
      sub="Raises the fare when a rule matches. Highest multiplier wins; no stacking."
      action={
        <button
          type="button"
          className="dash-button pricing-icon-button"
          disabled={!state.data}
          onClick={() =>
            addSurgeDialog(actions, market, vehicles, serviceableZones)
          }
        >
          <Plus size={14} aria-hidden="true" /> New rule
        </button>
      }
    >
      <div className="drivers-filters">
        <select
          aria-label="Filter surge rules by zone"
          className="zones-select"
          value={filterZoneId}
          onChange={(e) => setFilterZoneId(e.target.value)}
        >
          <option value="">All zones</option>
          {serviceableZones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter surge rules by vehicle type"
          className="zones-select"
          value={filterVehicleId}
          onChange={(e) => setFilterVehicleId(e.target.value)}
        >
          <option value="">All vehicles</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.display_name}
            </option>
          ))}
        </select>
        <div
          className="dash-segmented"
          role="group"
          aria-label="Filter surge rules by status"
        >
          {(
            [
              { value: "", label: "All" },
              { value: "true", label: "On" },
              { value: "false", label: "Off" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value || "all"}
              type="button"
              aria-pressed={filterActive === opt.value}
              className={filterActive === opt.value ? "active" : ""}
              onClick={() => setFilterActive(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {!state.data ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : state.data[0].length === 0 ? (
        <p className="dash-empty">
          {hasFilters
            ? "No surge rules match the selected filters."
            : `No surge rules in ${market.name}.`}
        </p>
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
                        max +{rupees(r.cap_amount, market.currency)}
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

  const rawParts = amounts
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  const parsed = rawParts.map(Number);
  const maxRaw = max.trim();
  const maxTotal = Number(maxRaw);

  // Backend TipSettingsUpdate ALWAYS requires 1–6 unique ascending ints (1..100)
  // and max_total (1..100) >= largest preset, even when enabled === false.
  const error =
    parsed.length === 0
      ? "Enter 1 to 6 preset amounts (required even when tips are disabled)."
      : parsed.length > 6
        ? "Up to 6 amounts."
        : parsed.some((a) => !Number.isInteger(a) || a < 1 || a > 100)
          ? "Each amount must be a whole number from 1 to 100."
          : parsed.some((a, i) => i > 0 && a <= parsed[i - 1])
            ? "List unique amounts in strictly ascending order."
            : maxRaw === "" ||
                !Number.isInteger(maxTotal) ||
                maxTotal < 1 ||
                maxTotal > 100
              ? "The per-order tip limit must be a whole number from 1 to 100."
              : maxTotal < parsed[parsed.length - 1]
                ? `The per-order tip limit must be at least the largest preset (${parsed[parsed.length - 1]}).`
                : "";

  const changed =
    enabled !== tips.enabled ||
    parsed.join(",") !== tips.amounts.join(",") ||
    (maxRaw === "" ? 0 : maxTotal) !== tips.max_total;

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
                  max_total: maxTotal,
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
          <span>
            Tip buttons ({market.currency || "INR"}, 1–6 unique ascending values
            1–100)
          </span>
          <input
            value={amounts}
            placeholder="10, 20, 30"
            disabled={saving}
            onChange={(e) => setAmounts(e.target.value)}
          />
        </label>
        <label>
          <span>
            Most a customer can tip per order ({market.currency || "INR"},
            1–100)
          </span>
          <input
            inputMode="numeric"
            value={max}
            placeholder="100"
            disabled={saving}
            onChange={(e) => setMax(e.target.value)}
          />
        </label>
        {!changed && tips.amounts.length === 0 ? (
          <p className="drivers-hint">
            Not configured for {market.name} yet. Enter 1–6 preset amounts and a
            per-order limit to save.
          </p>
        ) : (
          error && (
            <p className="order-error" role="alert">
              {error}
            </p>
          )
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
