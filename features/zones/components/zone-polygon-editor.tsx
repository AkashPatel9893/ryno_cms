"use client";

import { useEffect, useMemo, useRef } from "react";
import { useTheme } from "next-themes";
import { Maximize2, Trash2, Undo2 } from "lucide-react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  MAX_BOUNDARY_POINTS,
  extractValidPoints,
  formatBoundary,
  parseBoundary,
  roundCoord,
} from "./zone-boundary";

export type ContextZone = {
  id: string;
  name: string;
  boundary: [number, number][];
};

export type ZonePolygonEditorProps = {
  value: string;
  onChange: (nextText: string) => void;
  zoneType?: string;
  existingZones?: ContextZone[];
  height?: number;
  rows?: number;
  disabled?: boolean;
};

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const DEFAULT_CENTER: [number, number] = [12.9716, 77.5946];
const EMPTY_ZONES: ContextZone[] = [];

/**
 * Interactive Leaflet polygon editor synchronized two-way with a `"lat, lng"` coordinate textarea.
 * Dynamically imported with `ssr: false` from Zones so Leaflet never touches `window` during SSR.
 */
export function ZonePolygonEditor({
  value,
  onChange,
  zoneType = "SERVICEABLE",
  existingZones = EMPTY_ZONES,
  height = 320,
  rows = 5,
  disabled = false,
}: ZonePolygonEditorProps) {
  const box = useRef<HTMLDivElement>(null);
  const L = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const contextLayer = useRef<Leaflet.LayerGroup | null>(null);
  const drawLayer = useRef<Leaflet.LayerGroup | null>(null);
  const resize = useRef<ResizeObserver | null>(null);
  const didInitialFit = useRef(false);

  const validPoints = useMemo(() => extractValidPoints(value), [value]);
  const parsed = useMemo(
    () => (value.trim() ? parseBoundary(value) : null),
    [value],
  );
  const pointsRef = useRef<[number, number][]>(validPoints);
  const onChangeRef = useRef(onChange);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    pointsRef.current = validPoints;
  }, [validPoints]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  useEffect(() => {
    box.current?.classList.toggle("dark", dark);
  }, [dark]);

  // Initialize Leaflet map once on the client.
  useEffect(() => {
    let cancelled = false;
    let rafId: number | null = null;
    void import("leaflet")
      .then((mod) => {
        if (cancelled || !box.current || map.current) return;
        L.current = mod;
        const instance = mod
          .map(box.current, { zoomControl: true, attributionControl: true })
          .setView(DEFAULT_CENTER, 12);
        mod
          .tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 })
          .addTo(instance);
        contextLayer.current = mod.layerGroup().addTo(instance);
        drawLayer.current = mod.layerGroup().addTo(instance);

        instance.on("click", (event: Leaflet.LeafletMouseEvent) => {
          if (disabledRef.current) return;
          const current = pointsRef.current;
          if (current.length >= MAX_BOUNDARY_POINTS) return;
          const next: [number, number][] = [
            ...current,
            [roundCoord(event.latlng.lat), roundCoord(event.latlng.lng)],
          ];
          // Update ref synchronously so rapid back-to-back clicks never drop a vertex before React commits.
          pointsRef.current = next;
          onChangeRef.current(formatBoundary(next));
        });

        map.current = instance;
        resize.current = new ResizeObserver(() =>
          map.current?.invalidateSize(),
        );
        resize.current.observe(box.current);
        // Invalidate once after modal/layout paint so tiles fill immediately.
        rafId = requestAnimationFrame(() => map.current?.invalidateSize());
        box.current.dispatchEvent(new Event("zone-leaflet-ready"));
      })
      .catch(() => {
        // Ignore dynamic Leaflet chunk load failures on unmount or offline transitions.
      });
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resize.current?.disconnect();
      resize.current = null;
      map.current?.remove();
      map.current = null;
      contextLayer.current = null;
      drawLayer.current = null;
      didInitialFit.current = false;
    };
  }, []);

  // Render faint outlines for existing sibling zones in the same market.
  useEffect(() => {
    const renderContext = () => {
      const lib = L.current;
      const group = contextLayer.current;
      if (!lib || !group) return;
      group.clearLayers();
      for (const zone of existingZones) {
        if (!zone.boundary || zone.boundary.length < 3) continue;
        lib
          .polygon(zone.boundary, {
            color: "#94a3b8",
            weight: 1.25,
            dashArray: "4 6",
            fillOpacity: 0.05,
            interactive: false,
          })
          .addTo(group);
      }
    };
    renderContext();
    const el = box.current;
    el?.addEventListener("zone-leaflet-ready", renderContext);
    return () => el?.removeEventListener("zone-leaflet-ready", renderContext);
  }, [existingZones]);

  // Redraw editable polygon, edges, and draggable vertex pins whenever points/type change.
  useEffect(() => {
    const renderShape = () => {
      const lib = L.current;
      const instance = map.current;
      const group = drawLayer.current;
      if (!lib || !instance || !group) return;
      group.clearLayers();

      const strokeColor = zoneType === "RESTRICTED" ? "#ef4444" : "#f97316";

      if (validPoints.length >= 3) {
        lib
          .polygon(validPoints, {
            color: strokeColor,
            weight: 2.25,
            fillColor: strokeColor,
            fillOpacity: 0.2,
          })
          .addTo(group);
      } else if (validPoints.length === 2) {
        lib
          .polyline(validPoints, {
            color: strokeColor,
            weight: 2.25,
            dashArray: "6 5",
          })
          .addTo(group);
      }

      validPoints.forEach(([lat, lng], index) => {
        const icon = lib.divIcon({
          className:
            "zone-vertex-pin" +
            (zoneType === "RESTRICTED" ? " restricted" : ""),
          html: `<span>${index + 1}</span>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        const marker = lib
          .marker([lat, lng], {
            icon,
            draggable: !disabled,
            keyboard: false,
          })
          .bindTooltip(
            disabled
              ? `Point ${index + 1}`
              : `Point ${index + 1} · drag to adjust`,
            { direction: "top", offset: [0, -10] },
          );
        marker.on("click", (event: Leaflet.LeafletMouseEvent) => {
          lib.DomEvent.stopPropagation(event);
        });
        marker.on("dragend", () => {
          if (disabledRef.current) return;
          const pos = marker.getLatLng();
          const current = pointsRef.current;
          if (index < 0 || index >= current.length) return;
          const next = current.map((pt, i) =>
            i === index
              ? ([roundCoord(pos.lat), roundCoord(pos.lng)] as [number, number])
              : pt,
          );
          pointsRef.current = next;
          onChangeRef.current(formatBoundary(next));
        });
        marker.addTo(group);
      });

      // Fit once on mount to either the initial polygon or sibling zones in this market.
      if (!didInitialFit.current) {
        const fitTarget: [number, number][] =
          validPoints.length >= 2
            ? validPoints
            : existingZones.flatMap((z) => z.boundary ?? []);
        if (fitTarget.length >= 2) {
          didInitialFit.current = true;
          instance.invalidateSize();
          instance.fitBounds(lib.latLngBounds(fitTarget), {
            padding: [28, 28],
            maxZoom: 14,
          });
        } else if (validPoints.length === 1) {
          didInitialFit.current = true;
          instance.invalidateSize();
          instance.setView(validPoints[0], 13);
        }
      }
    };

    renderShape();
    const el = box.current;
    el?.addEventListener("zone-leaflet-ready", renderShape);
    return () => el?.removeEventListener("zone-leaflet-ready", renderShape);
  }, [validPoints, zoneType, disabled, existingZones]);

  const handleUndo = () => {
    if (disabled || validPoints.length === 0) return;
    const next = validPoints.slice(0, -1);
    pointsRef.current = next;
    onChange(formatBoundary(next));
  };

  const handleClear = () => {
    if (disabled || !value.trim()) return;
    pointsRef.current = [];
    onChange("");
  };

  const handleFit = () => {
    const lib = L.current;
    const instance = map.current;
    if (!lib || !instance || validPoints.length < 2) return;
    instance.invalidateSize();
    instance.fitBounds(lib.latLngBounds(validPoints), {
      padding: [28, 28],
      maxZoom: 15,
    });
  };

  const strictPoints = Array.isArray(parsed) ? parsed : null;

  return (
    <div className="zone-polygon-editor">
      <div className="zone-polygon-toolbar">
        <span className="zone-polygon-count">
          {validPoints.length === 0
            ? "Click map to place corners"
            : validPoints.length < 3
              ? `${validPoints.length} ${validPoints.length === 1 ? "point" : "points"} (add ${3 - validPoints.length} more)`
              : `${validPoints.length} vertices · polygon closed`}
        </span>
        <div className="zone-polygon-actions">
          {validPoints.length >= 2 && (
            <button
              type="button"
              className="dash-button"
              disabled={disabled}
              onClick={handleFit}
            >
              <Maximize2 size={13} aria-hidden="true" /> Fit shape
            </button>
          )}
          <button
            type="button"
            className="dash-button"
            disabled={disabled || validPoints.length === 0}
            onClick={handleUndo}
          >
            <Undo2 size={13} aria-hidden="true" /> Undo last point
          </button>
          <button
            type="button"
            className="dash-button"
            disabled={disabled || !value.trim()}
            onClick={handleClear}
          >
            <Trash2 size={13} aria-hidden="true" /> Clear shape
          </button>
        </div>
      </div>

      <div
        ref={box}
        className="live-map-canvas zone-polygon-map"
        style={{ height }}
        role="region"
        aria-label="Interactive zone polygon map"
      />

      <label>
        <span>
          Boundary coordinates · one &quot;latitude, longitude&quot; per line
          (3–
          {MAX_BOUNDARY_POINTS} points)
        </span>
        <textarea
          rows={rows}
          disabled={disabled}
          placeholder={"12.9716, 77.5946\n12.9900, 77.6400\n12.9400, 77.6600"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>

      <p
        className={
          "drivers-hint" + (typeof parsed === "string" ? " zones-invalid" : "")
        }
        role={typeof parsed === "string" ? "alert" : undefined}
      >
        {typeof parsed === "string"
          ? parsed
          : strictPoints
            ? `${strictPoints.length} points. Click map to append, drag numbered pins to adjust, or edit lines above.`
            : "Click points around the service area on the map, or paste latitude, longitude lines above."}
      </p>
    </div>
  );
}
