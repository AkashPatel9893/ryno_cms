"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  api,
  dateTime,
  label,
  post,
  RequestError,
  rupees,
  useApi,
  type Actions,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { attempt } from "@/components/cms/screen-utils";

export type Market = {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
  currency?: string;
  timezone?: string;
  state?: string;
};

export type ZoneOption = {
  id: string;
  name: string;
  zone_type: string;
  is_active: boolean;
};

export type VehicleType = {
  id: string;
  code: string;
  display_name: string;
  max_payload_kg: string | number;
  is_active: boolean;
  has_active_pricing: boolean;
};

export type DistanceBand = {
  from_km: string | number;
  to_km: string | number | null;
  per_km: string | number;
};

type EditableBand = {
  from_km: string;
  to_km: string;
  per_km: string;
};

/** All 12 backend DRIVER_EARNED_COMPONENTS accepted in `commission_free_components`. */
const COMMISSION_COMPONENTS: { value: string; label: string }[] = [
  { value: "BASE_FARE", label: "Base fare" },
  { value: "DISTANCE_CHARGE", label: "Distance" },
  { value: "TIME_CHARGE", label: "Time" },
  { value: "EXTRA_STOP_FEE", label: "Extra stop" },
  { value: "NIGHT_CHARGE", label: "Night charge" },
  { value: "SURGE", label: "Surge" },
  { value: "MINIMUM_FARE_ADJUSTMENT", label: "Min fare adjustment" },
  { value: "PRIORITY_FEE", label: "Priority fee" },
  { value: "WAITING_CHARGE", label: "Waiting" },
  { value: "PARKING", label: "Parking" },
  { value: "TOLL", label: "Toll" },
  { value: "TIP", label: "Tip" },
];

const DEFAULT_COMMISSION_FREE = ["TOLL", "TIP"];

/** The editable scalar fare-card fields, named as the backend names them. */
type Key =
  | "base_fare"
  | "km_included_in_base"
  | "per_km_after"
  | "per_minute_ride"
  | "extra_stop_fee"
  | "free_loading_minutes"
  | "waiting_per_minute"
  | "minimum_fare"
  | "night_charge_percent"
  | "night_start"
  | "night_end"
  | "priority_percentage"
  | "platform_fee"
  | "tax_percent"
  | "rounding_increment"
  | "platform_commission_percent"
  | "cancellation_fee"
  | "cancellation_compensation_per_km";

type FareCard = Partial<Record<Key, string | null>> & {
  id: string;
  name: string;
  version: number;
  status: string;
  is_live: boolean;
  zone_id: string | null;
  zone_name?: string | null;
  distance_bands?: DistanceBand[] | null;
  commission_free_components?: string[] | null;
  effective_from: string;
  effective_until?: string | null;
  created_at: string;
};

type Field = {
  key: Key;
  name: string;
  unit: string;
  applies: string;
  max?: number;
  time?: boolean;
  flatDistanceOnly?: boolean;
};

const fields: Field[] = [
  {
    key: "base_fare",
    name: "Base fare",
    unit: "₹",
    applies: "Every order (0 allowed)",
  },
  {
    key: "km_included_in_base",
    name: "Km included in base",
    unit: "km",
    applies: "Free distance (flat mode)",
    flatDistanceOnly: true,
  },
  {
    key: "per_km_after",
    name: "Per km after that",
    unit: "₹",
    applies: "Road distance (flat mode)",
    flatDistanceOnly: true,
  },
  {
    key: "per_minute_ride",
    name: "Per minute of ride time",
    unit: "₹",
    applies: "Trip time",
  },
  {
    key: "extra_stop_fee",
    name: "Each extra stop",
    unit: "₹",
    applies: "Beyond one drop",
  },
  {
    key: "free_loading_minutes",
    name: "Shared free loading + unloading time (order-wide)",
    unit: "min",
    applies: "Shared across all stops in sequence",
    max: 1440,
  },
  {
    key: "waiting_per_minute",
    name: "Waiting charge",
    unit: "₹/min",
    applies: "After order-wide free time",
  },
  {
    key: "minimum_fare",
    name: "Minimum fare",
    unit: "₹",
    applies: "Floor before fees",
  },
  {
    key: "night_charge_percent",
    name: "Night charge",
    unit: "%",
    applies: "Inside the night window",
    max: 100,
  },
  {
    key: "night_start",
    name: "Night starts",
    unit: "HH:MM",
    applies: "Market local time (default 23:00)",
    time: true,
  },
  {
    key: "night_end",
    name: "Night ends",
    unit: "HH:MM",
    applies: "Can cross midnight (default 06:00)",
    time: true,
  },
  {
    key: "priority_percentage",
    name: "Priority booking extra",
    unit: "%",
    applies: "Empty = no priority",
    max: 100,
  },
  {
    key: "platform_fee",
    name: "Platform fee",
    unit: "₹",
    applies: "Kept by Ryno",
  },
  {
    key: "tax_percent",
    name: "Tax",
    unit: "%",
    applies: "Only if finance confirms GST",
    max: 100,
  },
  {
    key: "rounding_increment",
    name: "Round total to",
    unit: "₹",
    applies: "1 = whole rupees",
  },
  {
    key: "platform_commission_percent",
    name: "Platform commission",
    unit: "%",
    applies: "From the driver's share",
    max: 100,
  },
  {
    key: "cancellation_fee",
    name: "Cancellation fee",
    unit: "₹",
    applies: "Late customer cancel",
  },
  {
    key: "cancellation_compensation_per_km",
    name: "Driver compensation",
    unit: "₹/km",
    applies: "Driven before a cancel",
  },
];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

