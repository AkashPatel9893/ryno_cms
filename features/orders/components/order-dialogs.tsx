import { post, type Actions, type Order } from "@/lib/cms/client";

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
        label: "Internal operational note (optional)",
      },
    ],
    submitLabel: "Confirm cancellation",
    submit: async (form) => {
      const reasonCode = String(form.get("reason_code") || "OPS_CANCEL");
      const note = String(form.get("note") || "").trim();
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
  actions.dialog({
    title: `Assign Driver to ${order.order_number}`,
    body: (
      <p className="muted">
        Manually assign an approved driver to this unassigned booking.
      </p>
    ),
    fields: [
      {
        name: "driver_id",
        label: "Driver ID (UUID)",
        required: true,
      },
      {
        name: "reason",
        label: "Assignment reason",
        required: true,
        value: "Manual ops dispatch",
      },
    ],
    submitLabel: "Assign driver",
    submit: async (form) => {
      const driverId = String(form.get("driver_id") || "").trim();
      const reason = String(form.get("reason") || "").trim();
      if (!driverId) throw new Error("Driver ID is required.");
      if (reason.length < 3)
        throw new Error("Reason must be at least 3 characters.");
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
  actions.dialog({
    title: `Reassign Order ${order.order_number}`,
    body: (
      <p className="muted">
        Transfer this order to another driver, or leave driver empty to release
        it to the pool.
      </p>
    ),
    fields: [
      {
        name: "driver_id",
        label: "New Driver ID (UUID - optional to unassign)",
        required: false,
      },
      {
        name: "reason",
        label: "Reassignment reason",
        required: true,
        value: "Driver vehicle breakdown / requested release",
      },
    ],
    submitLabel: "Confirm reassignment",
    submit: async (form) => {
      const driverId = String(form.get("driver_id") || "").trim() || null;
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Reason must be at least 3 characters.");
      await post(`/admin/orders/${order.id}/reassign`, {
        driver_id: driverId,
        reason,
      });
      actions.refresh();
      actions.notify(`Order ${order.order_number} reassigned.`);
    },
  });
}
