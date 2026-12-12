"use client";

import Link from "next/link";
import { ArrowLeft, Phone } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  AccessDenied,
  phoneOf,
  useApi,
  useWorkspace,
  type Actions,
} from "@/lib/cms/client";
import { DriverReviewPanel } from "@/features/partners/components/driver-verification";
import {
  AvailabilityPill,
  KycPill,
  driverName,
  formatDriverRating,
  type Driver,
} from "@/features/partners/components/driver-pills";

export function DriverVerificationScreen({
  driverId,
  actions,
}: {
  driverId: string;
  actions: Actions;
}) {
  const router = useRouter();
  const { loaded, can } = useWorkspace();
  const canManageDrivers = loaded && can("drivers.manage");
  const canReviewKyc = loaded && can("kyc.review");

  const driverState = useApi<[Driver]>(
    [`/admin/drivers/${encodeURIComponent(driverId)}`],
    canManageDrivers,
  );
  const driver = driverState.data?.[0] ?? null;
  const name = driver ? driverName(driver) : "";

  if (loaded && !canReviewKyc) {
    return (
      <div className="flex min-w-0 flex-col gap-5">
        <Link
          href="/partners"
          className="text-button inline-flex w-fit items-center gap-2"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back to drivers
        </Link>
        <AccessDenied
          sectionLabel="driver verification"
          requiredPerms={["kyc.review"]}
        />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Link
        href="/partners"
        className="text-button inline-flex w-fit items-center gap-2"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to drivers
      </Link>

      {driver && (
        <section className="dash-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="m-0 text-base font-semibold">{name}</h2>
                <span className="font-mono text-xs text-[var(--muted)]">
                  {driver.driver_number}
                </span>
                <AvailabilityPill driver={driver} />
                <KycPill status={driver.compliance_status} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                <span>
                  Phone:{" "}
                  <strong className="text-[var(--ink)]">
                    {phoneOf(driver)}
                  </strong>
                </span>
                {driver.fleet_company?.name && (
                  <span>
                    Fleet:{" "}
                    <strong className="text-[var(--ink)]">
                      {driver.fleet_company.name}
                    </strong>
                  </span>
                )}
                <span>
                  Rating:{" "}
                  <strong className="text-[var(--ink)]">
                    {formatDriverRating(driver.rating, driver.rating_count)}
                  </strong>
                </span>
              </div>
            </div>
            {driver.phone_full && (
              <a
                className="dash-button inline-flex items-center gap-1.5"
                href={`tel:${driver.phone_full}`}
              >
                <Phone size={14} aria-hidden="true" /> Call driver
              </a>
            )}
          </div>
        </section>
      )}

      {canReviewKyc && (
        <DriverReviewPanel
          driverId={driverId}
          driverName={name}
          actions={actions}
          onClose={() => router.push("/partners")}
        />
      )}
    </div>
  );
}