type Values = Record<Key, string>;

/** Card values as plain strings, without trailing zeros ("250.00" → "250"). */
function valuesOf(card: FareCard | undefined): Values {
  return Object.fromEntries(
    fields.map((f) => {
      const raw = card?.[f.key];
      if (raw == null) return [f.key, ""];
      return [f.key, f.time ? raw.slice(0, 5) : String(Number(raw))];
    }),
  ) as Values;
}

function editableBandsOf(card: FareCard | undefined): EditableBand[] {
  if (!card?.distance_bands?.length) return [];
  return card.distance_bands.map((b) => ({
    from_km: String(Number(b.from_km)),
    to_km: b.to_km == null ? "" : String(Number(b.to_km)),
    per_km: String(Number(b.per_km)),
  }));
}

const same = (a: string, b: string) =>
  a === b || (a !== "" && b !== "" && Number(a) === Number(b));

function sameBands(a: EditableBand[], b: EditableBand[]): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (band, i) =>
      same(band.from_km.trim(), b[i].from_km.trim()) &&
      same(band.to_km.trim(), b[i].to_km.trim()) &&
      same(band.per_km.trim(), b[i].per_km.trim()),
  );
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((item) => setA.has(item));
}

function validateBands(bands: EditableBand[]): string {
  if (bands.length < 1 || bands.length > 20)
    return "Add between 1 and 20 distance slabs.";
  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];
    const fromRaw = b.from_km.trim();
    const toRaw = b.to_km.trim();
    const rateRaw = b.per_km.trim();
    const from = Number(fromRaw);
    const rate = Number(rateRaw);
    if (!fromRaw || !Number.isFinite(from) || from < 0)
      return `Slab ${i + 1}: "From km" must be 0 or greater.`;
    if (!rateRaw || !Number.isFinite(rate) || rate < 0)
      return `Slab ${i + 1}: "Rate per km" must be 0 or greater.`;
    const isLast = i === bands.length - 1;
    if (isLast) {
      if (toRaw !== "")
        return "The last distance slab must be open-ended (no upper km limit).";
    } else {
      const to = Number(toRaw);
      if (!toRaw || !Number.isFinite(to) || to <= from)
        return `Slab ${i + 1}: "To km" must be greater than "From km".`;
      const nextFrom = Number(bands[i + 1].from_km.trim());
      if (!Number.isFinite(nextFrom) || nextFrom !== to)
        return `Slabs must be contiguous: slab ${i + 2} must start at ${to} km.`;
    }
  }
  return "";
}

/** Formats backend validation / domain errors with full detail instead of hiding details. */
function formatBackendError(error: unknown): string {
  if (!(error instanceof RequestError)) {
    return error instanceof Error
      ? error.message
      : "Request failed. Try again.";
  }
  const parts: string[] = [error.message];
  const details = error.details;
  if (Array.isArray(details)) {
    const items = details
      .map((item) => {
        if (item && typeof item === "object") {
          const rec = item as Record<string, unknown>;
          const loc = Array.isArray(rec.loc)
            ? rec.loc.filter((l) => l !== "body").join(".")
            : "";
          const msg =
            typeof rec.msg === "string"
              ? rec.msg
              : typeof rec.message === "string"
                ? rec.message
                : JSON.stringify(rec);
          return loc ? `${loc}: ${msg}` : msg;
        }
        return String(item);
      })
      .filter(Boolean);
    if (items.length > 0) parts.push(items.join(" · "));
  } else if (details && typeof details === "object") {
    const entries = Object.entries(details as Record<string, unknown>)
      .map(
        ([k, v]) =>
          `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`,
      )
      .filter(Boolean);
    if (entries.length > 0) parts.push(entries.join(", "));
  } else if (typeof details === "string" && details.trim()) {
    parts.push(details.trim());
  }
  return parts.join(" — ");
}

