import { label } from "@/lib/cms/client";

/** Terminal order statuses that do not progress further on their own. */
export const TERMINAL_ORDER_STATUSES = new Set([
  "DELIVERED",
  "CANCELLED",
  "DELIVERY_FAILED",
  "PAYMENT_FAILED",
]);

/** Maps a backend `OrderStatus` to the CMS display `StatusGroup`. */
export function statusGroupFor(status: string | undefined): string {
  if (!status) return "UNASSIGNED";
  if (status === "DELIVERED") return "DELIVERED";
  if (status === "CANCELLED") return "CANCELLED";
  if (status === "DELIVERY_FAILED") return "FAILED";
  if (status === "PAYMENT_PENDING" || status === "PAYMENT_FAILED") {
    return "AWAITING_PAYMENT";
  }
  if (status === "DRIVER_ASSIGNED" || status === "DRIVER_ARRIVED_AT_PICKUP") {
    return "CONFIRMED";
  }
  if (
    status === "PICKED_UP" ||
    status === "IN_TRANSIT" ||
    status === "ARRIVED_AT_DROP" ||
    status === "DRIVER_ARRIVED_AT_DROP" ||
    status === "AWAITING_PAYMENT"
  ) {
    return "ACTIVE";
  }
  if (status === "DRAFT" || status === "QUOTED") {
    return "RESERVED";
  }
  return "UNASSIGNED";
}

/** Order status groups, with the words ops use for them. */
export const statusNames: Record<string, string> = {
  UNASSIGNED: "Searching",
  RESERVED: "Reserved",
  CONFIRMED: "Driver assigned",
  ACTIVE: "In transit",
  AWAITING_PAYMENT: "Awaiting payment",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  FAILED: "Failed",
};

const tone: Record<string, string> = {
  DELIVERED: "good",
  CANCELLED: "bad",
  FAILED: "bad",
  UNASSIGNED: "wait",
  AWAITING_PAYMENT: "wait",
  CONFIRMED: "live",
  ACTIVE: "live",
};

export function StatusPill({ group }: { group: string }) {
  return (
    <span className={"order-pill " + (tone[group] ?? "")}>
      {statusNames[group] ?? label(group)}
    </span>
  );
}
