"use client";
import { useState } from "react";
import { post, rupees, useApi, type Actions } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { previewFare, toRules, type FareCard } from "./fare-engine";

type Market = { id: string; code: string; name: string; is_active: boolean };
type VehicleType = {
  id: string;
  code: string;
  display_name: string;
  max_payload_kg: string | number;
  is_active: boolean;
  has_active_pricing: boolean;
};
type Plan = {
  id: string;
  name: string;
  status: string;
  version: number;
  effective_from: string;
};

type Field = {
  key: keyof FareCard;
  name: string;
  unit: string;
  applies: string;
  max: number;
};
const fields: Field[] = [
  {
    key: "base",
    name: "Base fare",
    unit: "₹",
    applies: "Every order",
    max: 10000,
  },
  {
    key: "includedKm",
    name: "Km included in base",
    unit: "km",
    applies: "Free distance",
    max: 100,
  },
  {
    key: "perKm",
    name: "Per km after that",
    unit: "₹",
    applies: "Road distance",
    max: 1000,
  },
  {
    key: "perMinute",
    name: "Per minute of ride time",
    unit: "₹",
    applies: "Trip time",
    max: 100,
  },
  {
    key: "extraStop",
    name: "Each extra stop",
    unit: "₹",
    applies: "Beyond one drop",
    max: 5000,
  },
  {
    key: "freeWaitingMinutes",
    name: "Free loading time",
    unit: "min",
    applies: "At each stop",
    max: 240,
  },
  {
    key: "waitingPerMinute",
    name: "Waiting charge",
    unit: "₹/min",
    applies: "After free time",
    max: 100,
  },
  {
    key: "minimum",
    name: "Minimum fare",
    unit: "₹",
    applies: "Floor before fees",
    max: 10000,
  },
  {
    key: "platformFee",
    name: "Platform fee",
    unit: "₹",
    applies: "Kept by Ryno",
    max: 1000,
  },
  {
    key: "taxPercent",
    name: "Tax",
    unit: "%",
    applies: "Only if finance confirms GST",
    max: 28,
  },
  {
    key: "roundTo",
    name: "Round total to",
    unit: "₹",
    applies: "1 = whole rupees",
    max: 100,
  },
  {
    key: "commissionPercent",
    name: "Platform commission",
    unit: "%",
    applies: "From the driver's share",
    max: 100,
  },
];
const empty: Record<keyof FareCard, string> = {
  base: "",
  includedKm: "0",
  perKm: "",
  perMinute: "",
  extraStop: "",
  freeWaitingMinutes: "0",
  waitingPerMinute: "",
  minimum: "",
  platformFee: "",
  taxPercent: "",
  roundTo: "1",
  commissionPercent: "",
};
const distances = [3, 8, 15, 25];
/** City average used to turn km into ride minutes for the preview only. */
const KMPH = 20;

export function PricingScreen({ actions }: ScreenProps) {
  const state = useApi<[Market[], VehicleType[]]>([
    "/admin/markets",
    "/admin/vehicle-types",
  ]);
  const [marketId, setMarketId] = useState("");
  const [vehicleId, setVehicleId] = useState("");

  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [markets, vehicles] = state.data;
  const market = markets.find((m) => m.id === marketId) ?? markets[0];
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
  const unpriced = vehicles.filter((v) => !v.has_active_pricing);

  return (
    <div className="orders">
      {unpriced.length > 0 && (
        <p className="pricing-warning" role="status">
          {unpriced.map((v) => v.display_name).join(", ")}{" "}
          {unpriced.length === 1 ? "has" : "have"} no live fare card, so
          customers can&apos;t book {unpriced.length === 1 ? "it" : "them"}.
          Select one below, fill in the fare card and publish.
        </p>
      )}

      <div className="pricing-pickers">
        <label>
          <span>Market</span>
          <select
            value={market?.id ?? ""}
            onChange={(e) => setMarketId(e.target.value)}
          >
            {markets.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.code})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div
        className="pricing-vehicles"
        role="radiogroup"
        aria-label="Vehicle type"
      >
        {vehicles.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={vehicle?.id === v.id}
            className={
              "pricing-vehicle" + (vehicle?.id === v.id ? " active" : "")
            }
            onClick={() => setVehicleId(v.id)}
          >
            <strong>{v.display_name}</strong>
            <small>
              Up to {Number(v.max_payload_kg)} kg ·{" "}
              {v.has_active_pricing ? "live fare card" : "no fare card"}
            </small>
          </button>
        ))}
      </div>

      {market && vehicle ? (
        <FareCardEditor
          key={market.id + vehicle.id}
          market={market}
          vehicle={vehicle}
          actions={actions}
        />
      ) : (
        <p className="dash-empty">Add a market and a vehicle type first.</p>
      )}
    </div>
  );
}

