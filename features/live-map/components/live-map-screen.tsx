"use client";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  label,
  number,
  query,
  useApi,
  type Order,
  type Page,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import { AssignPanel } from "./assign-panel";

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
type LiveDriver = {
  driver_id: string;
  name: string;
  vehicle_type_id: string;
  status: "FREE" | "ON_DELIVERY";
  current_trip_id: string | null;
  position: { lat: number; lng: number } | null;
  last_update_at: string | null;
};
type LiveDrivers = { items: LiveDriver[]; count: number; truncated: boolean };
type Market = { id: string; name: string };
type VehicleType = { id: string; display_name: string };

/** Everything on this board re-reads every 15 seconds while it is open. */
const REFRESH_MS = 15_000;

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

export function LiveMapScreen({ period, actions }: ScreenProps) {
  const now = useNow();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const waiting = useApi<[Page<Order>]>(
    [
      `/admin/order-register?${query(period, { status_group: "UNASSIGNED", limit: "50" })}`,
    ],
    true,
    REFRESH_MS,
  );
  const meta = useApi<[Market[], VehicleType[]]>([
    "/admin/markets",
    "/admin/vehicle-types",
  ]);
  const market = meta.data?.[0][0];
  const drivers = useApi<[LiveDrivers]>(
    market ? [`/admin/live/drivers?market_id=${market.id}`] : [],
    Boolean(market),
    REFRESH_MS,
  );
  const trips = useApi<[ActiveTrip[]]>(
    ["/admin/active-trips"],
    true,
    REFRESH_MS,
  );

  // Oldest first: the order waiting longest needs a driver most.
  const queue = [...(waiting.data?.[0].items ?? [])].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const current = queue.find((o) => o.id === selectedId) ?? queue[0] ?? null;
  const online = drivers.data?.[0];
  const freeCount = online?.items.filter((d) => d.status === "FREE").length;
  const busyCount = online?.items.filter(
    (d) => d.status === "ON_DELIVERY",
  ).length;
  const vehicleName = new Map(
    (meta.data?.[1] ?? []).map((v) => [v.id, v.display_name]),
  );
  const updated = Math.max(
    waiting.updatedAt,
    drivers.updatedAt,
    trips.updatedAt,
  );
  const ago = updated ? Math.floor((now - updated) / 1000) : null;

  return (
    <div className="orders">
      <div className="live-head">
        <span className="order-pill good">
          Live{ago != null ? ` · ${ago}s ago` : ""}
        </span>
        <span className="drivers-hint">Refreshes every 15 seconds.</span>
        <button
          type="button"
          className="dash-button live-refresh"
          onClick={actions.refresh}
        >
          <RefreshCw size={13} aria-hidden="true" /> Refresh
        </button>
      </div>

      <div className="orders-cards live-counts">
        <Count name="Free drivers" tone="good" value={freeCount} />
        <Count name="On delivery" tone="live" value={busyCount} />
        <Count
          name="Orders waiting"
          tone="wait"
          value={waiting.data?.[0].total_count}
        />
        <Count
          name="Trips on the road"
          tone="live"
          value={trips.data?.[0].length}
        />
      </div>

      <div className="live-body">
        <div className="live-main">
          <DashCard
            title="Trips on the road"
            sub={trips.data ? `${trips.data[0].length} in progress` : undefined}
          >
            {!trips.data ? (
              <LoadState error={trips.error} retry={actions.refresh} />
            ) : trips.data[0].length === 0 ? (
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
                    {trips.data[0].map((t) => (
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
                          {t.driver_number && <small>{t.driver_number}</small>}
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

          <DashCard
            title="Online drivers"
            sub={
              online
                ? `${online.count} online${online.truncated ? " (showing the first ones)" : ""}${market ? ` in ${market.name}` : ""}`
                : undefined
            }
          >
            {!online ? (
              <LoadState
                error={drivers.error ?? meta.error}
                retry={actions.refresh}
              />
            ) : online.items.length === 0 ? (
              <p className="dash-empty">No drivers online right now.</p>
            ) : (
              <div className="orders-table-wrap">
                <table className="dash-table">
                  <thead>
                    <tr>
                      <th>Driver</th>
                      <th>Vehicle</th>
                      <th>Status</th>
                      <th>Last location</th>
                    </tr>
                  </thead>
                  <tbody>
                    {online.items.map((d) => (
                      <tr key={d.driver_id}>
                        <td>
                          <strong>{d.name}</strong>
                        </td>
                        <td>{vehicleName.get(d.vehicle_type_id) ?? "—"}</td>
                        <td>
                          <span
                            className={
                              "order-pill " +
                              (d.status === "FREE" ? "good" : "live")
                            }
                          >
                            {d.status === "FREE" ? "Free" : "On delivery"}
                          </span>
                        </td>
                        <td className="orders-date">
                          {d.position ? (
                            <a
                              className="zones-link"
                              href={`https://www.google.com/maps?q=${d.position.lat},${d.position.lng}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {d.position.lat.toFixed(4)},{" "}
                              {d.position.lng.toFixed(4)}
                            </a>
                          ) : (
                            "No fix yet"
                          )}
                          {d.last_update_at && (
                            <small>{waited(d.last_update_at, now)} ago</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DashCard>
        </div>

        <div className="live-side">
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
              <LoadState error={waiting.error} retry={actions.refresh} />
            ) : queue.length === 0 ? (
              <p className="dash-empty">
                Every order has a driver. Nothing waiting.
              </p>
            ) : (
              <ul className="live-queue">
                {queue.map((o) => {
                  const mins = (now - new Date(o.created_at).getTime()) / 60000;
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
}: {
  name: string;
  value: number | undefined;
  tone: string;
}) {
  return (
    <div className="dash-kpi">
      <span className="dash-kpi-label">
        <span className={"live-dot " + tone} aria-hidden="true" />
        {name}
      </span>
      <strong>{value == null ? "…" : number(value)}</strong>
    </div>
  );
}