type Preview = {
  version: number;
  currency?: string;
  results: {
    distance_km: string;
    ride_minutes: string;
    lines: { component_type: string; description: string; amount: string }[];
    subtotal: string;
    discount_amount?: string;
    tax_amount: string;
    customer_pays: string;
    commission_percent: string;
    commission_amount: string;
    driver_earns: string;
  }[];
};

const distances = [3, 8, 15, 25];
/** City average used to turn preset km into ride minutes for the preview. */
const KMPH = 20;

export function FareCardEditor({
  market,
  zone,
  vehicle,
  actions,
}: {
  market: Market;
  zone?: ZoneOption | null;
  vehicle: VehicleType;
  actions: Actions;
}) {
  const zoneParam = zone ? zone.id : "market";
  const state = useApi<[FareCard[]]>([
    `/admin/fare-rules?market_id=${market.id}&vehicle_type=${vehicle.id}&zone=${zoneParam}`,
  ]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const versions = state.data[0];
  const live = versions.find((c) => c.is_live);
  // The newest version, if it is a draft made after the live one.
  const draft =
    versions[0] && versions[0].status === "DRAFT" ? versions[0] : undefined;
  return (
    <Editor
      key={`${(draft ?? live)?.id ?? "new"}:${zoneParam}`}
      {...{ market, zone, vehicle, actions, live, draft, versions }}
    />
  );
}

function Editor({
  market,
  zone,
  vehicle,
  actions,
  live,
  draft,
  versions,
}: {
  market: Market;
  zone?: ZoneOption | null;
  vehicle: VehicleType;
  actions: Actions;
  live?: FareCard;
  draft?: FareCard;
  versions: FareCard[];
}) {
  const base = draft ?? live;
  const currency = market.currency || "INR";
  const scopeLabel = zone ? zone.name : "Market default";
  const defaultCardName = `${market.code}${zone ? ` · ${zone.name}` : ""} · ${vehicle.display_name}`;

  const initialMode: "flat" | "bands" =
    base?.distance_bands && base.distance_bands.length > 0 ? "bands" : "flat";
  const initialBands = editableBandsOf(base);
  const initialUseDefaultCommission = base?.commission_free_components == null;
  const initialCommissionList =
    base?.commission_free_components ?? DEFAULT_COMMISSION_FREE;

  const [values, setValues] = useState<Values>(() => valuesOf(base));
  const [cardName, setCardName] = useState<string>(() => base?.name ?? "");
  const [effectiveFrom, setEffectiveFrom] = useState<string>("");
  const [distanceMode, setDistanceMode] = useState<"flat" | "bands">(
    initialMode,
  );
  const [bands, setBands] = useState<EditableBand[]>(() =>
    initialBands.length > 0 ? initialBands : [],
  );
  const [commissionUseDefault, setCommissionUseDefault] = useState<boolean>(
    initialUseDefaultCommission,
  );
  const [commissionComponents, setCommissionComponents] = useState<string[]>(
    () => [...initialCommissionList],
  );

  // Preview state
  const [distanceKm, setDistanceKm] = useState("8");
  const [rideMinutes, setRideMinutes] = useState(
    String(Math.round((8 / KMPH) * 60)),
  );
  const [stopCount, setStopCount] = useState("2");
  const [applySurge, setApplySurge] = useState(true);
  const [night, setNight] = useState(false);
  const [priority, setPriority] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewBusy, setPreviewBusy] = useState(false);

  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");

  const saved = valuesOf(base);
  const activeFields = fields.filter(
    (f) => !(distanceMode === "bands" && f.flatDistanceOnly),
  );
  const changedFields = activeFields.filter(
    (f) => !same(values[f.key], saved[f.key]),
  );

  const bandsChanged =
    distanceMode !== initialMode ||
    (distanceMode === "bands" && !sameBands(bands, initialBands));

  const commissionChanged =
    commissionUseDefault !== initialUseDefaultCommission ||
    (!commissionUseDefault &&
      !sameStringSet(
        commissionComponents,
        base?.commission_free_components ?? [],
      ));

  const nameChanged =
    base != null && cardName.trim() !== "" && cardName.trim() !== base.name;
  const effectiveFromChanged = effectiveFrom.trim() !== "";

  const totalChangeCount =
    changedFields.length +
    (bandsChanged ? 1 : 0) +
    (commissionChanged ? 1 : 0) +
    (nameChanged ? 1 : 0) +
    (effectiveFromChanged ? 1 : 0);

  const invalid = activeFields.find((f) => {
    const raw = values[f.key].trim();
    if (raw === "") return false;
    if (f.time) return !TIME.test(raw);
    const n = Number(raw);
    return !Number.isFinite(n) || n < 0 || (f.max != null && n > f.max);
  });

  const nightStartRaw = values.night_start.trim();
  const nightEndRaw = values.night_end.trim();
  const nightPctRaw = values.night_charge_percent.trim();
  const nightError =
    (nightStartRaw !== "") !== (nightEndRaw !== "")
      ? "Enter both night start and night end times, or leave both blank."
      : (nightStartRaw !== "" || nightEndRaw !== "") && nightPctRaw === ""
        ? "Night start/end times require a night charge percentage."
        : nightStartRaw !== "" && nightStartRaw === nightEndRaw
          ? "Night start and end times must differ."
          : "";

  const flatDistanceError =
    distanceMode === "flat" &&
    values.per_km_after.trim() === "" &&
    values.km_included_in_base.trim() !== "" &&
    Number(values.km_included_in_base) > 0
      ? "Km included in base requires a per-km rate."
      : "";

  const bandError = distanceMode === "bands" ? validateBands(bands) : "";

  const baseFareRaw = values.base_fare.trim();
  const baseFareValid =
    baseFareRaw !== "" &&
    Number.isFinite(Number(baseFareRaw)) &&
    Number(baseFareRaw) >= 0;

  const effectiveFromError =
    effectiveFrom.trim() !== "" &&
    Number.isNaN(new Date(effectiveFrom).getTime())
      ? "Enter a valid effective-from date and time."
      : "";

  const validationMessage = invalid
    ? invalid.time
      ? `${invalid.name} must look like 22:00.`
      : invalid.max != null
        ? `${invalid.name} must be between 0 and ${invalid.max}.`
        : `${invalid.name} must be 0 or greater.`
    : nightError || flatDistanceError || bandError || effectiveFromError;

  const ready = baseFareValid && !validationMessage && !busy;

  function switchDistanceMode(next: "flat" | "bands") {
    setDistanceMode(next);
    if (next === "bands" && bands.length === 0) {
      const startKm = values.km_included_in_base.trim() || "0";
      const startNum = Number(startKm);
      const firstEnd = Number.isFinite(startNum) ? String(startNum + 10) : "10";
      const rate = values.per_km_after.trim() || "0";
      setBands([
        { from_km: startKm, to_km: firstEnd, per_km: rate },
        { from_km: firstEnd, to_km: "", per_km: rate },
      ]);
    }
  }

  function updateBand(idx: number, patch: Partial<EditableBand>) {
    setBands((prev) => {
      const next = prev.map((b, i) => (i === idx ? { ...b, ...patch } : b));
      if (patch.to_km !== undefined && idx + 1 < next.length) {
        next[idx + 1] = { ...next[idx + 1], from_km: patch.to_km };
      }
      return next;
    });
  }

  function addBand() {
    setBands((prev) => {
      if (prev.length >= 20) return prev;
      if (prev.length === 0) {
        return [{ from_km: "0", to_km: "", per_km: "0" }];
      }
      const last = prev[prev.length - 1];
      const start = Number(last.from_km);
      const splitAt = Number.isFinite(start) ? String(start + 5) : "5";
      const updated = prev.slice(0, -1).concat([
        { ...last, to_km: splitAt },
        { from_km: splitAt, to_km: "", per_km: last.per_km || "0" },
      ]);
      return updated;
    });
  }

  function removeBand(idx: number) {
    setBands((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== idx);
      // Keep contiguous & open-ended last slab.
      for (let i = 0; i < next.length; i++) {
        if (i === next.length - 1) {
          next[i] = { ...next[i], to_km: "" };
        }
        if (i > 0 && next[i - 1].to_km !== "") {
          next[i] = { ...next[i], from_km: next[i - 1].to_km };
        }
      }
      return next;
    });
  }

  function toggleCommissionComponent(code: string) {
    const current = commissionUseDefault
      ? [...DEFAULT_COMMISSION_FREE]
      : commissionComponents;
    const exists = current.includes(code);
    const next = exists
      ? current.filter((c) => c !== code)
      : [...current, code];
    setCommissionUseDefault(false);
    setCommissionComponents(next);
  }

  async function runPreview(
    planId: string,
    opts?: {
      distanceKm?: string;
      rideMinutes?: string;
      stopCount?: string;
      applySurge?: boolean;
      night?: boolean;
      priority?: boolean;
    },
  ) {
    const dKm = Number(opts?.distanceKm ?? distanceKm);
    const rMin = Number(opts?.rideMinutes ?? rideMinutes);
    const stops = Number(opts?.stopCount ?? stopCount);
    const useSurge = opts?.applySurge ?? applySurge;
    const useNight = opts?.night ?? night;
    const usePriority = opts?.priority ?? priority;

    if (!Number.isFinite(dKm) || dKm <= 0 || dKm > 1000) {
      setPreviewError("Distance must be greater than 0 and at most 1000 km.");
      return;
    }
    if (!Number.isFinite(rMin) || rMin < 0 || rMin > 1440) {
      setPreviewError("Ride minutes must be between 0 and 1440.");
      return;
    }
    if (!Number.isInteger(stops) || stops < 2 || stops > 20) {
      setPreviewError("Stops must be a whole number from 2 to 20.");
      return;
    }

    setPreviewBusy(true);
    setPreviewError("");
    try {
      const at = new Date();
      if (useNight) at.setHours(23, 30, 0, 0);
      const res = await post<Preview>("/admin/fare-rules/preview", {
        plan_id: planId,
        trips: [{ distance_km: dKm, ride_minutes: rMin }],
        stop_count: stops,
        at: at.toISOString(),
        apply_surge: useSurge,
        priority: usePriority,
      });
      setPreview(res);
    } catch (error) {
      setPreviewError(formatBackendError(error));
    } finally {
      setPreviewBusy(false);
    }
  }

  /** Saves the edits as a new draft version (the live one is never changed). */
  const saveDraft = () =>
    attempt(actions, async () => {
      setBusy(true);
      setSaveError("");
      try {
        const body: Record<string, unknown> = {};
        const scalarList = base ? changedFields : activeFields;
        for (const f of scalarList) {
          const raw = values[f.key].trim();
          if (raw === "" && !base) continue;
          body[f.key] = raw === "" ? null : raw;
        }

        if (distanceMode === "bands") {
          const serializedBands = bands.map((b, idx) => ({
            from_km: b.from_km.trim(),
            to_km: idx === bands.length - 1 ? null : b.to_km.trim(),
            per_km: b.per_km.trim(),
          }));
          if (!base || bandsChanged) {
            body.distance_bands = serializedBands;
          }
        } else if (base && initialMode === "bands") {
          // Explicitly switching from bands -> flat mode.
          body.distance_bands = null;
          const perKmRaw = values.per_km_after.trim();
          const incRaw = values.km_included_in_base.trim();
          body.per_km_after = perKmRaw === "" ? null : perKmRaw;
          body.km_included_in_base = incRaw === "" ? null : incRaw;
        }

        if (!base) {
          if (!commissionUseDefault) {
            body.commission_free_components = commissionComponents;
          }
        } else if (commissionChanged) {
          body.commission_free_components = commissionUseDefault
            ? null
            : commissionComponents;
        }

        if (effectiveFrom.trim()) {
          body.effective_from = new Date(effectiveFrom).toISOString();
        }

        let card: FareCard;
        if (base) {
          if (nameChanged) body.name = cardName.trim();
          card = await api<FareCard>(`/admin/fare-rules/${base.id}`, {
            method: "PATCH",
            body: JSON.stringify(body),
          });
        } else {
          card = await post<FareCard>("/admin/fare-rules", {
            ...body,
            name: cardName.trim() || defaultCardName,
            market_id: market.id,
            vehicle_type_id: vehicle.id,
            zone_id: zone ? zone.id : null,
          });
        }
        actions.refresh();
        actions.notify(`Draft v${card.version} saved. Check it, then publish.`);
      } catch (error) {
        const msg = formatBackendError(error);
        setSaveError(msg);
        throw new Error(msg);
      } finally {
        setBusy(false);
      }
    });

  const publish = () =>
    draft &&
    actions.dialog({
      title: `Publish ${vehicle.display_name} fares (${scopeLabel})`,
      body: (
        <p className="muted">
          Draft v{draft.version} becomes the live fare for{" "}
          {vehicle.display_name} in {market.name}
          {zone ? ` (${zone.name} zone)` : " (market default)"} for new bookings
          from its effective time
          {live
            ? `, replacing v${live.version}. Booked orders keep the price they were quoted.`
            : "."}
        </p>
      ),
      fields: [],
      submitLabel: "Publish",
      submit: async () => {
        await post(`/admin/fare-rules/${draft.id}/publish`, {});
        actions.refresh();
        actions.notify(
          `${vehicle.display_name} (${scopeLabel}) fares v${draft.version} are live.`,
        );
      },
    });

  const previewCard = draft ?? live;
  const result = preview?.results[0] ?? null;
  const previewCurrency = preview?.currency || currency;
  const selectedCommissionSet = new Set(
    commissionUseDefault ? DEFAULT_COMMISSION_FREE : commissionComponents,
  );

  return (
    <div className="pricing-body">
      <DashCard
        title={`Fare card · ${vehicle.display_name} · ${market.name} (${scopeLabel})`}
        sub={
          draft
            ? `Editing draft v${draft.version}${live ? ` · v${live.version} is live` : " · nothing live yet"}.`
            : live
              ? `v${live.version} is live. Saving makes a new draft; it goes live only when you publish.`
              : zone
                ? `No zone override yet. Pickups in ${zone.name} use the market default card until a zone card is published.`
                : "No fare card yet. Customers can't book this vehicle."
        }
      >
        {/* Optional card metadata */}
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[var(--muted)]">
              Card name (optional)
            </span>
            <input
              type="text"
              maxLength={160}
              placeholder={defaultCardName}
              value={cardName}
              disabled={busy}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-sm text-[var(--ink)]"
              onChange={(e) => setCardName(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-[var(--muted)]">
              Effective from (optional, blank = immediately on publish)
            </span>
            <input
              type="datetime-local"
              value={effectiveFrom}
              disabled={busy}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1.5 text-sm text-[var(--ink)]"
              onChange={(e) => setEffectiveFrom(e.target.value)}
            />
          </label>
        </div>

        {/* Distance pricing mode switcher */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-3 py-2.5">
          <div>
            <p className="text-xs font-semibold text-[var(--ink)]">
              Distance pricing mode
            </p>
            <p className="text-[11px] text-[var(--muted)]">
              {distanceMode === "bands"
                ? "Contiguous per-km slabs (1–20); first slab's start km is included in the base fare."
                : "Flat per-km rate beyond km included in the base fare."}
            </p>
          </div>
          <div
            className="dash-segmented"
            role="group"
            aria-label="Distance pricing mode"
          >
            <button
              type="button"
              aria-pressed={distanceMode === "flat"}
              className={distanceMode === "flat" ? "active" : ""}
              disabled={busy}
              onClick={() => switchDistanceMode("flat")}
            >
              Flat per-km
            </button>
            <button
              type="button"
              aria-pressed={distanceMode === "bands"}
              className={distanceMode === "bands" ? "active" : ""}
              disabled={busy}
              onClick={() => switchDistanceMode("bands")}
            >
              Distance-band slabs
            </button>
          </div>
        </div>

        {/* Distance-band slabs editor */}
        {distanceMode === "bands" && (
          <div className="mb-4 rounded-lg border border-[var(--line)] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Distance-band slabs ({bands.length}/20)
              </h3>
              <button
                type="button"
                className="dash-button pricing-icon-button"
                disabled={busy || bands.length >= 20}
                onClick={addBand}
              >
                <Plus size={13} aria-hidden="true" /> Add slab
              </button>
            </div>
            <div className="orders-table-wrap">
              <table className="dash-table pricing-table">
                <thead>
                  <tr>
                    <th>Slab</th>
                    <th>From (km)</th>
                    <th>To (km)</th>
                    <th>Rate ({currency}/km)</th>
                    <th aria-label="Remove slab" />
                  </tr>
                </thead>
                <tbody>
                  {bands.map((b, idx) => {
                    const isLast = idx === bands.length - 1;
                    return (
                      <tr key={idx}>
                        <td className="drivers-hint">#{idx + 1}</td>
                        <td>
                          <span className="pricing-input">
                            <input
                              inputMode="decimal"
                              aria-label={`Slab ${idx + 1} from km`}
                              value={b.from_km}
                              disabled={busy || idx > 0}
                              onChange={(e) =>
                                updateBand(idx, { from_km: e.target.value })
                              }
                            />
                            <small>km</small>
                          </span>
                        </td>
                        <td>
                          {isLast ? (
                            <span className="drivers-hint">∞ (open-ended)</span>
                          ) : (
                            <span className="pricing-input">
                              <input
                                inputMode="decimal"
                                aria-label={`Slab ${idx + 1} to km`}
                                value={b.to_km}
                                disabled={busy}
                                onChange={(e) =>
                                  updateBand(idx, { to_km: e.target.value })
                                }
                              />
                              <small>km</small>
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="pricing-input">
                            <input
                              inputMode="decimal"
                              aria-label={`Slab ${idx + 1} per km rate`}
                              value={b.per_km}
                              disabled={busy}
                              onChange={(e) =>
                                updateBand(idx, { per_km: e.target.value })
                              }
                            />
                            <small>/km</small>
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="dash-button drivers-danger"
                            aria-label={`Remove slab ${idx + 1}`}
                            disabled={busy || bands.length <= 1}
                            onClick={() => removeBand(idx)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="drivers-hint mt-1.5">
              Km below slab #1&apos;s start km are covered by the base fare.
              Slabs must be contiguous with the final slab open-ended.
            </p>
          </div>
        )}

        {/* Scalar fare fields */}
        <div className="orders-table-wrap">
          <table className="dash-table pricing-table">
            <thead>
              <tr>
                <th>Component</th>
                <th>Value</th>
                <th>Applies</th>
              </tr>
            </thead>
            <tbody>
              {activeFields.map((f) => (
                <tr key={f.key}>
                  <td>{f.name}</td>
                  <td>
                    <span className="pricing-input">
                      <input
                        inputMode={f.time ? "text" : "decimal"}
                        placeholder={f.time ? "22:00" : undefined}
                        aria-label={f.name}
                        aria-invalid={invalid?.key === f.key}
                        value={values[f.key]}
                        disabled={busy}
                        onChange={(e) =>
                          setValues({ ...values, [f.key]: e.target.value })
                        }
                      />
                      <small>{f.unit}</small>
                    </span>
                  </td>
                  <td className="drivers-hint">{f.applies}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Commission-free components multi-select chips */}
        <div className="mt-4 rounded-lg border border-[var(--line)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Commission-free driver components
              </h3>
              <p className="text-[11px] text-[var(--muted)]">
                {commissionUseDefault
                  ? "Using platform default: Toll and Tip are earned 100% by the driver without commission."
                  : commissionComponents.length === 0
                    ? "0 exemptions: platform commission applies to every driver-earned component."
                    : `${commissionComponents.length} component${commissionComponents.length === 1 ? "" : "s"} exempt from platform commission.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="dash-button"
                disabled={busy || commissionUseDefault}
                onClick={() => {
                  setCommissionUseDefault(true);
                  setCommissionComponents([...DEFAULT_COMMISSION_FREE]);
                }}
              >
                Use default (Toll &amp; Tip)
              </button>
              <button
                type="button"
                className="dash-button"
                disabled={
                  busy ||
                  (!commissionUseDefault && commissionComponents.length === 0)
                }
                onClick={() => {
                  setCommissionUseDefault(false);
                  setCommissionComponents([]);
                }}
              >
                Clear all (0 exemptions)
              </button>
            </div>
          </div>
          <div
            className="mt-2.5 flex flex-wrap gap-1.5"
            role="group"
            aria-label="Commission-free components"
          >
            {COMMISSION_COMPONENTS.map((comp) => {
              const active = selectedCommissionSet.has(comp.value);
              return (
                <button
                  key={comp.value}
                  type="button"
                  aria-pressed={active}
                  disabled={busy}
                  onClick={() => toggleCommissionComponent(comp.value)}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-orange-500 bg-[var(--accent-soft)] text-[var(--accent-text)]"
                      : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-hover)]"
                  }`}
                >
                  {comp.label}
                </button>
              );
            })}
          </div>
        </div>

        {validationMessage && (
          <p className="order-error" role="alert">
            {validationMessage}
          </p>
        )}
        {saveError && (
          <p className="order-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="pricing-actions">
          <button
            type="button"
            className="button"
            disabled={!ready || (base != null && totalChangeCount === 0)}
            onClick={saveDraft}
          >
            {busy ? "Saving…" : "Save as draft"}
          </button>
          <button
            type="button"
            className="button primary"
            disabled={!draft || totalChangeCount > 0 || busy}
            onClick={publish}
          >
            Publish {draft ? `v${draft.version}` : "draft"}
          </button>
        </div>
        {totalChangeCount > 0 && base && (
          <p className="drivers-hint">
            {totalChangeCount} unsaved change{totalChangeCount === 1 ? "" : "s"}
            . Save as draft to preview and publish.
          </p>
        )}
      </DashCard>

      <div className="live-side">
        <DashCard
          title={
            previewCard
              ? `Fare preview · v${previewCard.version}${previewCard.is_live ? " (live)" : " (draft)"}`
              : "Fare preview"
          }
          sub={`Priced by the backend engine. ${distanceKm || "0"} km, ${rideMinutes || "0"} min, ${stopCount || "2"} stops.`}
        >
          {!previewCard ? (
            <p className="dash-empty">Save a draft to preview it.</p>
          ) : (
            <>
              <div
                className="dash-segmented"
                role="group"
                aria-label="Distance presets"
              >
                {distances.map((d) => {
                  const active = Number(distanceKm) === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={active}
                      className={active ? "active" : ""}
                      onClick={() => {
                        const nextDist = String(d);
                        const nextMin = String(Math.round((d / KMPH) * 60));
                        setDistanceKm(nextDist);
                        setRideMinutes(nextMin);
                        if (preview) {
                          void runPreview(previewCard.id, {
                            distanceKm: nextDist,
                            rideMinutes: nextMin,
                          });
                        }
                      }}
                    >
                      {d} km
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[var(--muted)]">Distance (km)</span>
                  <input
                    type="number"
                    min="0.1"
                    max="1000"
                    step="0.5"
                    value={distanceKm}
                    disabled={previewBusy}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--ink)]"
                    onChange={(e) => setDistanceKm(e.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[var(--muted)]">Ride (min)</span>
                  <input
                    type="number"
                    min="0"
                    max="1440"
                    step="1"
                    value={rideMinutes}
                    disabled={previewBusy}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--ink)]"
                    onChange={(e) => setRideMinutes(e.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[var(--muted)]">Stops (2–20)</span>
                  <input
                    type="number"
                    min="2"
                    max="20"
                    step="1"
                    value={stopCount}
                    disabled={previewBusy}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--ink)]"
                    onChange={(e) => setStopCount(e.target.value)}
                  />
                </label>
              </div>

              <div className="pricing-toggles">
                <label>
                  <input
                    type="checkbox"
                    checked={applySurge}
                    disabled={previewBusy}
                    onChange={(e) => {
                      setApplySurge(e.target.checked);
                      if (preview) {
                        void runPreview(previewCard.id, {
                          applySurge: e.target.checked,
                        });
                      }
                    }}
                  />
                  Apply active surge
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={night}
                    disabled={previewBusy}
                    onChange={(e) => {
                      setNight(e.target.checked);
                      if (preview) {
                        void runPreview(previewCard.id, {
                          night: e.target.checked,
                        });
                      }
                    }}
                  />
                  At 11:30 pm
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={priority}
                    disabled={previewBusy}
                    onChange={(e) => {
                      setPriority(e.target.checked);
                      if (preview) {
                        void runPreview(previewCard.id, {
                          priority: e.target.checked,
                        });
                      }
                    }}
                  />
                  Priority booking
                </label>
              </div>

              <button
                type="button"
                className="button"
                disabled={previewBusy}
                onClick={() => void runPreview(previewCard.id)}
              >
                {previewBusy
                  ? "Calculating…"
                  : preview && preview.version === previewCard.version
                    ? "Recalculate preview"
                    : "Show preview"}
              </button>

              {previewError && (
                <p className="order-error mt-2" role="alert">
                  {previewError}
                </p>
              )}

              {preview && preview.version === previewCard.version && result && (
                <>
                  <dl className="pricing-lines">
                    {result.lines.map((l, i) => (
                      <div key={l.component_type + i}>
                        <dt>{l.description || label(l.component_type)}</dt>
                        <dd>{rupees(l.amount, previewCurrency)}</dd>
                      </div>
                    ))}
                    <div>
                      <dt>Subtotal</dt>
                      <dd>{rupees(result.subtotal, previewCurrency)}</dd>
                    </div>
                    {Number(result.discount_amount ?? 0) !== 0 && (
                      <div>
                        <dt>Discount</dt>
                        <dd>
                          -{rupees(result.discount_amount, previewCurrency)}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt>Tax</dt>
                      <dd>{rupees(result.tax_amount, previewCurrency)}</dd>
                    </div>
                  </dl>
                  <p className="pricing-total">
                    <span>Customer pays</span>
                    <strong>
                      {rupees(result.customer_pays, previewCurrency)}
                    </strong>
                  </p>
                  <p className="pricing-driver">
                    Driver earns {rupees(result.driver_earns, previewCurrency)}
                    {Number(result.commission_amount) > 0
                      ? ` after ${Number(result.commission_percent)}% commission (${rupees(result.commission_amount, previewCurrency)})`
                      : ""}
                  </p>
                </>
              )}
              <p className="drivers-hint">
                Post-arrival waiting charges aren&apos;t in the preview. Active
                surge rules are included when &ldquo;Apply active surge&rdquo;
                is checked.
              </p>
            </>
          )}
        </DashCard>

        {versions.length > 0 && (
          <DashCard title="Versions">
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Status</th>
                    <th>From</th>
                  </tr>
                </thead>
                <tbody>
                  {versions.slice(0, 8).map((v) => (
                    <tr key={v.id}>
                      <td>v{v.version}</td>
                      <td>
                        <span
                          className={
                            "order-pill " +
                            (v.is_live
                              ? "good"
                              : v.status === "DRAFT"
                                ? "live"
                                : "")
                          }
                        >
                          {v.is_live ? "Live" : label(v.status)}
                        </span>
                      </td>
                      <td className="orders-date">
                        {dateTime(
                          v.status === "DRAFT"
                            ? v.created_at
                            : v.effective_from,
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DashCard>
        )}
      </div>
    </div>
  );
}
