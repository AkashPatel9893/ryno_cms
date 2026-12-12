"use client";

import { useEffect, useMemo, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import {
  label,
  number,
  scopeQuery,
  useApi,
  useWorkspace,
  type Order,
  type Page,
  type Period,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { AssignPanel } from "./assign-panel";
import { LiveMapCard, type LiveDriver } from "./live-map-card";

type ActiveTrip = {
  id: string;
  trip_number: string;
  order_id: string;
  driver_id: string;
  status: string;
  attempt_number: number;
  created_at: string;
  driver_name?: string | null;
  driver_number?: string | null;
  order_number?: string | null;
  pickup_label?: string | null;
  drop_label?: string | null;
};
type LiveDrivers = { items: LiveDriver[]; count: number; truncated: boolean };
type VehicleType = { id: string; display_name: string };
type MarketZone = {
  id: string;
  name: string;
  zone_type: string;
  is_active: boolean;
};

type DriverStatusFilter = "ALL" | "FREE" | "ON_DELIVERY";

/** Orders, drivers and trips on this board re-read once a minute while it is open. */
const REFRESH_MS = 60_000;

/** "6m 12s" since a timestamp, ticking with `now`. */
export function waited(since: string, now: number) {
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Recent live window (last 7 days through today in market local date) so the live queue is never trapped in historical reporting periods. */
function liveQueuePeriod(timeZone: string, dayStamp: number): Period {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone });
  const today = new Date(dayStamp);
  const weekAgo = new Date(dayStamp - 7 * 86_400_000);
  return { from: fmt.format(weekAgo), to: fmt.format(today) };
}

export function LiveMapScreen({ actions }: ScreenProps) {
  const { activeMarket, loaded, can } = useWorkspace();
  const market = activeMarket;
  const tz = market?.timezone || "Asia/Kolkata";
  const canDispatch = !loaded || can("dispatch.manage");
  const canOrders = !loaded || can("orders.manage");

  const now = useNow();
  // Bucket to the hour so the query key stays stable across 1s ticks while advancing smoothly across midnight.
  const hourStamp = now - (now % 3_600_000);
  const livePeriod = useMemo(
    () => liveQueuePeriod(tz, hourStamp),
    [tz, hourStamp],
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoneId, setZoneId] = useState("");
  const [vehicleTypeId, setVehicleTypeId] = useState("");
  const [statusFilter, setStatusFilter] = useState<DriverStatusFilter>("ALL");

  // Uses /vehicle-types (any authenticated user) and /admin/markets/{id}/zones (workspace.read) — no pricing.manage needed!
  const vehicleTypesRes = useApi<[VehicleType[]]>(["/vehicle-types"]);
  const zonesRes = useApi<[MarketZone[]]>(
    market ? [`/admin/markets/${market.id}/zones`] : [],
    Boolean(market),
  );
  const zones = useMemo(
    () =>
      (zonesRes.data?.[0] ?? []).filter(
        (z) => z.is_active && z.zone_type !== "RESTRICTED",
      ),
    [zonesRes.data],
  );
  const effectiveZoneId = zones.some((z) => z.id === zoneId) ? zoneId : "";

  const liveDriversUrl = useMemo(() => {
    if (!market) return "";
    const params = new URLSearchParams({ market_id: market.id });
    if (effectiveZoneId) params.set("zone_id", effectiveZoneId);
    if (vehicleTypeId) params.set("vehicle_type_id", vehicleTypeId);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    return `/admin/live/drivers?${params}`;
  }, [market, effectiveZoneId, vehicleTypeId, statusFilter]);

  const waiting = useApi<[Page<Order>]>(
    [
      `/admin/order-register?${scopeQuery(livePeriod, market?.id, {
        status_group: "UNASSIGNED",
        limit: "50",
      })}`,
    ],
    canOrders,
    REFRESH_MS,
  );
  const drivers = useApi<[LiveDrivers]>(
    liveDriversUrl ? [liveDriversUrl] : [],
    Boolean(liveDriversUrl) && canDispatch,
    REFRESH_MS,
  );
  const trips = useApi<[ActiveTrip[]]>(
    ["/admin/active-trips"],
    canOrders,
    REFRESH_MS,
  );

  // Oldest first: the order waiting longest needs a driver most.
  const queue = useMemo(
    () =>
      [...(waiting.data?.[0].items ?? [])].sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      ),
    [waiting.data],
  );
  const current = queue.find((o) => o.id === selectedId) ?? queue[0] ?? null;
  const online = drivers.data?.[0];
  const freeCount = online?.items.filter((d) => d.status === "FREE").length;
  const busyCount = online?.items.filter(
    (d) => d.status === "ON_DELIVERY",
  ).length;
  const vehicleTypes = useMemo(
    () => vehicleTypesRes.data?.[0] ?? [],
    [vehicleTypesRes.data],
  );
  const vehicleName = useMemo(
    () => new Map(vehicleTypes.map((v) => [v.id, v.display_name])),
    [vehicleTypes],
  );
  const updated = Math.max(
    waiting.updatedAt,
    drivers.updatedAt,
    trips.updatedAt,
  );
  const ago = updated ? Math.floor((now - updated) / 1000) : null;
  // Shows the button is working: a refresh takes a few seconds and the board only changes after it.
  const refreshing = useIsFetching({ queryKey: ["cms"] }) > 0;
  const activeTripList = trips.data?.[0] ?? [];

  return (
    <div className="orders">
      <div className="live-head">
        <span className="order-pill good">
          Live{ago != null ? ` · ${ago}s ago` : ""}
        </span>
        <span className="drivers-hint">
          Refreshes every minute · live waiting queue (last 7 days)
          {market ? ` · ${market.name}` : ""}.
        </span>
        <button
          type="button"
          className="dash-button live-refresh"
          onClick={actions.refresh}
          disabled={refreshing}
          aria-busy={refreshing}
        >
          <RefreshCw
            size={13}
            aria-hidden="true"
            className={refreshing ? "motion-safe:animate-spin" : undefined}
          />{" "}
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {canDispatch && (
        <div className="orders-filters" aria-label="Live driver filters">
          <div
            className="dash-segmented"
            role="group"
            aria-label="Driver availability"
          >
            {(
              [
                { value: "ALL", label: "All online" },
                { value: "FREE", label: "Free" },
                { value: "ON_DELIVERY", label: "On delivery" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={statusFilter === opt.value}
                className={statusFilter === opt.value ? "active" : ""}
                onClick={() => setStatusFilter(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Filter drivers by zone"
            value={effectiveZoneId}
            onChange={(e) => setZoneId(e.target.value)}
          >
            <option value="">All zones</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter drivers by vehicle type"
            value={vehicleTypeId}
            onChange={(e) => setVehicleTypeId(e.target.value)}
          >
            <option value="">All vehicle types</option>
            {vehicleTypes.map((v) => (
              <option key={v.id} value={v.id}>
                {v.display_name}
              </option>
            ))}
          </select>
          {(effectiveZoneId || vehicleTypeId || statusFilter !== "ALL") && (
            <button
              type="button"
              className="dash-button"
              onClick={() => {
                setZoneId("");
                setVehicleTypeId("");
                setStatusFilter("ALL");
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      )}

      <div className="orders-cards live-counts">
        <Count
          name="Free drivers"
          tone="good"
          value={canDispatch ? freeCount : undefined}
          placeholder={!canDispatch ? "—" : undefined}
        />
        <Count
          name="On delivery"
          tone="live"
          value={canDispatch ? busyCount : undefined}
          placeholder={!canDispatch ? "—" : undefined}
        />
        <Count
          name="Orders waiting"
          tone="wait"
          value={canOrders ? waiting.data?.[0].total_count : undefined}
          placeholder={!canOrders ? "—" : undefined}
        />
        <Count
          name="Trips on the road"
          tone="live"
          value={canOrders ? activeTripList.length : undefined}
          placeholder={!canOrders ? "—" : undefined}
        />
      </div>

      <div className="live-body">
        <div className="live-main">
          <LiveMapCard
            marketId={market?.id ?? null}
            marketName={market?.name ?? null}
            drivers={online?.items ?? null}
            truncated={online?.truncated ?? false}
            queue={queue}
            trips={activeTripList}
            vehicleName={vehicleName}
            selectedOrderId={current?.id ?? null}
            onSelectOrder={setSelectedId}
            actions={actions}
            now={now}
          />
          {canOrders && (
            <DashCard
              title="Trips on the road"
              sub={
                trips.data ? `${activeTripList.length} in progress` : undefined
              }
            >
              {!trips.data ? (
                <LoadState error={trips.error} retry={actions.refresh} inline />
              ) : activeTripList.length === 0 ? (
                <p className="dash-empty">No trips on the road right now.</p>
              ) : (
                <div className="orders-table-wrap">
                  <table className="dash-table">
                    <thead>
                      <tr>
                        <th>Trip</th>
                        <th>Driver</th>
                        <th>Stage</th>
                        <th>Started</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {activeTripList.map((t) => (
                        <tr key={t.id}>
                          <td className="orders-number">
                            {t.order_number ?? t.trip_number}
                            {t.pickup_label && (
                              <small>
                                {t.pickup_label} → {t.drop_label}
                              </small>
                            )}
                            {t.attempt_number > 1 && (
                              <small>attempt {t.attempt_number}</small>
                            )}
                          </td>
                          <td>
                            {t.driver_name ?? "—"}
                            {t.driver_number && (
                              <small>{t.driver_number}</small>
                            )}
                          </td>
                          <td>
                            <span className="order-pill live">
                              {label(t.status)}
                            </span>
                          </td>
                          <td className="orders-date">
                            {waited(t.created_at, now)} ago
                          </td>
                          <td>
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() =>
                                actions.inspect(
                                  `Order ${t.order_number ?? t.trip_number}`,
                                  `/admin/orders/${t.order_id}`,
                                )
                              }
                            >
                              Open order
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </DashCard>
          )}
        </div>

        <div className="live-side">
          {canOrders && (
            <DashCard
              title="Waiting for a driver"
              action={
                waiting.data && (
                  <span className="order-pill wait">
                    {number(waiting.data[0].total_count)}
                  </span>
                )
              }
            >
              {!waiting.data ? (
                <LoadState
                  error={waiting.error}
                  retry={actions.refresh}
                  inline
                />
              ) : queue.length === 0 ? (
                <p className="dash-empty">
                  Every order has a driver. Nothing waiting.
                </p>
              ) : (
                <ul className="live-queue">
                  {queue.map((o) => {
                    const mins =
                      (now - new Date(o.created_at).getTime()) / 60000;
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          aria-pressed={current?.id === o.id}
                          className={
                            "safety-item" +
                            (current?.id === o.id ? " active" : "")
                          }
                          onClick={() => setSelectedId(o.id)}
                        >
                          <span className="safety-item-top">
                            <strong>{o.order_number}</strong>
                            <span
                              className={
                                "order-pill " + (mins >= 10 ? "bad" : "wait")
                              }
                            >
                              {waited(o.created_at, now)}
                            </span>
                          </span>
                          <small>
                            {o.route.pickup_label} → {o.route.drop_label}
                          </small>
                          <small>{o.vehicle_type.name}</small>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </DashCard>
          )}

          {current && (
            <AssignPanel key={current.id} order={current} actions={actions} />
          )}
        </div>
      </div>
    </div>
  );
}

function Count({
  name,
  value,
  tone,
  placeholder = "…",
}: {
  name: string;
  value: number | undefined;
  tone: string;
  placeholder?: string;
}) {
  return (
    <div className="dash-kpi">
      <span className="dash-kpi-label">
        <span className={"live-dot " + tone} aria-hidden="true" />
        {name}
      </span>
      <strong>{value == null ? placeholder : number(value)}</strong>
    </div>
  );
}
