import { label } from "@/lib/cms/client";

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
