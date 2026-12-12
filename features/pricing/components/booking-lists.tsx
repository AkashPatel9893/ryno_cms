"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { api, dateTime, useApi, type Actions } from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import type { Market, VehicleType } from "./fare-card-editor";

type Kind = "booking-notes" | "restricted-items";
type Row = {
  id: string;
  vehicle_type_id: string | null;
  language: string;
  sort_order: number;
  text: string;
  is_active: boolean;
  updated_at: string;
};
type Language = { code: string; label: string; native_label?: string };
type Preview = {
  booking_notes: string[];
  restricted_items: string[];
  values: Record<string, string | number | null>;
  pricing_plan_id?: string;
  pricing_plan_version?: number;
};

const KINDS: Record<
  Kind,
  { title: string; noun: string; max: number; sub: string; vehicleSub: string }
> = {
  "booking-notes": {
    title: "Read before booking",
    noun: "note",
    max: 500,
    sub: "Shown on the booking review. You can use {free_loading_minutes}, {waiting_per_minute} and {max_payload_kg}; they are filled from the live fare card. A note whose value is missing (for example no waiting charge) is left out.",
    vehicleSub:
      "A note here replaces the all-vehicles note with the same sort order, for this vehicle only.",
  },
  "restricted-items": {
    title: "Restricted items",
    noun: "item",
    max: 500,
    sub: "Goods we don't carry. Plain text only (up to 500 characters).",
    vehicleSub:
      "Customers see the all-vehicles items first, then these extra items for this vehicle.",
  },
};

const COMING_SOON_LANGUAGES = ["Kannada", "Tamil", "Telugu"];

const reasonField = {
  name: "reason",
  label: "Reason (at least 3 characters, kept in the audit log)",
  required: true,
};

function readReason(form: FormData) {
  const reason = String(form.get("reason") || "").trim();
  if (reason.length < 3)
    throw new Error("Enter a reason of at least 3 characters.");
  return reason;
}

function readSortOrder(form: FormData, required: boolean): number | undefined {
  const raw = String(form.get("sort_order") || "").trim();
  if (!raw) {
    if (required) throw new Error("Enter a sort order (0 to 100000).");
    return undefined;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 100_000)
    throw new Error("Sort order must be a whole number from 0 to 100000.");
  return n;
}

/**
 * The booking-review notes and restricted-items lists the customer app shows (backend Q9). Each list is kept
 * per language and either for every vehicle or for one vehicle type; the preview shows them filled in for the
 * market and vehicle picked above, exactly as customers see them.
 */
export function BookingLists({
  market,
  vehicle,
  actions,
}: {
  market: Market;
  vehicle: VehicleType;
  actions: Actions;
}) {
  const [language, setLanguage] = useState("en");
  const [forVehicle, setForVehicle] = useState(false);
  const languages = useApi<[Language[]]>(["/config/languages"]);
  const scope = {
    vehicleId: forVehicle ? vehicle.id : null,
    language,
    label: forVehicle ? `${vehicle.display_name} only` : "All vehicles",
  };

  return (
    <section className="booking-lists">
      <div className="booking-lists-head">
        <div>
          <h2>Booking notes and restricted items</h2>
          <p className="muted">
            What customers read before they book. Until a list has rows, the app
            shows its built-in text.
          </p>
        </div>
        <div className="booking-lists-pickers">
          <label>
            <span>Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {(languages.data?.[0] ?? [{ code: "en", label: "English" }]).map(
                (l) => (
                  <option key={l.code} value={l.code}>
                    {l.native_label && l.native_label !== l.label
                      ? `${l.label} (${l.native_label})`
                      : l.label}
                  </option>
                ),
              )}
            </select>
          </label>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--muted)]"
            title="Backend SUPPORTED_LANGUAGES currently accepts English (en) and Hindi (hi) only."
          >
            <span>{COMING_SOON_LANGUAGES.join(" / ")}</span>
            <span className="order-pill wait">Coming soon</span>
          </span>
          <div
            className="dash-segmented"
            role="group"
            aria-label="Which vehicles"
          >
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={forVehicle === v}
                className={forVehicle === v ? "active" : ""}
                onClick={() => setForVehicle(v)}
              >
                {v ? `${vehicle.display_name} only` : "All vehicles"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="pricing-body">
        <ListCard kind="booking-notes" scope={scope} actions={actions} />
        <ListCard kind="restricted-items" scope={scope} actions={actions} />
      </div>
      <PreviewCard market={market} vehicle={vehicle} language={language} />
    </section>
  );
}

