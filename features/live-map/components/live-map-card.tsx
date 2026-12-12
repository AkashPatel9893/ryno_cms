"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  number,
  useApi,
  useEach,
  useWorkspace,
  type Actions,
  type Order,
} from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";
import { toCoord } from "@/features/live-map/geo";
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
  position: { lat: number | string; lng: number | string } | null;
  heading: number | string | null;
  last_update_at: string | null;
};

export type ActiveTripRef = {
  id: string;
  trip_number: string;
  order_id: string;
  order_number?: string | null;
};

type RawZone = {
  id: string;
  name: string;
  boundary: [number | string, number | string][];
};

type Stop = {
  latitude: number | string;
  longitude: number | string;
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
    latitude: number | string | null;
    longitude: number | string | null;
    stale: boolean;
  };
};

/** Pickup pins for at most this many waiting orders (one detail call each). */
const MAX_ORDER_PINS = 20;
/** Open SOS alerts re-read once a minute, like the rest of the board. */
const REFRESH_MS = 60_000;

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function formatHeading(raw: number | string | null): string | null {
  const deg = toCoord(raw);
  if (deg == null) return null;
  const normalized = ((deg % 360) + 360) % 360;
  const dir = COMPASS[Math.round(normalized / 45) % 8];
  return `${dir} (${Math.round(normalized)}°)`;
}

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
  trips,
  vehicleName,
  selectedOrderId,
  onSelectOrder,
  actions,
  now,
}: {
  marketId: string | null;
  marketName: string | null;
  drivers: LiveDriver[] | null;
  truncated: boolean;
  queue: Order[];
  trips: ActiveTripRef[];
  vehicleName: Map<string, string>;
  selectedOrderId: string | null;
  onSelectOrder: (id: string) => void;
  actions: Actions;
  now: number;
}) {
  const { loaded, can } = useWorkspace();
  const canSafety = loaded && can("safety.manage");
  const canOrders = !loaded || can("orders.manage");

  const focus = useFocusFromUrl();
  const [layers, setLayers] = useState<Layers>({
    free: true,
    busy: true,
    orders: true,
    zones: true,
    sos: true,
  });

  const zones = useApi<[RawZone[]]>(
    marketId ? [`/admin/markets/${marketId}/zones`] : [],
    Boolean(marketId),
  );
  const orderDetails = useEach<OrderDetail>(
    canOrders
      ? queue.slice(0, MAX_ORDER_PINS).map((o) => `/admin/orders/${o.id}`)
      : [],
  );
  const sosList = useApi<[{ items: Incident[] }]>(
    ["/admin/incidents?status=OPEN&type=SOS&limit=20"],
    canSafety,
    REFRESH_MS,
  );
  const sosItems = sosList.data?.[0].items ?? [];
  const sosDetails = useEach<IncidentDetail>(
    canSafety ? sosItems.map((i) => `/admin/incidents/${i.id}`) : [],
    REFRESH_MS,
  );

  const tripById = useMemo(() => new Map(trips.map((t) => [t.id, t])), [trips]);

  // The clock ticks every second; only recompute driver labels when the drivers change.
  const driverStamp = drivers ? now - (now % 15_000) : 0;
  const mapDrivers = useMemo<MapDriver[]>(
    () =>
      (drivers ?? []).flatMap((d) => {
        const lat = toCoord(d.position?.lat);
        const lng = toCoord(d.position?.lng);
        if (lat == null || lng == null) return [];
        const trip = d.current_trip_id
          ? tripById.get(d.current_trip_id)
          : undefined;
        return [
          {
            id: d.driver_id,
            name: d.name,
            vehicle: vehicleName.get(d.vehicle_type_id) ?? "Vehicle",
            free: d.status === "FREE",
            lat,
            lng,
            heading: formatHeading(d.heading),
            currentTripId: d.current_trip_id,
            activeOrderId: trip?.order_id ?? null,
            activeOrderLabel: trip
              ? trip.order_number || trip.trip_number
              : null,
            updated: ago(d.last_update_at, driverStamp),
          },
        ];
      }),
    [drivers, vehicleName, tripById, driverStamp],
  );

  const mapOrders = useMemo<MapOrder[]>(() => {
    const byId = new Map(queue.map((o) => [o.id, o]));
    return (orderDetails ?? []).flatMap((d) => {
      const o = byId.get(d.order.id);
      const pickup = [...d.order.stops].sort(
        (a, b) => a.sequence_number - b.sequence_number,
      )[0];
      const lat = toCoord(pickup?.latitude);
      const lng = toCoord(pickup?.longitude);
      if (!o || lat == null || lng == null) return [];
      return [
        {
          id: o.id,
          number: o.order_number,
          lat,
          lng,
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
      const lat = toCoord(w?.latitude);
      const lng = toCoord(w?.longitude);
      if (!i || lat == null || lng == null) return [];
      return [
        {
          id: d.id,
          number: i.incident_number,
          lat,
          lng,
          text: `Order ${i.order_number}${w.stale ? " · location is old" : w.source === "AT_RAISE" ? " · where it was raised" : ""}`,
        },
      ];
    });
    // sosItems changes identity on every render; its data is covered by sosList.data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sosDetails, sosList.data]);

  const mapZones = useMemo<MapZone[]>(
    () =>
      (zones.data?.[0] ?? []).flatMap((z) => {
        const boundary = (z.boundary ?? []).flatMap<[number, number]>((pt) => {
          const lat = toCoord(pt?.[0]);
          const lng = toCoord(pt?.[1]);
          return lat != null && lng != null ? [[lat, lng]] : [];
        });
        return boundary.length >= 3
          ? [{ id: z.id, name: z.name, boundary }]
          : [];
      }),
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
    ...(canSafety
      ? [
          {
            key: "sos" as const,
            name: "SOS alerts",
            color: COLORS.sos,
            count: mapSos.length,
          },
        ]
      : []),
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
        marketId={marketId}
        drivers={mapDrivers}
        orders={mapOrders}
        sos={mapSos}
        zones={mapZones}
        layers={layers}
        selectedOrderId={selectedOrderId}
        onSelectOrder={onSelectOrder}
        onInspectTrip={(driver) => {
          if (driver.activeOrderId && canOrders) {
            actions.inspect(
              `Order ${driver.activeOrderLabel ?? driver.name}`,
              `/admin/orders/${driver.activeOrderId}`,
            );
          } else if (driver.currentTripId && canOrders) {
            actions.inspect(
              `Trip ${driver.currentTripId.slice(0, 8)} · ${driver.name}`,
              `/trips/${driver.currentTripId}`,
            );
          }
        }}
        focus={focus}
      />
      <p className="drivers-hint live-map-hint">
        Tap a yellow pin to pick that order for assigning. Hover a driver dot
        for heading and status; click a busy driver to inspect their active
        trip.
      </p>
    </DashCard>
  );
}
