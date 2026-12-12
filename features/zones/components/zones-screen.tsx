"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import {
  api,
  label,
  number,
  post,
  useApi,
  useWorkspace,
  type Actions,
  type WorkspaceMarket,
} from "@/lib/cms/client";
import { driversByZone } from "@/features/live-map/geo";
import { type LiveDriver } from "@/features/live-map/components/live-map-card";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";
import {
  createMarketDialog,
  createVehicleTypeDialog,
  editVehicleTypeDialog,
  toggleVehicleTypeDialog,
  uploadVehicleTypeImage,
  removeVehicleTypeImageDialog,
  type VehicleType,
} from "./zone-dialogs";
import {
  MAX_BOUNDARY_POINTS,
  formatBoundary,
  parseBoundary,
} from "./zone-boundary";
import type { ContextZone } from "./zone-polygon-editor";

const ZonePolygonEditor = dynamic(
  () => import("./zone-polygon-editor").then((m) => m.ZonePolygonEditor),
  {
    ssr: false,
    loading: () => (
      <div className="zone-polygon-loading" role="status">
        Loading interactive map…
      </div>
    ),
  },
);

type Zone = {
  id: string;
  market_id: string;
  name: string;
  zone_type: string;
  priority: number;
  is_active: boolean;
  boundary: [number, number][];
};

const MIN_PRIORITY = -1000;
const MAX_PRIORITY = 1000;
const EMPTY_ZONES: Zone[] = [];

function reasonOf(form: FormData) {
  const reason = String(form.get("reason") || "").trim();
  if (reason.length < 3 || reason.length > 500)
    throw new Error("Write a reason (3 to 500 characters).");
  return reason;
}

function isValidPriority(value: number) {
  return (
    Number.isInteger(value) && value >= MIN_PRIORITY && value <= MAX_PRIORITY
  );
}