type Scope = { vehicleId: string | null; language: string; label: string };

function ListCard({
  kind,
  scope,
  actions,
}: {
  kind: Kind;
  scope: Scope;
  actions: Actions;
}) {
  const meta = KINDS[kind];
  const state = useApi<[Row[]]>([
    `/admin/${kind}?${new URLSearchParams({
      language: scope.language,
      vehicle_type_id: scope.vehicleId ?? "all",
    })}`,
  ]);
  const rows = (state.data?.[0] ?? [])
    .filter(
      (r) =>
        r.vehicle_type_id === scope.vehicleId && r.language === scope.language,
    )
    .sort((a, b) => a.sort_order - b.sort_order);

  const done = (message: string) => {
    actions.refresh();
    actions.notify(message);
  };
  const readText = (form: FormData) => {
    const text = String(form.get("text") || "").trim();
    if (!text) throw new Error("Enter the text.");
    if (text.length > meta.max)
      throw new Error(`Keep it to ${meta.max} characters.`);
    return text;
  };
  const textField = (value = "") => ({
    name: "text",
    label: `Text (up to ${meta.max} characters)`,
    type: "textarea",
    required: true,
    value,
  });

  const add = () =>
    actions.dialog({
      title: `Add ${meta.noun} · ${scope.label}`,
      fields: [
        textField(),
        {
          name: "sort_order",
          label:
            kind === "booking-notes" && scope.vehicleId
              ? "Sort order (optional; match an all-vehicles note's order to override it)"
              : "Sort order (optional, blank = after last)",
          type: "number",
          min: "0",
          max: "100000",
          step: "1",
          placeholder: "Auto",
        },
        {
          name: "is_active",
          label: "Visibility",
          value: "true",
          options: [
            { value: "true", label: "Shown immediately" },
            { value: "false", label: "Hidden (save as draft)" },
          ],
        },
        reasonField,
      ],
      submitLabel: "Add",
      submit: async (form) => {
        const sortOrder = readSortOrder(form, false);
        const body: Record<string, unknown> = {
          vehicle_type_id: scope.vehicleId,
          language: scope.language,
          text: readText(form),
          is_active: form.get("is_active") !== "false",
          reason: readReason(form),
        };
        if (sortOrder !== undefined) body.sort_order = sortOrder;
        await api(`/admin/${kind}`, {
          method: "POST",
          body: JSON.stringify(body),
        });
        done(`${meta.title}: ${meta.noun} added.`);
      },
    });

  const edit = (row: Row) =>
    actions.dialog({
      title: `Edit ${meta.noun}`,
      fields: [
        textField(row.text),
        {
          name: "sort_order",
          label:
            kind === "booking-notes" && scope.vehicleId
              ? "Sort order (match an all-vehicles note's order to override it)"
              : "Sort order (0–100000)",
          type: "number",
          min: "0",
          max: "100000",
          step: "1",
          required: true,
          value: String(row.sort_order),
        },
        reasonField,
      ],
      submitLabel: "Save",
      submit: async (form) => {
        await api(`/admin/${kind}/${row.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            text: readText(form),
            sort_order: readSortOrder(form, true),
            reason: readReason(form),
          }),
        });
        done(`${meta.title}: ${meta.noun} saved.`);
      },
    });

  const toggle = (row: Row) =>
    actions.dialog({
      title: `${row.is_active ? "Hide" : "Show"} ${meta.noun}`,
      body: <p className="muted">“{row.text}”</p>,
      fields: [reasonField],
      submitLabel: row.is_active ? "Hide" : "Show",
      submit: async (form) => {
        await api(`/admin/${kind}/${row.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            is_active: !row.is_active,
            reason: readReason(form),
          }),
        });
        done(
          `${meta.title}: ${meta.noun} ${row.is_active ? "hidden" : "shown"}.`,
        );
      },
    });

  const remove = (row: Row) =>
    actions.dialog({
      title: `Delete ${meta.noun}`,
      body: (
        <p className="muted">
          “{row.text}” is removed for good; the audit log keeps its text. To
          take it out for a while, hide it instead.
        </p>
      ),
      fields: [reasonField],
      submitLabel: "Delete",
      submit: async (form) => {
        await api(
          `/admin/${kind}/${row.id}?${new URLSearchParams({ reason: readReason(form) })}`,
          { method: "DELETE" },
        );
        done(`${meta.title}: ${meta.noun} deleted.`);
      },
    });

  const move = (index: number, by: -1 | 1) => {
    const ids = rows.map((r) => r.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    actions.dialog({
      title: `Move ${meta.noun} ${by < 0 ? "up" : "down"}`,
      body: <p className="muted">“{rows[index].text}”</p>,
      fields: [reasonField],
      submitLabel: "Move",
      submit: async (form) => {
        await api(`/admin/${kind}/order`, {
          method: "PUT",
          body: JSON.stringify({
            vehicle_type_id: scope.vehicleId,
            language: scope.language,
            ids,
            reason: readReason(form),
          }),
        });
        done(`${meta.title}: order saved.`);
      },
    });
  };

  return (
    <DashCard
      title={`${meta.title} · ${scope.label}`}
      sub={scope.vehicleId ? `${meta.sub} ${meta.vehicleSub}` : meta.sub}
      action={
        <button type="button" className="dash-button" onClick={add}>
          <Plus size={13} aria-hidden="true" /> Add
        </button>
      }
    >
      {!state.data ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : rows.length === 0 ? (
        <p className="dash-empty orders-empty">
          Nothing here yet for this language.
        </p>
      ) : (
        <ol className="booking-list">
          {rows.map((row, i) => (
            <li key={row.id} className={row.is_active ? "" : "is-hidden"}>
              <div>
                <p>{row.text}</p>
                <small>
                  Order #{row.sort_order} · {row.is_active ? "Shown" : "Hidden"}{" "}
                  · updated {dateTime(row.updated_at)}
                </small>
              </div>
              <div className="drivers-row-actions">
                <button
                  type="button"
                  className="dash-button"
                  aria-label="Move up"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="dash-button"
                  aria-label="Move down"
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="dash-button"
                  onClick={() => edit(row)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="dash-button"
                  onClick={() => toggle(row)}
                >
                  {row.is_active ? "Hide" : "Show"}
                </button>
                <button
                  type="button"
                  className="dash-button"
                  onClick={() => remove(row)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </DashCard>
  );
}

function PreviewCard({
  market,
  vehicle,
  language,
}: {
  market: Market;
  vehicle: VehicleType;
  language: string;
}) {
  const state = useApi<[Preview]>([
    `/admin/booking-notes/preview?${new URLSearchParams({
      vehicle_type_id: vehicle.id,
      market_id: market.id,
      language,
    })}`,
  ]);
  const preview = state.data?.[0];
  return (
    <DashCard
      title={`Customer preview · ${vehicle.display_name} in ${market.name}`}
      sub="Exactly what a customer quoting this vehicle sees, filled from the market's live fare card. A zone fare card may show other numbers."
      action={
        preview?.pricing_plan_version != null ? (
          <span className="order-pill good">
            Fare card v{preview.pricing_plan_version}
          </span>
        ) : undefined
      }
    >
      {!preview ? (
        <p className="dash-empty">{state.error ?? "Loading…"}</p>
      ) : (
        <div className="booking-preview">
          <div>
            <h4>Read before booking</h4>
            {preview.booking_notes.length ? (
              <ul>
                {preview.booking_notes.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">No notes; the app shows its own text.</p>
            )}
          </div>
          <div>
            <h4>Restricted items</h4>
            {preview.restricted_items.length ? (
              <ul>
                {preview.restricted_items.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">No items; the app shows its own list.</p>
            )}
          </div>
          <p className="drivers-hint">
            {preview.pricing_plan_version != null
              ? `Live fare card v${preview.pricing_plan_version} · `
              : ""}
            Values:{" "}
            {Object.entries(preview.values)
              .map(([k, v]) => `{${k}} = ${v ?? "none (note left out)"}`)
              .join(" · ")}
          </p>
        </div>
      )}
    </DashCard>
  );
}
