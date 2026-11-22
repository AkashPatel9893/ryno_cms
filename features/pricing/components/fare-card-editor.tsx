"use client";
import { useState } from "react";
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
};
export type VehicleType = {
  id: string;
  code: string;
  display_name: string;
  max_payload_kg: string | number;
  is_active: boolean;
  has_active_pricing: boolean;
};

/** The editable fare-card fields, named as the backend names them. */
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
  effective_from: string;
  created_at: string;
};

type Field = {
  key: Key;
  name: string;
  unit: string;
  applies: string;
  max?: number;
  time?: boolean;
};
const fields: Field[] = [
  {
    key: "base_fare",
    name: "Base fare",
    unit: "₹",
    applies: "Every order",
    max: 10000,
  },
  {
    key: "km_included_in_base",
    name: "Km included in base",
    unit: "km",
    applies: "Free distance",
    max: 100,
  },
  {
    key: "per_km_after",
    name: "Per km after that",
    unit: "₹",
    applies: "Road distance",
    max: 1000,
  },
  {
    key: "per_minute_ride",
    name: "Per minute of ride time",
    unit: "₹",
    applies: "Trip time",
    max: 100,
  },
  {
    key: "extra_stop_fee",
    name: "Each extra stop",
    unit: "₹",
    applies: "Beyond one drop",
    max: 5000,
  },
  {
    key: "free_loading_minutes",
    name: "Free loading time",
    unit: "min",
    applies: "At each stop",
    max: 240,
  },
  {
    key: "waiting_per_minute",
    name: "Waiting charge",
    unit: "₹/min",
    applies: "After free time",
    max: 100,
  },
  {
    key: "minimum_fare",
    name: "Minimum fare",
    unit: "₹",
    applies: "Floor before fees",
    max: 10000,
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
    applies: "Market local time",
    time: true,
  },
  {
    key: "night_end",
    name: "Night ends",
    unit: "HH:MM",
    applies: "Can cross midnight",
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
    max: 1000,
  },
  {
    key: "tax_percent",
    name: "Tax",
    unit: "%",
    applies: "Only if finance confirms GST",
    max: 28,
  },
  {
    key: "rounding_increment",
    name: "Round total to",
    unit: "₹",
    applies: "1 = whole rupees",
    max: 100,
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
    max: 10000,
  },
  {
    key: "cancellation_compensation_per_km",
    name: "Driver compensation",
    unit: "₹/km",
    applies: "Driven before a cancel",
    max: 1000,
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
const same = (a: string, b: string) =>
  a === b || (a !== "" && b !== "" && Number(a) === Number(b));

type Preview = {
  version: number;
  results: {
    distance_km: string;
    ride_minutes: string;
    lines: { component_type: string; description: string; amount: string }[];
    customer_pays: string;
    commission_percent: string;
    commission_amount: string;
    driver_earns: string;
  }[];
};
const distances = [3, 8, 15, 25];
/** City average used to turn km into ride minutes for the preview only. */
const KMPH = 20;

function fareError(error: unknown) {
  if (error instanceof RequestError && error.code === "VALIDATION_ERROR")
    return new Error("The backend rejected a value. Check the fields.");
  return error;
}

export function FareCardEditor({
  market,
  vehicle,
  actions,
}: {
  market: Market;
  vehicle: VehicleType;
  actions: Actions;
}) {
  const state = useApi<[FareCard[]]>([
    `/admin/fare-rules?market_id=${market.id}&vehicle_type=${vehicle.id}&zone=market`,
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
      key={(draft ?? live)?.id ?? "new"}
      {...{ market, vehicle, actions, live, draft, versions }}
    />
  );
}

function Editor({
  market,
  vehicle,
  actions,
  live,
  draft,
  versions,
}: {
  market: Market;
  vehicle: VehicleType;
  actions: Actions;
  live?: FareCard;
  draft?: FareCard;
  versions: FareCard[];
}) {
  const base = draft ?? live;
  const [values, setValues] = useState<Values>(() => valuesOf(base));
  const [km, setKm] = useState(8);
  const [night, setNight] = useState(false);
  const [priority, setPriority] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  const saved = valuesOf(base);
  const changed = fields.filter((f) => !same(values[f.key], saved[f.key]));
  const invalid = fields.find((f) => {
    const raw = values[f.key].trim();
    if (raw === "") return false;
    if (f.time) return !TIME.test(raw);
    const n = Number(raw);
    return Number.isNaN(n) || n < 0 || (f.max != null && n > f.max);
  });
  const nightHalf =
    (values.night_charge_percent !== "") !==
      (values.night_start !== "" && values.night_end !== "") ||
    (values.night_start !== "") !== (values.night_end !== "");
  const ready = Number(values.base_fare) > 0 && !invalid && !nightHalf && !busy;

  async function runPreview(planId: string, n = night, p = priority) {
    const at = new Date();
    if (n) at.setHours(23, 30, 0, 0);
    const res = await post<Preview>("/admin/fare-rules/preview", {
      plan_id: planId,
      trips: distances.map((d) => ({
        distance_km: d,
        ride_minutes: Math.round((d / KMPH) * 60),
      })),
      at: at.toISOString(),
      priority: p,
    });
    setPreview(res);
  }

  /** Saves the edits as a new draft version (the live one is never changed) and previews it. */
  const saveDraft = () =>
    attempt(actions, async () => {
      setBusy(true);
      try {
        const body: Record<string, string | number | null> = {};
        for (const f of base ? changed : fields) {
          const raw = values[f.key].trim();
          if (raw === "" && !base) continue;
          body[f.key] = raw === "" ? null : raw;
        }
        const card = base
          ? await api<FareCard>(`/admin/fare-rules/${base.id}`, {
              method: "PATCH",
              body: JSON.stringify(body),
            })
          : await post<FareCard>("/admin/fare-rules", {
              ...body,
              name: `${market.code} · ${vehicle.display_name}`,
              market_id: market.id,
              vehicle_type_id: vehicle.id,
            });
        actions.refresh();
        actions.notify(`Draft v${card.version} saved. Check it, then publish.`);
      } catch (error) {
        throw fareError(error);
      } finally {
        setBusy(false);
      }
    });

  const publish = () =>
    draft &&
    actions.dialog({
      title: `Publish ${vehicle.display_name} fares`,
      body: (
        <p className="muted">
          Draft v{draft.version} becomes the live fare for{" "}
          {vehicle.display_name} in {market.name} for new bookings from now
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
          `${vehicle.display_name} fares v${draft.version} are live.`,
        );
      },
    });

  const previewCard = draft ?? live;
  const result = preview?.results.find((r) => Number(r.distance_km) === km);

  return (
    <div className="pricing-body">
      <DashCard
        title={`Fare card · ${vehicle.display_name} · ${market.name}`}
        sub={
          draft
            ? `Editing draft v${draft.version}${live ? ` · v${live.version} is live` : " · nothing live yet"}.`
            : live
              ? `v${live.version} is live. Saving makes a new draft; it goes live only when you publish.`
              : "No fare card yet. Customers can't book this vehicle."
        }
      >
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
              {fields.map((f) => (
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
        {invalid && (
          <p className="order-error" role="alert">
            {invalid.time
              ? `${invalid.name} must look like 22:00.`
              : `${invalid.name} must be between 0 and ${invalid.max}.`}
          </p>
        )}
        {!invalid && nightHalf && (
          <p className="order-error" role="alert">
            Fill in the night charge with both start and end times, or leave all
            three empty.
          </p>
        )}
        <div className="pricing-actions">
          <button
            type="button"
            className="button"
            disabled={!ready || (base != null && changed.length === 0)}
            onClick={saveDraft}
          >
            {busy ? "Saving…" : "Save as draft"}
          </button>
          <button
            type="button"
            className="button primary"
            disabled={!draft || changed.length > 0 || busy}
            onClick={publish}
          >
            Publish {draft ? `v${draft.version}` : "draft"}
          </button>
        </div>
        {changed.length > 0 && base && (
          <p className="drivers-hint">
            {changed.length} unsaved change{changed.length === 1 ? "" : "s"}.
            Save as draft to preview and publish.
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
          sub={`Priced by the backend engine. ${km} km, about ${Math.round((km / KMPH) * 60)} min, one drop.`}
        >
          {!previewCard ? (
            <p className="dash-empty">Save a draft to preview it.</p>
          ) : (
            <>
              <div
                className="dash-segmented"
                role="group"
                aria-label="Distance"
              >
                {distances.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={km === d}
                    className={km === d ? "active" : ""}
                    onClick={() => setKm(d)}
                  >
                    {d} km
                  </button>
                ))}
              </div>
              <div className="pricing-toggles">
                <label>
                  <input
                    type="checkbox"
                    checked={night}
                    onChange={(e) => {
                      setNight(e.target.checked);
                      if (preview)
                        void attempt(actions, () =>
                          runPreview(previewCard.id, e.target.checked),
                        );
                    }}
                  />
                  At 11:30 pm
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={priority}
                    onChange={(e) => {
                      setPriority(e.target.checked);
                      if (preview)
                        void attempt(actions, () =>
                          runPreview(previewCard.id, night, e.target.checked),
                        );
                    }}
                  />
                  Priority booking
                </label>
              </div>
              {!preview || preview.version !== previewCard.version ? (
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    attempt(actions, () => runPreview(previewCard.id))
                  }
                >
                  Show preview
                </button>
              ) : result ? (
                <>
                  <dl className="pricing-lines">
                    {result.lines.map((l, i) => (
                      <div key={l.component_type + i}>
                        <dt>{l.description || label(l.component_type)}</dt>
                        <dd>{rupees(l.amount)}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="pricing-total">
                    <span>Customer pays</span>
                    <strong>{rupees(result.customer_pays)}</strong>
                  </p>
                  <p className="pricing-driver">
                    Driver earns {rupees(result.driver_earns)}
                    {Number(result.commission_amount) > 0
                      ? ` after ${Number(result.commission_percent)}% commission (${rupees(result.commission_amount)})`
                      : ""}
                  </p>
                </>
              ) : null}
              <p className="drivers-hint">
                Surge and waiting charges aren&apos;t in the preview.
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