function editZoneDialog(actions: Actions, zone: Zone) {
  actions.dialog({
    title: `Edit ${zone.name}`,
    body: (
      <p className="muted">
        A paused zone stops taking new bookings from the next request. Trips
        already booked are not affected.
      </p>
    ),
    fields: [
      { name: "name", label: "Zone name", value: zone.name, required: true },
      {
        name: "priority",
        label: "Priority (-1000 to 1000; higher wins where zones overlap)",
        type: "number",
        min: String(MIN_PRIORITY),
        max: String(MAX_PRIORITY),
        step: "1",
        value: String(zone.priority),
      },
      {
        name: "is_active",
        label: "Status",
        value: zone.is_active ? "true" : "false",
        options: [
          { value: "true", label: "Active" },
          { value: "false", label: "Paused" },
        ],
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Save",
    submit: async (form) => {
      const reason = reasonOf(form);
      const name = String(form.get("name") || "").trim();
      const priority = Number(form.get("priority"));
      if (!name || name.length > 100)
        throw new Error("Enter a zone name (1–100 characters).");
      if (!isValidPriority(priority))
        throw new Error(
          `Priority must be a whole number from ${MIN_PRIORITY} to ${MAX_PRIORITY}.`,
        );
      const body: Record<string, unknown> = { reason };
      if (name !== zone.name) body.name = name;
      if (priority !== zone.priority) body.priority = priority;
      const active = form.get("is_active") === "true";
      if (active !== zone.is_active) body.is_active = active;
      if (Object.keys(body).length === 1) throw new Error("Nothing changed.");
      await api(`/admin/zones/${zone.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      actions.refresh();
      actions.notify(`${name} saved.`);
    },
  });
}

function EditZoneShapeModal({
  zone,
  existingZones,
  actions,
  onClose,
}: {
  zone: Zone;
  existingZones: ContextZone[];
  actions: Actions;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [boundary, setBoundary] = useState(() =>
    formatBoundary(zone.boundary ?? []),
  );
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  const parsed = boundary.trim() ? parseBoundary(boundary) : null;
  const points = Array.isArray(parsed) ? parsed : null;
  const trimmedReason = reason.trim();
  const ready =
    points != null && trimmedReason.length >= 3 && trimmedReason.length <= 500;

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (trimmedReason.length < 3 || trimmedReason.length > 500) {
      setError("Write a reason (3 to 500 characters).");
      return;
    }
    const checked = parseBoundary(boundary);
    if (typeof checked === "string") {
      setError(checked);
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/zones/${zone.id}/boundary`, {
        method: "PUT",
        body: JSON.stringify({ boundary: checked, reason: trimmedReason }),
      });
      actions.refresh();
      actions.notify(`Shape of ${zone.name} saved.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save shape.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal zone-shape-modal"
      aria-label={`Change the shape of ${zone.name}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          ) {
            onClose();
          }
        }
      }}
    >
      <div className="panel-heading modal-heading">
        <h2>Change the shape of {zone.name}</h2>
        <button
          type="button"
          className="close"
          aria-label="Close dialog"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <p className="muted">
        Click the map to add vertices, drag pins to reshape, or edit the
        coordinates below (3 to {MAX_BOUNDARY_POINTS} points). Saving replaces
        the whole boundary.
      </p>
      <form className="zones-form mt-3" onSubmit={(e) => void handleSave(e)}>
        <ZonePolygonEditor
          value={boundary}
          onChange={setBoundary}
          zoneType={zone.zone_type}
          existingZones={existingZones}
          height={280}
          rows={4}
          disabled={busy}
        />
        <label>
          <span>Reason (required, 3–500 characters)</span>
          <input
            value={reason}
            maxLength={500}
            required
            disabled={busy}
            placeholder="e.g. Expanded boundary to include Outer Ring Road"
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p className="order-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="button primary"
          disabled={!ready || busy}
        >
          {busy ? "Saving…" : "Save shape"}
        </button>
      </form>
    </dialog>
  );
}

const tabs = ["Service zones", "Vehicle types"] as const;
type Tab = (typeof tabs)[number];

export function ZonesScreen({ actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Service zones");
  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Zones and vehicles views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {tab === "Service zones" ? (
        <ServiceZones actions={actions} />
      ) : (
        <VehicleTypes actions={actions} />
      )}
    </div>
  );
}

function ServiceZones({ actions }: { actions: Actions }) {
  const {
    markets: list,
    activeMarket: market,
    setMarketId,
    loaded: workspaceLoaded,
    error: workspaceError,
    can,
  } = useWorkspace();

  const [editingShapeZone, setEditingShapeZone] = useState<Zone | null>(null);
  const canManagePricing = can("pricing.manage");
  const canDispatch = can("dispatch.manage");

  const zones = useApi<[Zone[]]>(
    market ? [`/admin/markets/${market.id}/zones`] : [],
    Boolean(market),
  );
  const marketZones = useMemo(
    () => zones.data?.[0] ?? EMPTY_ZONES,
    [zones.data],
  );
  const editingSiblingZones = useMemo(
    () =>
      editingShapeZone
        ? marketZones.filter((z) => z.id !== editingShapeZone.id)
        : EMPTY_ZONES,
    [marketZones, editingShapeZone],
  );
  const live = useApi<[{ items: LiveDriver[]; truncated: boolean }]>(
    market && canDispatch ? [`/admin/live/drivers?market_id=${market.id}`] : [],
    Boolean(market && canDispatch),
    30_000,
  );
  const online =
    canDispatch && zones.data && live.data
      ? driversByZone(zones.data[0], live.data[0].items)
      : null;

  if (!workspaceLoaded)
    return <LoadState error={workspaceError} retry={actions.refresh} />;

  return (
    <div className="pricing-body">
      <DashCard
        title={market ? `Service zones · ${market.name}` : "Service zones"}
        sub="Bookings are accepted when the pickup falls inside a serviceable zone."
        action={
          <div className="zones-head-actions">
            {list.length > 1 && (
              <select
                aria-label="Market"
                className="zones-select"
                value={market?.id ?? ""}
                onChange={(e) => setMarketId(e.target.value)}
              >
                {list.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
              </select>
            )}
            {canManagePricing && (
              <button
                type="button"
                className="dash-button"
                onClick={() => createMarketDialog(actions)}
              >
                <Plus size={13} aria-hidden="true" /> Market
              </button>
            )}
          </div>
        }
      >
        {!market ? (
          <p className="dash-empty orders-empty">
            No markets yet.
            {canManagePricing ? " Add one to start." : ""}
          </p>
        ) : !zones.data ? (
          <LoadState error={zones.error} retry={actions.refresh} />
        ) : zones.data[0].length === 0 ? (
          <p className="dash-empty orders-empty">
            No zones in {market.name} yet, so nothing can be booked there.
          </p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Zone</th>
                  <th>Type</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Drivers online</th>
                  {canManagePricing && <th aria-label="Actions" />}
                </tr>
              </thead>
              <tbody>
                {zones.data[0].map((z) => (
                  <tr key={z.id}>
                    <td>
                      <strong>{z.name}</strong>
                    </td>
                    <td>
                      <span
                        className={
                          "order-pill " +
                          (z.zone_type === "RESTRICTED" ? "bad" : "live")
                        }
                      >
                        {z.zone_type === "RESTRICTED"
                          ? "Restricted"
                          : "Serviceable"}
                      </span>
                    </td>
                    <td className="orders-num">{z.priority}</td>
                    <td>
                      <span
                        className={"order-pill " + (z.is_active ? "good" : "")}
                      >
                        {z.is_active ? "Active" : "Paused"}
                      </span>
                    </td>
                    <td className="orders-num">
                      {!canDispatch
                        ? "—"
                        : online
                          ? number(online.get(z.id)?.online ?? 0)
                          : live.error
                            ? "—"
                            : "…"}
                      {online && (online.get(z.id)?.online ?? 0) > 0 && (
                        <small>
                          {number(online.get(z.id)?.free ?? 0)} free
                        </small>
                      )}
                    </td>
                    {canManagePricing && (
                      <td>
                        <div className="zones-head-actions">
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => editZoneDialog(actions, z)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => setEditingShapeZone(z)}
                          >
                            Shape
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="drivers-hint">
          Higher priority wins where zones overlap. A restricted zone blocks
          pickups inside it.{" "}
          {canDispatch
            ? `Drivers online updates every 30 seconds${live.data?.[0].truncated ? " (only the first drivers are counted)" : ""}.`
            : "Live driver counts require dispatch.manage."}
        </p>
      </DashCard>

      {market && canManagePricing && (
        <AddZone
          market={market}
          existingZones={marketZones}
          actions={actions}
        />
      )}

      {editingShapeZone && (
        <EditZoneShapeModal
          key={editingShapeZone.id}
          zone={editingShapeZone}
          existingZones={editingSiblingZones}
          actions={actions}
          onClose={() => setEditingShapeZone(null)}
        />
      )}
    </div>
  );
}

function AddZone({
  market,
  existingZones,
  actions,
}: {
  market: WorkspaceMarket;
  existingZones: ContextZone[];
  actions: Actions;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState("SERVICEABLE");
  const [priority, setPriority] = useState("0");
  const [boundary, setBoundary] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const parsed = boundary.trim() ? parseBoundary(boundary) : null;
  const points = Array.isArray(parsed) ? parsed : null;
  const priorityNum = Number(priority);
  const priorityValid = priority.trim() !== "" && isValidPriority(priorityNum);
  const trimmedReason = reason.trim();
  const reasonError =
    trimmedReason.length > 0 &&
    (trimmedReason.length < 3 || trimmedReason.length > 500)
      ? "Reason must be 3 to 500 characters (or leave blank)."
      : "";
  const priorityError =
    priority.trim() !== "" && !priorityValid
      ? `Priority must be a whole number from ${MIN_PRIORITY} to ${MAX_PRIORITY}.`
      : "";
  const ready =
    name.trim().length > 0 && points != null && priorityValid && !reasonError;

  return (
    <DashCard title="Add zone" sub={`New zone in ${market.name}.`}>
      <form
        className="zones-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ready || !points) return;
          setBusy(true);
          setError("");
          try {
            const payload: Record<string, unknown> = {
              name: name.trim(),
              zone_type: type,
              priority: priorityNum,
              boundary: points,
            };
            if (trimmedReason) payload.reason = trimmedReason;
            await post(`/admin/markets/${market.id}/zones`, payload);
            setName("");
            setBoundary("");
            setReason("");
            actions.refresh();
            actions.notify(`Zone ${name.trim()} added to ${market.name}.`);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not add.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          <span>Zone name</span>
          <input
            value={name}
            maxLength={100}
            placeholder="e.g. Hebbal"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="zones-form-row">
          <label>
            <span>Type</span>
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="SERVICEABLE">Serviceable</option>
              <option value="RESTRICTED">Restricted (no pickups)</option>
            </select>
          </label>
          <label>
            <span>Priority (-1000 to 1000)</span>
            <input
              type="number"
              min={MIN_PRIORITY}
              max={MAX_PRIORITY}
              step={1}
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            />
          </label>
        </div>
        {priorityError && (
          <p className="order-error" role="alert">
            {priorityError}
          </p>
        )}
        <ZonePolygonEditor
          value={boundary}
          onChange={setBoundary}
          zoneType={type}
          existingZones={existingZones}
          height={320}
          rows={5}
          disabled={busy}
        />
        <label>
          <span>Reason (optional, 3–500 characters for audit log)</span>
          <input
            value={reason}
            maxLength={500}
            placeholder="e.g. Launch serviceability in North Bengaluru"
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {reasonError && (
          <p className="order-error" role="alert">
            {reasonError}
          </p>
        )}
        {error && (
          <p className="order-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="button primary"
          disabled={!ready || busy}
        >
          {busy ? "Adding…" : "Add zone"}
        </button>
      </form>
    </DashCard>
  );
}

function formatCargoDimensions(v: VehicleType): string {
  const { cargo_length_cm: l, cargo_width_cm: w, cargo_height_cm: h } = v;
  if (l == null && w == null && h == null) return "—";
  return `${l ?? "—"} × ${w ?? "—"} × ${h ?? "—"}`;
}

function VehicleTypes({ actions }: { actions: Actions }) {
  const { can, loaded } = useWorkspace();
  const canManagePricing = can("pricing.manage");
  const endpoint = canManagePricing ? "/admin/vehicle-types" : "/vehicle-types";
  const state = useApi<[VehicleType[]]>([endpoint], loaded);
  if (!loaded || !state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const vehicles = state.data[0];

  return (
    <DashCard
      title="Vehicle types"
      sub={
        canManagePricing
          ? "Every vehicle customers can book, in app display order."
          : "Active bookable vehicle types (read-only; pricing.manage required to view inactive types or edit)."
      }
      action={
        canManagePricing ? (
          <button
            type="button"
            className="button primary drivers-small button-icon"
            onClick={() => createVehicleTypeDialog(actions)}
          >
            <Plus size={13} aria-hidden="true" /> Add vehicle type
          </button>
        ) : undefined
      }
    >
      <div className="orders-table-wrap">
        <table className="dash-table">
          <thead>
            <tr>
              <th>Image</th>
              <th>Vehicle</th>
              <th>Code</th>
              <th>Order</th>
              <th>Max load</th>
              <th>Cargo size (L × W × H cm)</th>
              <th>Papers</th>
              {canManagePricing && <th>Fare card</th>}
              <th>Status</th>
              {canManagePricing && <th />}
            </tr>
          </thead>
          <tbody>
            {vehicles.map((v) => (
              <tr key={v.id}>
                <td>
                  {v.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={v.image_url}
                      alt={v.display_name}
                      width={64}
                      height={44}
                      style={{ objectFit: "contain" }}
                    />
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  <strong>{v.display_name}</strong>
                  <small>{label(v.category)}</small>
                </td>
                <td>
                  <code className="customers-code">{v.code}</code>
                </td>
                <td className="orders-num">{v.sort_order ?? "—"}</td>
                <td className="orders-num">{Number(v.max_payload_kg)} kg</td>
                <td className="orders-num">{formatCargoDimensions(v)}</td>
                <td>
                  <small>
                    {[
                      v.requires_commercial_permit && "Permit",
                      v.requires_fitness_certificate && "Fitness",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "None"}
                  </small>
                </td>
                {canManagePricing && (
                  <td>
                    <span
                      className={
                        "order-pill " + (v.has_active_pricing ? "good" : "bad")
                      }
                    >
                      {v.has_active_pricing ? "Set" : "Missing"}
                    </span>
                  </td>
                )}
                <td>
                  <span className={"order-pill " + (v.is_active ? "good" : "")}>
                    {v.is_active ? "Active" : "Inactive"}
                  </span>
                </td>
                {canManagePricing && (
                  <td>
                    <div className="drivers-row-actions">
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => editVehicleTypeDialog(actions, v)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => uploadVehicleTypeImage(actions, v)}
                      >
                        Upload image
                      </button>
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => removeVehicleTypeImageDialog(actions, v)}
                      >
                        Remove image
                      </button>
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() => toggleVehicleTypeDialog(actions, v)}
                      >
                        {v.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canManagePricing && (
        <p className="drivers-hint">
          A vehicle type can&apos;t be activated until it has a market-level
          fare card on the{" "}
          <Link href="/pricing" className="zones-link">
            Pricing
          </Link>{" "}
          screen.
        </p>
      )}
    </DashCard>
  );
}
