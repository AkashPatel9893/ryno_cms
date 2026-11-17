"use client";
import { useState } from "react";
import { post, type Actions, type Order } from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";
import {
  driverName,
  type Driver,
} from "@/features/partners/components/driver-pills";

const reasons = [
  "Manual ops dispatch",
  "Auto dispatch found no driver",
  "Customer asked for this driver",
  "Driver is closest to pickup",
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Assign the selected waiting order to an online driver with the right vehicle. */
export function AssignPanel({
  order,
  drivers,
  actions,
}: {
  order: Order;
  drivers: Driver[] | undefined;
  actions: Actions;
}) {
  const matching = (drivers ?? []).filter(
    (d) => d.current_vehicle?.code === order.vehicle_type.code,
  );
  const [pick, setPick] = useState<string | null>(null);
  const [reason, setReason] = useState(reasons[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = matching.find((d) => d.id === pick) ?? matching[0] ?? null;

  return (
    <DashCard
      title={`Assign ${order.order_number}`}
      sub={`Online drivers with a ${order.vehicle_type.name}.`}
    >
      {!drivers ? (
        <p className="dash-empty">Loading drivers…</p>
      ) : matching.length === 0 ? (
        <p className="dash-empty">
          No online driver has a {order.vehicle_type.name} right now.
        </p>
      ) : (
        <ul className="live-drivers" role="radiogroup" aria-label="Driver">
          {matching.map((d) => {
            const name = driverName(d);
            return (
              <li key={d.id}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={chosen?.id === d.id}
                  className={
                    "live-driver" + (chosen?.id === d.id ? " active" : "")
                  }
                  onClick={() => setPick(d.id)}
                >
                  <span className="live-avatar" aria-hidden="true">
                    {initials(name)}
                  </span>
                  <span className="live-driver-text">
                    <strong>{name}</strong>
                    <small>
                      {d.current_vehicle?.registration_number} ·{" "}
                      {d.rating == null
                        ? "not rated"
                        : `★ ${Number(d.rating).toFixed(1)}`}
                    </small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {chosen && (
        <>
          <label className="live-reason">
            <span>Reason</span>
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {reasons.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {error && (
            <p className="order-error" role="alert">
              {error}
            </p>
          )}
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await post(`/admin/orders/${order.id}/assign`, {
                  driver_id: chosen.id,
                  reason,
                });
                actions.refresh();
                actions.notify(
                  `${driverName(chosen)} assigned to ${order.order_number}.`,
                );
              } catch (e) {
                setError(e instanceof Error ? e.message : "Assign failed.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Assigning…" : `Assign ${driverName(chosen)}`}
          </button>
        </>
      )}
    </DashCard>
  );
}