function FareCardEditor({
  market,
  vehicle,
  actions,
}: {
  market: Market;
  vehicle: VehicleType;
  actions: Actions;
}) {
  const [values, setValues] = useState(empty);
  const [km, setKm] = useState(8);

  const card = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, Number(v) || 0]),
  ) as FareCard;
  const invalid = fields.find((f) => {
    const raw = values[f.key];
    const n = Number(raw);
    return raw !== "" && (Number.isNaN(n) || n < 0 || n > f.max);
  });
  const ready = Number(values.base) > 0 && !invalid;
  const minutes = Math.round((km / KMPH) * 60);
  const preview = previewFare(card, km, minutes);

  // One step: confirm, then the backend saves the card and makes it live for new bookings.
  const publish = () =>
    actions.dialog({
      title: `Publish ${vehicle.display_name} fares`,
      body: (
        <p className="muted">
          This becomes the live fare for {vehicle.display_name} in {market.name}{" "}
          for new bookings from now
          {vehicle.has_active_pricing
            ? ", replacing the current one. Booked orders keep the price they were quoted."
            : "."}
        </p>
      ),
      fields: [],
      submitLabel: "Publish",
      submit: async () => {
        const plan = await post<Plan>("/admin/pricing-plans", {
          name: `${market.code} · ${vehicle.display_name} · ${new Date().toLocaleDateString("en-IN")}`,
          market_id: market.id,
          vehicle_type_id: vehicle.id,
          rules: toRules(card),
        });
        await post<Plan>(`/admin/pricing-plans/${plan.id}/activate`, {});
        setValues(empty);
        actions.refresh();
        actions.notify(`${vehicle.display_name} fares are live.`);
      },
    });

  return (
    <div className="pricing-body">
      <DashCard
        title={`Fare card · ${vehicle.display_name} · ${market.name}`}
        sub={
          vehicle.has_active_pricing
            ? "Publishing replaces the live card for new bookings."
            : "No live fare card yet."
        }
      >
        <div className="orders-table-wrap">
          <table className="dash-table pricing-table">
            <thead>
              <tr>
                <th>Component</th>
                <th>Value</th>
                <th>Applies</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.key}>
                  <td>{f.name}</td>
                  <td>
                    <span className="pricing-input">
                      <input
                        inputMode="decimal"
                        aria-label={f.name}
                        aria-invalid={invalid?.key === f.key}
                        value={values[f.key]}
                        onChange={(e) =>
                          setValues({ ...values, [f.key]: e.target.value })
                        }
                      />
                      <small>{f.unit}</small>
                    </span>
                  </td>
                  <td className="drivers-hint">{f.applies}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {invalid && (
          <p className="order-error" role="alert">
            {invalid.name} must be between 0 and {invalid.max}.
          </p>
        )}
        <button
          type="button"
          className="button primary pricing-publish"
          disabled={!ready}
          onClick={publish}
        >
          Publish fare card
        </button>
      </DashCard>

      <DashCard
        title="Fare preview"
        sub={`${km} km, about ${minutes} min at ${KMPH} km/h, one drop.`}
      >
        <div className="dash-segmented" role="group" aria-label="Distance">
          {distances.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={km === d}
              className={km === d ? "active" : ""}
              onClick={() => setKm(d)}
            >
              {d} km
            </button>
          ))}
        </div>
        <dl className="pricing-lines">
          {preview.lines.map((l) => (
            <div key={l.label}>
              <dt>{l.label}</dt>
              <dd>{rupees(l.amount)}</dd>
            </div>
          ))}
        </dl>
        <p className="pricing-total">
          <span>Customer pays</span>
          <strong>{rupees(preview.total)}</strong>
        </p>
        <p className="pricing-driver">
          Driver earns {rupees(preview.driverEarns)}
          {card.commissionPercent
            ? ` after ${card.commissionPercent}% commission (${rupees(preview.commission)})`
            : ""}
        </p>
        <p className="drivers-hint">
          Same formula as the backend pricing engine. Waiting charges are added
          after delivery, so they aren&apos;t in the preview.
        </p>
      </DashCard>
    </div>
  );
}
