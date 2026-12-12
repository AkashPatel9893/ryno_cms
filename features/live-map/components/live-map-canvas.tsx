"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "next-themes";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

export type MapDriver = {
  id: string;
  name: string;
  vehicle: string;
  free: boolean;
  lat: number;
  lng: number;
  heading: string | null;
  currentTripId: string | null;
  activeOrderId: string | null;
  activeOrderLabel: string | null;
  updated: string;
};
export type MapOrder = {
  id: string;
  number: string;
  lat: number;
  lng: number;
  text: string;
};
export type MapSos = {
  id: string;
  number: string;
  lat: number;
  lng: number;
  text: string;
};
export type MapZone = {
  id: string;
  name: string;
  boundary: [number, number][];
};
export type Layers = {
  free: boolean;
  busy: boolean;
  orders: boolean;
  zones: boolean;
  sos: boolean;
};

export const COLORS = {
  free: "#3ecf7a",
  busy: "#5b9dff",
  order: "#f2c94c",
  sos: "#ff5a5f",
  zone: "#f0a37a",
};

/**
 * OpenStreetMap's own tiles: free, no key, fine for a staff console's light use. Dark mode
 * darkens them with a CSS filter (`.live-map-canvas.dark`) so the map matches the theme.
 */
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
/** Bengaluru, used until the first data arrives. */
const START: [number, number] = [12.9716, 77.5946];

function escape(text: string) {
  return text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ] as string,
  );
}

/**
 * The live map. Leaflet is loaded in the browser only (it needs `window`), and the map is
 * created once; each data refresh only redraws the marker layers, so panning and zoom stay.
 */
