"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  dateTime,
  label,
  number,
  scopeQuery,
  useApi,
  useEach,
  useWorkspace,
  type Order,
  type Page,
  type Period,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { driversByZone, inside } from "@/features/live-map/geo";
import { type LiveDriver } from "@/features/live-map/components/live-map-card";

type Zone = {
  id: string;
  name: string;
  zone_type: string;
  is_active: boolean;
  boundary: [number | string, number | string][];
};
type ZoneSla = {
  zone_id: string | null;
  median_seconds_to_assign: number | null;
  offer_acceptance_rate: string | null;
  orders: number;
};
type OrderDetail = {
  order: {
    id: string;
    stops: {
      latitude: number | string;
      longitude: number | string;
      sequence_number: number;
    }[];
  };
};
type Expiring = {
  id: string;
  document_type: string;
  driver: { name: string; driver_number: string } | null;
  vehicle_registration: string | null;
  days_left: number;
};
type Enquiry = {
  id: string;
  contact_name: string;
  reason_code: string;
  received_at: string;
};

/** Pickups are only placed in zones for this many waiting orders (one detail call each). */
const MAX_WAITING = 20;

/** "N/A" when the backend has no figure (no orders in that zone yet), never a made-up 0. */
const NA = "N/A";

function seconds(s: number | null) {
  if (s == null) return NA;
  if (s < 1) return "under 1s";
  if (s < 10) return `${s.toFixed(1)}s`;
  return s < 90 ? `${Math.round(s)}s` : `${Math.round(s / 60)}m`;
}

function recentLivePeriod(timeZone: string): Period {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone });
  const now = Date.now();
  return {
    from: fmt.format(new Date(now - 7 * 86_400_000)),
    to: fmt.format(new Date(now)),
  };
}

/**
 * Drivers online right now in the active workspace market (gated on `dispatch.manage`).
 * Uses `useWorkspace().activeMarket` instead of `/admin/markets` so non-pricing admins never 403.
 */
export function useLiveDrivers() {
  const { activeMarket, loaded, can } = useWorkspace();
  const allowed = loaded && can("dispatch.manage");
  const live = useApi<
    [{ items: LiveDriver[]; count: number; truncated: boolean }]
  >(
    activeMarket ? [`/admin/live/drivers?market_id=${activeMarket.id}`] : [],
    Boolean(activeMarket) && allowed,
    30_000,
  );
  return {
    market: activeMarket,
    noMarket: loaded && !activeMarket,
    allowed,
    loaded,
    data: live.data?.[0] ?? null,
    error: allowed ? live.error : null,
  };
}

