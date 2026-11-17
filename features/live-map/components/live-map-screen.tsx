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
import {
  driverName,
  type Driver,
} from "@/features/partners/components/driver-pills";
import { AssignPanel } from "./assign-panel";

type ActiveTrip = {
  id: string;
  trip_number: string;
  order_id: string;
  driver_id: string;
  status: string;
  attempt_number: number;
  created_at: string;
};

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
  const drivers = useApi<[Page<Driver>, Page<Driver>]>(
    [
      "/admin/drivers?availability=AVAILABLE&limit=100",
      "/admin/drivers?availability=ASSIGNED&limit=100",
    ],
    true,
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
  const free = drivers.data?.[0];
  const busy = drivers.data?.[1];
  const names = new Map(
    [...(free?.items ?? []), ...(busy?.items ?? [])].map((d) => [
      d.id,
      driverName(d),
    ]),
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
        <Count name="Free drivers" tone="good" value={free?.total_count} />
        <Count name="On delivery" tone="live" value={busy?.total_count} />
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
                          {t.trip_number}
                          {t.attempt_number > 1 && (
                            <small>attempt {t.attempt_number}</small>
                          )}
                        </td>
                        <td>{names.get(t.driver_id) ?? "—"}</td>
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
                                `Trip ${t.trip_number}`,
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
            <AssignPanel
              key={current.id}
              order={current}
              drivers={free?.items}
              actions={actions}
            />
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
