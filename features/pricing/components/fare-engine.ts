/**
 * A copy of the backend's fare formula (pricing/engine.py `calculate_fare` + earnings `split_earning`), used only to
 * preview a draft fare card. The backend recalculates every real quote; keep this in step if the engine changes.
 */

export type FareCard = {
  base: number;
  includedKm: number;
  perKm: number;
  perMinute: number;
  extraStop: number;
  freeWaitingMinutes: number;
  waitingPerMinute: number;
  minimum: number;
  platformFee: number;
  taxPercent: number;
  roundTo: number;
  commissionPercent: number;
};

export type FareLine = { label: string; amount: number; driver: boolean };

const money = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function previewFare(
  card: FareCard,
  km: number,
  minutes: number,
  stops = 2,
) {
  const lines: FareLine[] = [
    { label: "Base fare", amount: money(card.base), driver: true },
  ];
  if (card.perKm) {
    const billable = Math.max(0, km - card.includedKm);
    lines.push({
      label: `Distance (${billable.toFixed(1)} km × ₹${card.perKm})`,
      amount: money(billable * card.perKm),
      driver: true,
    });
  }
  if (card.perMinute)
    lines.push({
      label: `Time (${minutes} min × ₹${card.perMinute})`,
      amount: money(minutes * card.perMinute),
      driver: true,
    });
  const extra = Math.max(0, stops - 2);
  if (extra && card.extraStop)
    lines.push({
      label: `Extra stops (${extra})`,
      amount: money(extra * card.extraStop),
      driver: true,
    });
  const running = lines.reduce((n, l) => n + l.amount, 0);
  if (card.minimum && running < card.minimum)
    lines.push({
      label: "Minimum fare top-up",
      amount: money(card.minimum - running),
      driver: true,
    });
  if (card.platformFee)
    lines.push({
      label: "Platform fee",
      amount: money(card.platformFee),
      driver: false,
    });

  const subtotal = money(lines.reduce((n, l) => n + l.amount, 0));
  const tax = card.taxPercent
    ? money((Math.max(0, subtotal) * card.taxPercent) / 100)
    : 0;
  if (tax)
    lines.push({
      label: `Tax (${card.taxPercent}%)`,
      amount: tax,
      driver: false,
    });
  let total = money(subtotal + tax);
  if (card.roundTo > 0) {
    const rounded = money(Math.round(total / card.roundTo) * card.roundTo);
    if (rounded !== total) {
      lines.push({
        label: "Round off",
        amount: money(rounded - total),
        driver: false,
      });
      total = rounded;
    }
  }

  // Driver earning: only fare components are commissioned; platform fee, tax and rounding never reach the driver.
  const gross = money(
    lines.filter((l) => l.driver).reduce((n, l) => n + l.amount, 0),
  );
  const commission = money((gross * card.commissionPercent) / 100);
  return { lines, total, driverEarns: money(gross - commission), commission };
}

/** The plan's rules in the shape `POST /admin/pricing-plans` takes; empty or zero fields are left out. */
export function toRules(card: FareCard) {
  const rules: Record<string, string | null>[] = [
    { rule_type: "BASE_FARE", amount: card.base.toFixed(2) },
  ];
  if (card.perKm)
    rules.push({
      rule_type: "PER_KM",
      amount: card.perKm.toFixed(2),
      threshold: card.includedKm.toFixed(3),
    });
  if (card.perMinute)
    rules.push({ rule_type: "PER_MINUTE", amount: card.perMinute.toFixed(2) });
  if (card.extraStop)
    rules.push({ rule_type: "EXTRA_STOP", amount: card.extraStop.toFixed(2) });
  if (card.waitingPerMinute) {
    rules.push({
      rule_type: "WAITING_PER_MINUTE",
      amount: card.waitingPerMinute.toFixed(2),
    });
    rules.push({
      rule_type: "FREE_WAITING_MINUTES",
      threshold: card.freeWaitingMinutes.toFixed(3),
    });
  }
  if (card.minimum)
    rules.push({ rule_type: "MINIMUM_FARE", amount: card.minimum.toFixed(2) });
  if (card.platformFee)
    rules.push({
      rule_type: "PLATFORM_FEE",
      amount: card.platformFee.toFixed(2),
    });
  if (card.taxPercent)
    rules.push({
      rule_type: "TAX_PERCENTAGE",
      percentage: String(card.taxPercent),
    });
  if (card.roundTo)
    rules.push({
      rule_type: "ROUNDING_INCREMENT",
      amount: card.roundTo.toFixed(2),
    });
  if (card.commissionPercent)
    rules.push({
      rule_type: "DRIVER_COMMISSION_PERCENTAGE",
      percentage: String(card.commissionPercent),
    });
  return rules;
}
