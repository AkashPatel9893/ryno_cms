"use client";

import { useMemo, useState } from "react";
import {
  dateTime,
  post,
  useApi,
  useWorkspace,
  type Actions,
  type Order,
} from "@/lib/cms/client";

type EligibleDriver = {
  driver_id: string;
  name: string;
  registration_number: string;
  rating: string | null;
  rating_count: number;
  trips_today: number;
  distance_meters: number;
  eta_seconds: number;
};

type EligibleResponse = {
  order_id: string;
  radius_meters: number;
  items: EligibleDriver[];
};

type LiveDriverItem = {
  driver_id: string;
  name: string;
  vehicle_id: string | null;
  vehicle_type_id: string;
  status: "FREE" | "ON_DELIVERY";
  current_trip_id: string | null;
};

type LiveDriversResponse = {
  items: LiveDriverItem[];
  count: number;
  truncated: boolean;
};

type PickerOption = {
  driverId: string;
  label: string;
  searchText: string;
};

const km = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
const mins = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;

function DriverPickerBody({
  mode,
  order,
  onSelect,
}: {
  mode: "assign" | "reassign";
  order: Order;
  onSelect: (driverId: string) => void;
}) {
  const { loaded, can } = useWorkspace();
  const canDispatch = loaded && can("dispatch.manage");
  const isAssignableStatus =
    mode === "assign" &&
    (order.status === "SEARCHING_DRIVER" || order.status === "NO_DRIVER_FOUND");

  const eligibleRes = useApi<[EligibleResponse]>(
    isAssignableStatus ? [`/admin/orders/${order.id}/eligible-drivers`] : [],
    isAssignableStatus && canDispatch,
  );

  const liveUrl = order.market_id
    ? `/admin/live/drivers?${new URLSearchParams({
        market_id: order.market_id,
        vehicle_type_id: order.vehicle_type.id,
        status: "FREE",
      })}`
    : "";
  const shouldLoadLive =
    canDispatch &&
    Boolean(liveUrl) &&
    (mode === "reassign" ||
      !isAssignableStatus ||
      Boolean(eligibleRes.error) ||
      (eligibleRes.data != null && eligibleRes.data[0].items.length === 0));

  const liveRes = useApi<[LiveDriversResponse]>(
    liveUrl ? [liveUrl] : [],
    shouldLoadLive,
  );

  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");

  const { options, sourceNote } = useMemo(() => {
    const eligibleItems = eligibleRes.data?.[0]?.items ?? [];
    if (mode === "assign" && eligibleItems.length > 0) {
      return {
        sourceNote: `${eligibleItems.length} eligible ${order.vehicle_type.name} driver${eligibleItems.length === 1 ? "" : "s"} within ${km(eligibleRes.data![0].radius_meters)} (nearest first).`,
        options: eligibleItems.map<PickerOption>((d) => {
          const rating =
            d.rating == null ? "Unrated" : `★ ${Number(d.rating).toFixed(1)}`;
          return {
            driverId: d.driver_id,
            label: `${d.name} · ${d.registration_number} · ${km(d.distance_meters)} (${mins(d.eta_seconds)}) · ${rating}`,
            searchText:
              `${d.name} ${d.registration_number} ${d.driver_id}`.toLowerCase(),
          };
        }),
      };
    }

    const liveItems = (liveRes.data?.[0]?.items ?? []).filter(
      (d) =>
        d.status === "FREE" &&
        (mode !== "reassign" || d.driver_id !== order.assigned_driver_id),
    );
    if (liveItems.length > 0) {
      return {
        sourceNote: `${liveItems.length} free online ${order.vehicle_type.name} driver${liveItems.length === 1 ? "" : "s"} in this market.`,
        options: liveItems.map<PickerOption>((d) => ({
          driverId: d.driver_id,
          label: `${d.name} · Free (${d.driver_id.slice(0, 8)})`,
          searchText: `${d.name} ${d.driver_id}`.toLowerCase(),
        })),
      };
    }

    return { sourceNote: "", options: [] as PickerOption[] };
  }, [
    eligibleRes.data,
    liveRes.data,
    mode,
    order.assigned_driver_id,
    order.vehicle_type.name,
  ]);

  const needle = filter.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      needle ? options.filter((o) => o.searchText.includes(needle)) : options,
    [options, needle],
  );

  const loading =
    (isAssignableStatus && canDispatch && eligibleRes.loading) ||
    (shouldLoadLive && liveRes.loading);

  return (
    <div className="stack" style={{ marginBottom: 14 }}>
      <p className="muted">
        {mode === "assign"
          ? `Manually assign an approved ${order.vehicle_type.name} driver to ${order.order_number}.`
          : `Transfer ${order.order_number} to another free ${order.vehicle_type.name} driver, or leave blank to release it to automatic dispatch.`}
      </p>

      {canDispatch ? (
        <>
          <label>
            <span>Filter available drivers</span>
            <input
              type="search"
              placeholder="Search by driver name, plate or ID"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
          <label>
            <span>
              {mode === "assign"
                ? "Select eligible driver"
                : "Select replacement driver"}
            </span>
            <select
              aria-label={
                mode === "assign"
                  ? "Select eligible driver"
                  : "Select replacement driver"
              }
              value={selectedId}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedId(next);
                onSelect(next);
              }}
              disabled={loading}
            >
              <option value="">
                {loading
                  ? "Loading available drivers…"
                  : mode === "reassign"
                    ? "— Release to automatic dispatch pool (unassign) —"
                    : filtered.length > 0
                      ? "— Choose a driver (or enter UUID below) —"
                      : "— No matching free drivers listed —"}
              </option>
              {filtered.map((opt) => (
                <option key={opt.driverId} value={opt.driverId}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {sourceNote ? (
            <small>{sourceNote}</small>
          ) : !loading ? (
            <small>
              {eligibleRes.error || liveRes.error
                ? "Could not load live drivers. You can still paste a Driver ID (UUID) below."
                : "No free matching drivers found right now. Paste a Driver ID (UUID) below if needed."}
            </small>
          ) : null}
        </>
      ) : (
        <small>
          Live driver suggestions require <code>dispatch.manage</code>. Paste a
          Driver ID (UUID) below.
        </small>
      )}
    </div>
  );
}

