"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import { number, useApi, useEach, type Order } from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";
import {
  COLORS,
  LiveMapCanvas,
  type Layers,
  type MapDriver,
  type MapOrder,
  type MapSos,
  type MapZone,
} from "./live-map-canvas";

export type LiveDriver = {
  driver_id: string;
  name: string;
  vehicle_id: string | null;
  vehicle_type_id: string;
  status: "FREE" | "ON_DELIVERY";
  current_trip_id: string | null;
  position: { lat: number; lng: number } | null;
  heading: number | null;
  last_update_at: string | null;
};
type Stop = {
  latitude: number;
  longitude: number;
  stop_type: string;
  sequence_number: number;
  address_line_1: string;
};
type OrderDetail = { order: { id: string; stops: Stop[] } };
type Incident = {
  id: string;
  incident_number: string;
  order_number: string;
  created_at: string;
};
type IncidentDetail = {
  id: string;
  where_they_are: {
    source: string;
    latitude: number | null;
    longitude: number | null;
    stale: boolean;
  };
};

/** Pickup pins for at most this many waiting orders (one detail call each). */
const MAX_ORDER_PINS = 20;
/** Open SOS alerts re-read once a minute, like the rest of the board. */
const REFRESH_MS = 60_000;

function ago(since: string | null, now: number) {
  if (!since) return "No update yet";
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`;
}

/** The SOS id from `/live-map?sos=<id>` (Safety's "Open on live map"). */
function useFocusFromUrl() {
  return useSyncExternalStore(
    noSubscribe,
    () => new URLSearchParams(window.location.search).get("sos"),
    () => null,
  );
}
const noSubscribe = () => () => {};

export function LiveMapCard({
  marketId,
  marketName,
  drivers,
  truncated,
  queue,
  vehicleName,
  selectedOrderId,
  onSelectOrder,
  now,
}: {
  marketId: string | null;
  marketName: string | null;
  drivers: LiveDriver[] | null;
  truncated: boolean;
  queue: Order[];
  vehicleName: Map<string, string>;
  selectedOrderId: string | null;
  onSelectOrder: (id: string) => void;
  now: number;
}) {
  const focus = useFocusFromUrl();
  const [layers, setLayers] = useState<Layers>({
    free: true,
    busy: true,
    orders: true,
    zones: true,
    sos: true,
  });

  const zones = useApi<[MapZone[]]>(
    marketId ? [`/admin/markets/${marketId}/zones`] : [],
    Boolean(marketId),
  );
  const orderDetails = useEach<OrderDetail>(
    queue.slice(0, MAX_ORDER_PINS).map((o) => `/admin/orders/${o.id}`),
  );
  const sosList = useApi<[{ items: Incident[] }]>(
    ["/admin/incidents?status=OPEN&type=SOS&limit=20"],
    true,
    REFRESH_MS,
  );
  const sosItems = sosList.data?.[0].items ?? [];
  const sosDetails = useEach<IncidentDetail>(
    sosItems.map((i) => `/admin/incidents/${i.id}`),
    REFRESH_MS,
  );

  // The clock ticks every second; only recompute driver labels when the drivers change.
  const driverStamp = drivers ? now - (now % 15_000) : 0;
  const mapDrivers = useMemo<MapDriver[]>(
    () =>
      (drivers ?? []).flatMap((d) =>
        d.position
          ? [
              {
                id: d.driver_id,
                name: d.name,
                vehicle: vehicleName.get(d.vehicle_type_id) ?? "Vehicle",
                free: d.status === "FREE",
                lat: d.position.lat,
                lng: d.position.lng,
                updated: ago(d.last_update_at, driverStamp),
              },
            ]
          : [],
      ),
    [drivers, vehicleName, driverStamp],
  );

  const mapOrders = useMemo<MapOrder[]>(() => {
    const byId = new Map(queue.map((o) => [o.id, o]));
    return (orderDetails ?? []).flatMap((d) => {
      const o = byId.get(d.order.id);
      const pickup = [...d.order.stops].sort(
        (a, b) => a.sequence_number - b.sequence_number,
      )[0];
      if (!o || !pickup || pickup.latitude == null) return [];
      return [
        {
          id: o.id,
          number: o.order_number,
          lat: pickup.latitude,
          lng: pickup.longitude,
          text: `${o.route.pickup_label} → ${o.route.drop_label} · ${o.vehicle_type.name}`,
        },
      ];
    });
  }, [orderDetails, queue]);

  const mapSos = useMemo<MapSos[]>(() => {
    const byId = new Map(sosItems.map((i) => [i.id, i]));
    return (sosDetails ?? []).flatMap((d) => {
      const i = byId.get(d.id);
      const w = d.where_they_are;
      if (!i || w.latitude == null || w.longitude == null) return [];
      return [
        {
          id: d.id,
          number: i.incident_number,
          lat: w.latitude,
          lng: w.longitude,
          text: `Order ${i.order_number}${w.stale ? " · location is old" : w.source === "AT_RAISE" ? " · where it was raised" : ""}`,
        },
      ];
    });
    // sosItems changes identity on every render; its data is covered by sosList.data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sosDetails, sosList.data]);

  const mapZones = useMemo(
    () => (zones.data?.[0] ?? []).filter((z) => z.boundary?.length >= 3),
    [zones.data],
  );

  const free = mapDrivers.filter((d) => d.free).length;
  const chips: {
    key: keyof Layers;
    name: string;
    color: string;
    count: number;
  }[] = [
    { key: "free", name: "Free drivers", color: COLORS.free, count: free },
    {
      key: "busy",
      name: "On delivery",
      color: COLORS.busy,
      count: mapDrivers.length - free,
    },
    {
      key: "orders",
      name: "Waiting orders",
      color: COLORS.order,
      count: mapOrders.length,
    },
    { key: "sos", name: "SOS alerts", color: COLORS.sos, count: mapSos.length },
    { key: "zones", name: "Zones", color: COLORS.zone, count: mapZones.length },
  ];
  const noFix = (drivers ?? []).length - mapDrivers.length;
  const notes = [
    truncated && "showing the first drivers only",
    noFix > 0 && `${number(noFix)} online with no location yet`,
    queue.length > MAX_ORDER_PINS &&
      `pins for the ${MAX_ORDER_PINS} oldest waiting orders`,
  ].filter(Boolean);

  return (
    <DashCard
      title="Live map"
      sub={[marketName, ...notes].filter(Boolean).join(" · ") || undefined}
    >
      <div className="live-map-chips" role="group" aria-label="Show on map">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={layers[c.key]}
            className={"live-map-chip" + (layers[c.key] ? " on" : "")}
            onClick={() => setLayers((l) => ({ ...l, [c.key]: !l[c.key] }))}
          >
            <span
              className={"live-map-swatch" + (c.key === "zones" ? " zone" : "")}
              style={{ ["--swatch" as string]: c.color }}
              aria-hidden="true"
            />
            {c.name}
            <strong>{number(c.count)}</strong>
          </button>
        ))}
      </div>
      <LiveMapCanvas
        drivers={mapDrivers}
        orders={mapOrders}
        sos={mapSos}
        zones={mapZones}
        layers={layers}
        selectedOrderId={selectedOrderId}
        onSelectOrder={onSelectOrder}
        focus={focus}
      />
      <p className="drivers-hint live-map-hint">
        Tap a yellow pin to pick that order for assigning. Hover a dot for the
        driver.
      </p>
    </DashCard>
  );
}