export function LiveMapCanvas({
  marketId,
  drivers,
  orders,
  sos,
  zones,
  layers,
  selectedOrderId,
  onSelectOrder,
  onInspectTrip,
  focus,
}: {
  marketId: string | null;
  drivers: MapDriver[];
  orders: MapOrder[];
  sos: MapSos[];
  zones: MapZone[];
  layers: Layers;
  selectedOrderId: string | null;
  onSelectOrder: (id: string) => void;
  onInspectTrip?: (driver: MapDriver) => void;
  /** An SOS to centre on and open (from Safety's "Open on live map"). */
  focus: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const tiles = useRef<Leaflet.TileLayer | null>(null);
  const group = useRef<Leaflet.LayerGroup | null>(null);
  const resize = useRef<ResizeObserver | null>(null);
  const fittedMarket = useRef<string | null>(null);
  const focused = useRef<string | null>(null);
  const select = useRef(onSelectOrder);
  const inspectTrip = useRef(onInspectTrip);
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  useEffect(() => {
    select.current = onSelectOrder;
  }, [onSelectOrder]);

  useEffect(() => {
    inspectTrip.current = onInspectTrip;
  }, [onInspectTrip]);

  // Set after hydration: the theme is only known in the browser.
  useEffect(() => {
    box.current?.classList.toggle("dark", dark);
  }, [dark]);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    void import("leaflet")
      .then((mod) => {
        if (cancelled || !box.current || map.current) return;
        L.current = mod;
        map.current = mod
          .map(box.current, { zoomControl: true, attributionControl: true })
          .setView(START, 12);
        group.current = mod.layerGroup().addTo(map.current);
        // Keep tiles filling the box when the layout around it changes.
        resize.current = new ResizeObserver(() =>
          map.current?.invalidateSize(),
        );
        resize.current.observe(box.current);
        // Fire one redraw now that the library is here.
        box.current.dispatchEvent(new Event("leaflet-ready"));
      })
      .catch(() => {
        // Ignore dynamic Leaflet chunk load failures on unmount or offline transitions.
      });
    return () => {
      cancelled = true;
      resize.current?.disconnect();
      resize.current = null;
      map.current?.remove();
      map.current = null;
      tiles.current = null;
      group.current = null;
      fittedMarket.current = null;
      focused.current = null;
    };
  }, []);

  // Street tiles, added once the library is here.
  useEffect(() => {
    const draw = () => {
      if (!L.current || !map.current || tiles.current) return;
      tiles.current = L.current
        .tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 })
        .addTo(map.current);
    };
    draw();
    const el = box.current;
    el?.addEventListener("leaflet-ready", draw);
    return () => el?.removeEventListener("leaflet-ready", draw);
  }, []);

  // Markers and zones, redrawn on every refresh.
  useEffect(() => {
    const draw = () => {
      const lib = L.current;
      const m = map.current;
      const g = group.current;
      if (!lib || !m || !g) return;
      g.clearLayers();
      const points: [number, number][] = [];

      if (layers.zones)
        for (const z of zones) {
          if (z.boundary.length < 3) continue;
          lib
            .polygon(z.boundary, {
              color: COLORS.zone,
              weight: 1.5,
              dashArray: "5 6",
              fillOpacity: 0.06,
            })
            .bindTooltip(escape(z.name), {
              permanent: true,
              direction: "center",
              className: "live-map-zone-label",
            })
            .addTo(g);
          points.push(...z.boundary);
        }

      for (const d of drivers) {
        if (d.free ? !layers.free : !layers.busy) continue;
        const lines = [
          `<strong>${escape(d.name)}</strong>`,
          `${escape(d.vehicle)} · ${d.free ? "Free" : "On delivery"}`,
          d.heading ? `Heading: ${escape(d.heading)}` : null,
          d.activeOrderLabel
            ? `Active trip: ${escape(d.activeOrderLabel)} (click to inspect)`
            : d.currentTripId
              ? `Active trip: ${escape(d.currentTripId.slice(0, 8))} (click to inspect)`
              : null,
          escape(d.updated),
        ].filter(Boolean);

        const marker = lib
          .circleMarker([d.lat, d.lng], {
            radius: 6,
            color: "#111",
            weight: 1,
            fillColor: d.free ? COLORS.free : COLORS.busy,
            fillOpacity: 0.95,
          })
          .bindTooltip(lines.join("<br>"));

        if (d.currentTripId || d.activeOrderId) {
          marker.on("click", () => inspectTrip.current?.(d));
        }
        marker.addTo(g);
        points.push([d.lat, d.lng]);
      }

      if (layers.orders)
        for (const o of orders) {
          const chosen = o.id === selectedOrderId;
          lib
            .circleMarker([o.lat, o.lng], {
              radius: chosen ? 10 : 8,
              color: chosen ? "#fff" : "#111",
              weight: chosen ? 3 : 1,
              fillColor: COLORS.order,
              fillOpacity: 0.95,
            })
            .bindTooltip(
              `<strong>${escape(o.number)}</strong><br>${escape(o.text)}`,
            )
            .on("click", () => select.current(o.id))
            .addTo(g);
          points.push([o.lat, o.lng]);
        }

      if (layers.sos)
        for (const s of sos) {
          lib
            .circleMarker([s.lat, s.lng], {
              radius: 11,
              color: "#fff",
              weight: 2,
              fillColor: COLORS.sos,
              fillOpacity: 1,
              className: "live-map-sos",
            })
            .bindTooltip(
              `<strong>SOS ${escape(s.number)}</strong><br>${escape(s.text)}`,
              // The one opened from Safety stays labelled, also after each refresh.
              { permanent: focus === s.id, direction: "top", offset: [0, -10] },
            )
            .addTo(g);
          points.push([s.lat, s.lng]);
          if (focus === s.id && focused.current !== s.id) {
            focused.current = s.id;
            fittedMarket.current = marketId ?? "__fitted__";
            m.invalidateSize();
            m.setView([s.lat, s.lng], 15);
          }
        }

      // Frame everything once per market; after that leave the view to the operator.
      const fitKey = marketId ?? "__default__";
      if (fittedMarket.current !== fitKey && points.length > 0) {
        fittedMarket.current = fitKey;
        m.invalidateSize();
        m.fitBounds(lib.latLngBounds(points), {
          padding: [30, 30],
          maxZoom: 14,
        });
      }
    };
    draw();
    const el = box.current;
    el?.addEventListener("leaflet-ready", draw);
    return () => el?.removeEventListener("leaflet-ready", draw);
  }, [marketId, drivers, orders, sos, zones, layers, selectedOrderId, focus]);

  return (
    <div
      ref={box}
      className="live-map-canvas"
      role="region"
      aria-label="Live map of drivers, waiting orders and SOS alerts"
    />
  );
}
