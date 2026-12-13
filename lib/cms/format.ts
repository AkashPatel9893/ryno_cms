import type { Period } from "@/lib/cms/types";

export function query(
  period: Period,
  extra: Record<string, string | undefined | null> = {},
) {
  return new URLSearchParams({
    ...period,
    ...Object.fromEntries(
      Object.entries(extra).filter(
        (entry): entry is [string, string] =>
          typeof entry[1] === "string" && entry[1].length > 0,
      ),
    ),
  }).toString();
}

export function scopeQuery(
  period: Period,
  marketId?: string | null,
  extra: Record<string, string | undefined | null> = {},
) {
  return query(period, {
    ...(marketId ? { market_id: marketId } : {}),
    ...extra,
  });
}

export function rupees(value: unknown, currency = "INR") {
  if (value == null || value === "") return "Not available";
  const num = Number(value);
  if (!Number.isFinite(num)) return "Not available";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(num);
}

export function number(value: unknown) {
  return Number(value || 0).toLocaleString("en-IN");
}

/** Abbreviations that stay in capitals when a code becomes words ("KYC_APPROVED" → "KYC Approved"). */
const ACRONYMS = new Set([
  "B2B",
  "B2C",
  "CSV",
  "DL",
  "ETA",
  "GPS",
  "GST",
  "GSTIN",
  "ID",
  "IFSC",
  "KYC",
  "NOC",
  "OTP",
  "PAN",
  "PDF",
  "POD",
  "PUC",
  "RC",
  "SLA",
  "SOS",
  "UPI",
  "VPA",
]);

export function label(value: unknown) {
  return value == null
    ? "Not available"
    : String(value)
        .toLowerCase()
        .split("_")
        .map((s) =>
          !s
            ? ""
            : ACRONYMS.has(s.toUpperCase())
              ? s.toUpperCase()
              : s[0].toUpperCase() + s.slice(1),
        )
        .join(" ");
}

export function dateTime(value: unknown, timeZone = "Asia/Kolkata") {
  if (!value) return "Not available";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(d);
}

export function dateLabel(period: Period, timeZone = "Asia/Kolkata") {
  return (
    new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      timeZone,
    }).format(new Date(period.from)) +
    " – " +
    new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    }).format(new Date(period.to))
  );
}

/** The best phone number a row carries: the full number when the backend sends it, else the masked one. */
export function phoneOf(source: Record<string, unknown>) {
  const value = source.phone_full || source.phone || source.phone_masked;
  return value ? String(value) : "Phone unavailable";
}

/** Display name fallback for admin users (works around backend profile.py returning name: null). */
export function displayNameOf(
  user?: { name?: unknown; email?: unknown } | null,
): string {
  if (typeof user?.name === "string" && user.name.trim()) {
    return user.name.trim();
  }
  if (typeof user?.email === "string" && user.email.includes("@")) {
    return user.email.split("@")[0];
  }
  return "Admin account";
}

/**
 * Make and model as one name, each word once: the backend often stores the make inside the model
 * too ("Tata" + "Tata Ace" → "Tata Ace", not "Tata Tata Ace").
 */
export function vehicleName(...parts: unknown[]): string {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const part of parts) {
    if (part == null) continue;
    for (const word of String(part).trim().split(/\s+/)) {
      if (!word || seen.has(word.toLowerCase())) continue;
      seen.add(word.toLowerCase());
      words.push(word);
    }
  }
  return words.join(" ");
}
