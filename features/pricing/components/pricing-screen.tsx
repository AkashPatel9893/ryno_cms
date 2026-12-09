"use client";
import { useState } from "react";
import { useApi } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import {
  FareCardEditor,
  type Market,
  type VehicleType,
} from "./fare-card-editor";
import { SurgeRules, TipSettings } from "./surge-and-tips";
import { BookingLists } from "./booking-lists";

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
        <>
          <FareCardEditor
            key={market.id + vehicle.id}
            market={market}
            vehicle={vehicle}
            actions={actions}
          />
          <div className="pricing-body">
            <SurgeRules
              key={"surge" + market.id}
              market={market}
              vehicles={vehicles}
              actions={actions}
            />
            <TipSettings market={market} actions={actions} />
          </div>
          <BookingLists market={market} vehicle={vehicle} actions={actions} />
        </>
      ) : (
        <p className="dash-empty">Add a market and a vehicle type first.</p>
      )}
    </div>
  );
}
