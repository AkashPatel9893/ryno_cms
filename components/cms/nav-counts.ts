"use client";
import { useApi } from "@/lib/cms/client";
import type { Section } from "@/components/cms/navigation";

type Badge = { count: number; urgent?: boolean; title: string };

/** Refresh the sidebar counts once a minute. */
const EVERY = 60_000;

/**
 * Work waiting for an admin, shown as a count next to its menu item. Each count is its own
 * call, so one failing call only hides its own badge. Same paths as the screens use, so the
 * data is shared with them rather than fetched twice.
 */
export function useNavCounts(): Partial<Record<Section, Badge>> {
  const sos = useApi<[{ status_counts: Record<string, number> }]>(
    ["/admin/incidents?limit=1"],
    true,
    EVERY,
  );
  const waiting = useApi<[{ total_count: number }]>(
    ["/admin/order-register?status_group=UNASSIGNED&limit=1"],
    true,
    EVERY,
  );
  const tickets = useApi<[{ total_count: number }]>(
    ["/admin/support/inbox?status=OPEN&limit=1"],
    true,
    EVERY,
  );
  const onboarding = useApi<[unknown[]]>(
    ["/admin/onboarding/pending?limit=100"],
    true,
    EVERY,
  );
  const checks = useApi<[unknown[]]>(
    ["/admin/verifications/pending?limit=100"],
    true,
    EVERY,
  );

  const out: Partial<Record<Section, Badge>> = {};
  const open = sos.data?.[0].status_counts.OPEN ?? 0;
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
    (onboarding.data?.[0].length ?? 0) + (checks.data?.[0].length ?? 0);
  if (kyc)
    out.Partners = { count: kyc, title: `${kyc} driver items to review` };
  return out;
}
