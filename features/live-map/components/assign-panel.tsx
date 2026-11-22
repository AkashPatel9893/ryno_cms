"use client";
import { useState } from "react";
import { RotateCw } from "lucide-react";
import {
  dateTime,
  post,
  useApi,
  type Actions,
  type Order,
} from "@/lib/cms/client";
import { DashCard } from "@/components/cms/ops-ui";

type Eligible = {
  driver_id: string;
  name: string;
  registration_number: string;
  rating: string | null;
  rating_count: number;
  trips_today: number;
  distance_meters: number;
  eta_seconds: number;
};
type EligibleResponse = { radius_meters: number; items: Eligible[] };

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

const km = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
const mins = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;

/** Assign the selected waiting order to a free eligible driver (nearest first), or re-run auto dispatch. */
export function AssignPanel({
  order,
  actions,
}: {
  order: Order;
  actions: Actions;
}) {
  const state = useApi<[EligibleResponse]>([
    `/admin/orders/${order.id}/eligible-drivers`,
  ]);
  const eligible = state.data?.[0];
  const [pick, setPick] = useState<string | null>(null);
  const [reason, setReason] = useState(reasons[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen =
    eligible?.items.find((d) => d.driver_id === pick) ??
    eligible?.items[0] ??
    null;

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  const redispatch = () =>
    run(async () => {
      const res = await post<{ search_expires_at: string }>(
        `/admin/orders/${order.id}/redispatch`,
        { reason },
      );
      actions.refresh();
      actions.notify(
        `Auto dispatch restarted for ${order.order_number}. Searching until ${dateTime(res.search_expires_at)}.`,
      );
    });

  return (
    <DashCard
      title={`Assign ${order.order_number}`}
      sub={
        eligible
          ? `Free eligible drivers with a ${order.vehicle_type.name} within ${km(eligible.radius_meters)}, nearest first.`
          : `Free drivers with a ${order.vehicle_type.name}.`
      }
    >
      {!eligible ? (
        <p className="dash-empty">{state.error ?? "Finding drivers…"}</p>
      ) : eligible.items.length === 0 ? (
        <p className="dash-empty">
          No free {order.vehicle_type.name} driver near the pickup. Re-run auto
          dispatch to keep searching.
        </p>
      ) : (
        <ul className="live-drivers" role="radiogroup" aria-label="Driver">
          {eligible.items.map((d) => (
            <li key={d.driver_id}>
              <button
                type="button"
                role="radio"
                aria-checked={chosen?.driver_id === d.driver_id}
                className={
                  "live-driver" +
                  (chosen?.driver_id === d.driver_id ? " active" : "")
                }
                onClick={() => setPick(d.driver_id)}
              >
                <span className="live-avatar" aria-hidden="true">
                  {initials(d.name)}
                </span>
                <span className="live-driver-text">
                  <strong>{d.name}</strong>
                  <small>
                    {km(d.distance_meters)} away · about {mins(d.eta_seconds)} ·{" "}
                    {d.registration_number}
                  </small>
                  <small>
                    {d.rating == null
                      ? "Not rated"
                      : `★ ${Number(d.rating).toFixed(1)} (${d.rating_count})`}{" "}
                    · {d.trips_today} trip{d.trips_today === 1 ? "" : "s"} today
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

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
      <div className="pricing-actions">
        {chosen && (
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await post(`/admin/orders/${order.id}/assign`, {
                  driver_id: chosen.driver_id,
                  reason,
                });
                actions.refresh();
                actions.notify(
                  `${chosen.name} assigned to ${order.order_number}.`,
                );
              })
            }
          >
            {busy ? "Working…" : `Assign ${chosen.name}`}
          </button>
        )}
        <button
          type="button"
          className="button pricing-icon-button"
          disabled={busy}
          onClick={redispatch}
        >
          <RotateCw size={14} aria-hidden="true" /> Re-run auto dispatch
        </button>
      </div>
    </DashCard>
  );
}
