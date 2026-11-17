import { label } from "@/lib/cms/client";

/** One row of `GET /admin/drivers`. */
export type Driver = {
  id: string;
  driver_number: string;
  first_name: string;
  last_name: string | null;
  phone_masked: string;
  phone_full?: string | null;
  account_status: string;
  onboarding_status: string;
  compliance_status: string;
  availability: "AVAILABLE" | "ASSIGNED" | "OFFLINE" | "UNKNOWN";
  availability_as_of: string | null;
  current_vehicle: {
    code: string;
    name: string;
    registration_number: string;
  } | null;
  fleet_company: { name?: string } | null;
  rating: string | number | null;
  rating_count: number;
  created_at: string;
  period_delivered_count: number;
};

export function driverName(d: Pick<Driver, "first_name" | "last_name">) {
  return [d.first_name, d.last_name].filter(Boolean).join(" ");
}

const kyc: Record<string, [string, string]> = {
  VALID: ["Verified", "good"],
  PENDING: ["Pending", "wait"],
  MANUAL_REVIEW: ["In review", "wait"],
  EXPIRED: ["Expired", "bad"],
  INVALID: ["Invalid", "bad"],
};

export function KycPill({ status }: { status: string }) {
  const [text, tone] = kyc[status] ?? [label(status), ""];
  return <span className={"order-pill " + tone}>{text}</span>;
}

/** A suspended or blocked account wins over realtime availability. */
export function AvailabilityPill({
  driver,
}: {
  driver: Pick<Driver, "account_status" | "availability">;
}) {
  if (["SUSPENDED", "BLOCKED"].includes(driver.account_status))
    return (
      <span className="order-pill bad">{label(driver.account_status)}</span>
    );
  const [text, tone] =
    driver.availability === "AVAILABLE"
      ? ["Online", "good"]
      : driver.availability === "ASSIGNED"
        ? ["On delivery", "live"]
        : driver.availability === "OFFLINE"
          ? ["Offline", ""]
          : ["Unknown", ""];
  return <span className={"order-pill " + tone}>{text}</span>;
}
