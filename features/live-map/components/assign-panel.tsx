"use client";

import { useState } from "react";
import { RotateCw } from "lucide-react";
import {
  dateTime,
  post,
  useApi,
  useWorkspace,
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

const PRESET_REASONS = [
  "Manual ops dispatch",
  "Auto dispatch found no driver",
  "Customer asked for this driver",
  "Driver is closest to pickup",
];
const CUSTOM_REASON = "__CUSTOM__";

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
  const { loaded, can, activeMarket } = useWorkspace();
  const canDispatch = !loaded || can("dispatch.manage");
  const canOrders = !loaded || can("orders.manage");
  const tz = activeMarket?.timezone || "Asia/Kolkata";

  const state = useApi<[EligibleResponse]>(
    [`/admin/orders/${order.id}/eligible-drivers`],
    canDispatch,
  );
  const eligible = state.data?.[0];
  const [pick, setPick] = useState<string | null>(null);
  const [reasonChoice, setReasonChoice] = useState(PRESET_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen =
    eligible?.items.find((d) => d.driver_id === pick) ??
    eligible?.items[0] ??
    null;

  const effectiveReason = (
    reasonChoice === CUSTOM_REASON ? customReason : reasonChoice
  ).trim();
  const reasonInvalid =
    effectiveReason.length < 3 || effectiveReason.length > 500;

  async function run(task: () => Promise<void>) {
    if (reasonInvalid) {
      setError("Reason must be between 3 and 500 characters.");
      return;
    }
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
        { reason: effectiveReason },
      );
      actions.refresh();
      actions.notify(
        `Auto dispatch restarted for ${order.order_number}. Searching until ${dateTime(res.search_expires_at, tz)}.`,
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
      {!canDispatch ? (
        <p className="dash-empty">
          Eligible driver lookup requires <code>dispatch.manage</code>.
        </p>
      ) : !eligible ? (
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
        <select
          value={reasonChoice}
          onChange={(e) => setReasonChoice(e.target.value)}
        >
          {PRESET_REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
          <option value={CUSTOM_REASON}>Custom reason…</option>
        </select>
      </label>
      {reasonChoice === CUSTOM_REASON && (
        <label className="live-reason">
          <span>Custom dispatch reason (3–500 chars)</span>
          <input
            type="text"
            maxLength={500}
            placeholder="Enter why you are assigning or re-dispatching"
            value={customReason}
            onChange={(e) => setCustomReason(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="order-error" role="alert">
          {error}
        </p>
      )}
      <div className="pricing-actions">
        {chosen && canOrders && (
          <button
            type="button"
            className="button primary"
            disabled={busy || reasonInvalid}
            onClick={() =>
              run(async () => {
                await post(`/admin/orders/${order.id}/assign`, {
                  driver_id: chosen.driver_id,
                  reason: effectiveReason,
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
        {canDispatch && (
          <button
            type="button"
            className="button pricing-icon-button"
            disabled={busy || reasonInvalid}
            onClick={redispatch}
          >
            <RotateCw size={14} aria-hidden="true" /> Re-run auto dispatch
          </button>
        )}
      </div>
    </DashCard>
  );
}