/** Order actions that change dispatch or status. Each asks for a reason, which the backend audits. */
export function cancelOrderDialog(actions: Actions, order: Order) {
  actions.dialog({
    title: `Cancel Order ${order.order_number}`,
    body: (
      <p className="muted">
        Cancel order for {order.customer.display_name}. This will trigger
        customer notification and any applicable refund.
      </p>
    ),
    fields: [
      {
        name: "reason_code",
        label: "Cancellation reason",
        required: true,
        options: [
          {
            value: "CUSTOMER_REQUEST",
            label: "Customer requested cancellation",
          },
          { value: "NO_DRIVER_FOUND", label: "No nearby driver found" },
          { value: "FRAUD_ALERT", label: "Suspected fraud or invalid address" },
          { value: "OPS_CANCEL", label: "Operations manual intervention" },
          { value: "OTHER", label: "Other reason" },
        ],
      },
      {
        name: "note",
        label: "Internal operational note (optional, max 1000 chars)",
      },
    ],
    submitLabel: "Confirm cancellation",
    submit: async (form) => {
      const reasonCode = String(form.get("reason_code") || "OPS_CANCEL");
      const note = String(form.get("note") || "").trim();
      if (note.length > 1000)
        throw new Error("Note must be 1000 characters or fewer.");
      await post(`/admin/orders/${order.id}/cancel`, {
        reason_code: reasonCode,
        ...(note ? { note } : {}),
      });
      actions.refresh();
      actions.notify(`Order ${order.order_number} cancelled.`);
    },
  });
}

