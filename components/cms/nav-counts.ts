"use client";
import { useApi, useWorkspace, type OpsAlertList } from "@/lib/cms/client";
import type { Section } from "@/components/cms/navigation";

type Badge = { count: number; urgent?: boolean; title: string };

/** Refresh the sidebar counts once a minute. */
const EVERY = 60_000;

/**
 * Work waiting for an admin, shown as a count next to its menu item. Every poll is gated on the
 * matching RBAC permission so non-superadmin roles never emit background 403s.
 */
export function useNavCounts(): Partial<Record<Section, Badge>> {
  const { loaded, can } = useWorkspace();

  const canSafety = loaded && can("safety.manage");
  const canOrders = loaded && can("orders.manage");
  const canSupport = loaded && can("support.manage");
  const canKyc = loaded && can("kyc.review");
  const canAlerts = loaded && can("alerts.manage");

  const sos = useApi<[{ status_counts: Record<string, number> }]>(
    ["/admin/incidents?type=SOS&limit=1"],
    canSafety,
    EVERY,
  );
  const waiting = useApi<[{ total_count: number }]>(
    ["/admin/order-register?status_group=UNASSIGNED&limit=1"],
    canOrders,
    EVERY,
  );
  const tickets = useApi<[{ total_count: number }]>(
    ["/admin/support/inbox?status=OPEN&limit=1"],
    canSupport,
    EVERY,
  );
  const onboarding = useApi<[unknown[]]>(
    ["/admin/onboarding/pending"],
    canKyc,
    EVERY,
  );
  const checks = useApi<[unknown[]]>(
    ["/admin/verifications/pending"],
    canKyc,
    EVERY,
  );
  const openAlerts = useApi<[OpsAlertList]>(
    ["/admin/alerts?status=OPEN&limit=50"],
    canAlerts,
    EVERY,
  );

  const out: Partial<Record<Section, Badge>> = {};
  const open = sos.data?.[0].status_counts?.OPEN ?? 0;
  if (open)
    out.Safety = { count: open, urgent: true, title: `${open} open SOS` };
  const orders = waiting.data?.[0].total_count ?? 0;
  if (orders)
    out.Orders = {
      count: orders,
      title: `${orders} orders waiting for a driver`,
    };
  const support = tickets.data?.[0].total_count ?? 0;
  if (support)
    out.Support = { count: support, title: `${support} new support tickets` };
  const kyc =
    (onboarding.data?.[0]?.length ?? 0) + (checks.data?.[0]?.length ?? 0);
  if (kyc)
    out.Partners = { count: kyc, title: `${kyc} driver items to review` };
  const alertItems = openAlerts.data?.[0]?.items ?? [];
  if (alertItems.length) {
    const hasCritical = alertItems.some((a) => a.severity === "CRITICAL");
    out.Alerts = {
      count: alertItems.length,
      urgent: hasCritical,
      title: `${alertItems.length} open operational alerts`,
    };
  }
  return out;
}
