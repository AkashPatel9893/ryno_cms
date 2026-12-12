"use client";
import { useState } from "react";
import { useApi, useWorkspace } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import {
  FareCardEditor,
  type VehicleType,
  type ZoneOption,
} from "./fare-card-editor";
import { SurgeRules, TipSettings } from "./surge-and-tips";
import { BookingLists } from "./booking-lists";

export function PricingScreen({ actions }: ScreenProps) {
  const {
    activeMarket: market,
    loaded: workspaceLoaded,
    error: workspaceError,
  } = useWorkspace();
  const vehiclesState = useApi<[VehicleType[]]>(["/admin/vehicle-types"]);
  const zonesState = useApi<[ZoneOption[]]>(
    market ? [`/admin/markets/${market.id}/zones`] : [],
    Boolean(market),
  );

  const [vehicleId, setVehicleId] = useState("");
  const [zoneId, setZoneId] = useState("");

  if (!workspaceLoaded || !vehiclesState.data) {
    return (
      <LoadState
        error={vehiclesState.error ?? workspaceError}
        retry={actions.refresh}
      />
    );
  }

  const vehicles = vehiclesState.data[0];
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];
  const unpriced = vehicles.filter((v) => !v.has_active_pricing);
  const serviceableZones = (zonesState.data?.[0] ?? []).filter(
    (z) => z.zone_type === "SERVICEABLE",
  );
  const selectedZone = serviceableZones.find((z) => z.id === zoneId) ?? null;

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

      {market && (
        <div className="pricing-pickers">
          <label>
            <span>Market</span>
            <input
              type="text"
              readOnly
              aria-label="Active market"
              value={`${market.name} (${market.code} · ${market.currency})`}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-3 py-1.5 text-sm text-[var(--ink)]"
            />
          </label>
          <label>
            <span>Fare card zone scope</span>
            <select
              aria-label="Fare card zone scope"
              value={selectedZone?.id ?? ""}
              onChange={(e) => setZoneId(e.target.value)}
            >
              <option value="">Market default</option>
              {serviceableZones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                  {z.is_active ? "" : " (paused)"}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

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
            key={`${market.id}:${selectedZone?.id ?? "market"}:${vehicle.id}`}
            market={market}
            zone={selectedZone}
            vehicle={vehicle}
            actions={actions}
          />
          <div className="pricing-body">
            <SurgeRules
              key={`surge:${market.id}`}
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