export function assignDriverDialog(actions: Actions, order: Order) {
  const picked = { driverId: "" };
  actions.dialog({
    title: `Assign Driver to ${order.order_number}`,
    body: (
      <DriverPickerBody
        mode="assign"
        order={order}
        onSelect={(id) => {
          picked.driverId = id;
        }}
      />
    ),
    fields: [
      {
        name: "driver_id",
        label: "Manual Driver ID (UUID fallback)",
        required: false,
        placeholder: "Only needed if not picked from dropdown above",
      },
      {
        name: "reason",
        label: "Assignment reason (3–500 characters)",
        required: true,
        value: "Manual ops dispatch",
      },
    ],
    submitLabel: "Assign driver",
    submit: async (form) => {
      const manualId = String(form.get("driver_id") || "").trim();
      const driverId = manualId || picked.driverId;
      const reason = String(form.get("reason") || "").trim();
      if (!driverId)
        throw new Error("Pick a driver above or enter a Driver ID (UUID).");
      if (reason.length < 3 || reason.length > 500)
        throw new Error("Reason must be between 3 and 500 characters.");
      await post(`/admin/orders/${order.id}/assign`, {
        driver_id: driverId,
        reason,
      });
      actions.refresh();
      actions.notify(`Driver assigned to order ${order.order_number}.`);
    },
  });
}

export function reassignDriverDialog(actions: Actions, order: Order) {
  const picked = { driverId: "" };
  actions.dialog({
    title: `Reassign Order ${order.order_number}`,
    body: (
      <DriverPickerBody
        mode="reassign"
        order={order}
        onSelect={(id) => {
          picked.driverId = id;
        }}
      />
    ),
    fields: [
      {
        name: "driver_id",
        label:
          "Manual Driver ID (UUID fallback — leave blank to release to pool)",
        required: false,
        placeholder: "Optional UUID override",
      },
      {
        name: "reason",
        label: "Reassignment reason (3–500 characters)",
        required: true,
        value: "Driver vehicle breakdown / requested release",
      },
    ],
    submitLabel: "Confirm reassignment",
    submit: async (form) => {
      const manualId = String(form.get("driver_id") || "").trim();
      const driverId = manualId || picked.driverId || null;
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3 || reason.length > 500)
        throw new Error("Reason must be between 3 and 500 characters.");
      await post(`/admin/orders/${order.id}/reassign`, {
        driver_id: driverId,
        reason,
      });
      actions.refresh();
      actions.notify(
        driverId
          ? `Order ${order.order_number} reassigned.`
          : `Driver released; ${order.order_number} returned to automatic dispatch.`,
      );
    },
  });
}

export function redispatchOrderDialog(actions: Actions, order: Order) {
  const isConfirmed = order.status_group === "CONFIRMED";
  actions.dialog({
    title: `Re-dispatch Order ${order.order_number}`,
    body: (
      <p className="muted">
        {isConfirmed
          ? "Release the currently assigned driver before pickup and re-run automatic dispatch for this order."
          : "Re-run automatic driver search for this waiting order using standard dispatch rounds and screening."}
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Re-dispatch reason (3–500 characters)",
        required: true,
        value: isConfirmed
          ? "Release driver and re-run automatic dispatch"
          : "Re-run automatic dispatch search",
      },
    ],
    submitLabel: isConfirmed ? "Release & re-dispatch" : "Re-dispatch order",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3 || reason.length > 500)
        throw new Error("Reason must be between 3 and 500 characters.");
      if (isConfirmed) {
        await post(`/admin/orders/${order.id}/reassign`, {
          driver_id: null,
          reason,
        });
        actions.refresh();
        actions.notify(
          `Driver released and ${order.order_number} returned to automatic dispatch.`,
        );
      } else {
        const res = await post<{ search_expires_at: string }>(
          `/admin/orders/${order.id}/redispatch`,
          { reason },
        );
        actions.refresh();
        actions.notify(
          `Auto dispatch restarted for ${order.order_number}. Searching until ${dateTime(res.search_expires_at)}.`,
        );
      }
    },
  });
}