/** Per serviceable zone: free drivers now, orders waiting now, and dispatch speed for the period. */
export function ZonesNow({
  period,
  retry,
}: {
  period: Period;
  retry: () => void;
}) {
  const { loaded, can } = useWorkspace();
  const canAnalytics = loaded && can("analytics.read");
  const canDispatch = loaded && can("dispatch.manage");
  const canOrders = loaded && can("orders.manage");
  const canZones = loaded && can("workspace.read");

  const live = useLiveDrivers();
  const market = live.market;
  const id = market?.id ?? null;
  const tz = market?.timezone || "Asia/Kolkata";
  const livePeriod = useMemo(() => recentLivePeriod(tz), [tz]);

  const zonesState = useApi<[Zone[]]>(
    id ? [`/admin/markets/${id}/zones`] : [],
    Boolean(id) && canZones && (canAnalytics || canDispatch),
  );
  const slaState = useApi<[{ by_zone: ZoneSla[] }]>(
    id ? [`/admin/analytics/dispatch-sla?${scopeQuery(period, id)}`] : [],
    Boolean(id) && canAnalytics,
  );
  const waiting = useApi<[Page<Order>]>(
    id
      ? [
          `/admin/order-register?${scopeQuery(livePeriod, id, {
            status_group: "UNASSIGNED",
            limit: String(MAX_WAITING),
          })}`,
        ]
      : [],
    Boolean(id) && canOrders && (canAnalytics || canDispatch),
    30_000,
  );
  const details = useEach<OrderDetail>(
    canOrders
      ? (waiting.data?.[0].items ?? []).map((o) => `/admin/orders/${o.id}`)
      : [],
  );

  if (loaded && !canAnalytics && !canDispatch) return null;

  if (live.noMarket)
    return (
      <DashCard title="Zones right now">
        <p className="dash-empty">No market set up yet.</p>
      </DashCard>
    );

  if (
    !zonesState.data ||
    (canDispatch && !live.data && !live.error) ||
    (canAnalytics && !slaState.data && !slaState.error)
  )
    return (
      <DashCard title="Zones right now">
        <LoadState
          error={zonesState.error ?? slaState.error ?? live.error}
          retry={retry}
          inline
        />
      </DashCard>
    );

  const allZones = zonesState.data[0];
  const zones = allZones.filter(
    (z) => z.is_active && z.zone_type !== "RESTRICTED",
  );
  const drivers = live.data ? driversByZone(zones, live.data.items) : null;
  const slaByZone = new Map(
    (slaState.data?.[0].by_zone ?? []).map((z) => [z.zone_id, z]),
  );
  const pickups = (details ?? []).flatMap((d) => {
    const first = [...d.order.stops].sort(
      (a, b) => a.sequence_number - b.sequence_number,
    )[0];
    return first ? [first] : [];
  });
  const waitingIn = (z: Zone) =>
    pickups.filter((p) => inside(p.latitude, p.longitude, z.boundary)).length;
  const total = waiting.data?.[0].total_count ?? 0;
  const asked = Math.min(waiting.data?.[0].items.length ?? 0, MAX_WAITING);
  const missing = details ? asked - pickups.length : 0;

  return (
    <DashCard
      title="Zones right now"
      sub={`${market?.name ?? ""} · drivers and waiting orders now; median assign time and acceptance for the period`}
      action={
        canDispatch || canOrders ? (
          <Link href="/live-map" className="dash-button">
            Live map
          </Link>
        ) : undefined
      }
    >
      {zones.length === 0 ? (
        <p className="dash-empty">No active zones yet.</p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table dash-stack">
            <thead>
              <tr>
                <th>Zone</th>
                <th>Free drivers</th>
                <th>Waiting orders</th>
                <th>Median assign time</th>
                <th>Acceptance</th>
              </tr>
            </thead>
            <tbody>
              {zones.map((z) => {
                const s = slaByZone.get(z.id);
                const free = drivers ? (drivers.get(z.id)?.free ?? 0) : null;
                const wait = !canOrders
                  ? null
                  : !waiting.data
                    ? undefined
                    : waiting.data[0].items.length === 0
                      ? 0
                      : details
                        ? waitingIn(z)
                        : undefined;
                return (
                  <tr key={z.id}>
                    <td>
                      <strong>{z.name}</strong>
                    </td>
                    <td className="orders-num" data-label="Free drivers">
                      {free == null ? "—" : number(free)}
                    </td>
                    <td className="orders-num" data-label="Waiting orders">
                      {wait === null ? (
                        "—"
                      ) : wait === undefined ? (
                        "…"
                      ) : (
                        <span
                          className={
                            free != null && wait > free
                              ? "dash-warn"
                              : wait > 0
                                ? ""
                                : "dash-muted"
                          }
                        >
                          {number(wait)}
                        </span>
                      )}
                    </td>
                    <td className="orders-num" data-label="Median assign time">
                      {canAnalytics
                        ? seconds(s?.median_seconds_to_assign ?? null)
                        : "—"}
                    </td>
                    <td className="orders-num" data-label="Acceptance">
                      {!canAnalytics
                        ? "—"
                        : s?.offer_acceptance_rate != null
                          ? `${Math.round(Number(s.offer_acceptance_rate) * 100)}%`
                          : NA}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {(total > MAX_WAITING || missing > 0 || live.data?.truncated) && (
        <p className="drivers-hint">
          {[
            total > MAX_WAITING &&
              `Waiting orders counts the ${MAX_WAITING} oldest of ${number(total)}.`,
            missing > 0 &&
              `${number(missing)} waiting ${missing === 1 ? "order has" : "orders have"} no pickup location, so ${missing === 1 ? "it is" : "they are"} not counted.`,
            live.data?.truncated && "Only the first drivers are counted.",
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}
      {canAnalytics && zones.some((z) => !slaByZone.get(z.id)?.orders) && (
        <p className="drivers-hint">
          N/A means no orders in that zone in this period yet.
        </p>
      )}
    </DashCard>
  );
}

const DOC_NAMES: Record<string, string> = {
  PUC: "PUC",
  RC: "RC",
  DRIVING_LICENCE: "Driving licence",
  INSURANCE: "Insurance",
  FITNESS: "Fitness",
};

export function ExpiringSoon({ retry }: { retry: () => void }) {
  const { loaded, can } = useWorkspace();
  const allowed = loaded && can("kyc.review");
  const state = useApi<[Page<Expiring>]>(
    ["/admin/documents/expiring?days=15&limit=5"],
    allowed,
  );
  if (loaded && !allowed) return null;
  const page = state.data?.[0];
  return (
    <DashCard
      title="Documents expiring soon"
      sub={
        page
          ? `${number(page.total_count)} in the next 15 days or already expired`
          : undefined
      }
      action={
        <Link href="/partners" className="dash-button">
          All
        </Link>
      }
    >
      {!page ? (
        <LoadState error={state.error} retry={retry} inline />
      ) : page.items.length === 0 ? (
        <p className="dash-empty">Nothing expires in the next 15 days.</p>
      ) : (
        <ul className="dash-list">
          {page.items.map((d) => (
            <li key={d.id}>
              <span>
                <strong>
                  {d.driver?.name ?? d.vehicle_registration ?? "—"}
                </strong>
                <small>
                  {DOC_NAMES[d.document_type] ?? label(d.document_type)}
                </small>
              </span>
              <span
                className={"order-pill " + (d.days_left <= 4 ? "bad" : "wait")}
              >
                {d.days_left < 0
                  ? "Expired"
                  : d.days_left === 0
                    ? "Today"
                    : `${d.days_left} days`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}

export function NewEnquiries({ retry }: { retry: () => void }) {
  const { loaded, can, activeMarket } = useWorkspace();
  const allowed = loaded && can("support.manage");
  const tz = activeMarket?.timezone || "Asia/Kolkata";
  const state = useApi<[Page<Enquiry>]>(
    ["/admin/web-enquiries?status=NEW&limit=5"],
    allowed,
  );
  if (loaded && !allowed) return null;
  const page = state.data?.[0];
  return (
    <DashCard
      title="Web enquiries"
      sub={
        page ? `${number(page.total_count)} new, not picked up yet` : undefined
      }
      action={
        <Link href="/customers" className="dash-button">
          All
        </Link>
      }
    >
      {!page ? (
        <LoadState error={state.error} retry={retry} inline />
      ) : page.items.length === 0 ? (
        <p className="dash-empty">No new enquiries.</p>
      ) : (
        <ul className="dash-list">
          {page.items.map((e) => (
            <li key={e.id}>
              <span>
                <strong>{e.contact_name}</strong>
                <small>{label(e.reason_code)}</small>
              </span>
              <small>{dateTime(e.received_at, tz)}</small>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}
