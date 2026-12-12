"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import {
  api,
  label,
  post,
  RequestError,
  rupees,
  type Actions,
} from "@/lib/cms/client";

export type SettingItem = {
  key: string;
  description: string;
  market_id: string | null;
  source: "MARKET" | "GLOBAL" | "DEFAULT";
  value: Record<string, unknown>;
  default: Record<string, unknown>;
  version: number | null;
  updated_at: string | null;
};

const WEEKDAYS = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;

const STACKING_MODES = [
  { value: "ALL", label: "ALL — Pay every overlapping programme" },
  {
    value: "HIGHEST_ONLY",
    label: "HIGHEST_ONLY — Pay only the single biggest reached reward",
  },
  {
    value: "EXCLUSIVE",
    label: "EXCLUSIVE — Block activating overlapping programmes",
  },
] as const;

const CUSTOMER_TRIGGERS = [
  { value: "SIGNED_UP", label: "SIGNED_UP — Upon sign-up" },
  {
    value: "FIRST_ORDER_COMPLETED",
    label: "FIRST_ORDER_COMPLETED — After first delivered order",
  },
] as const;

const DRIVER_TRIGGERS = [
  { value: "SIGNED_UP", label: "SIGNED_UP — Upon sign-up" },
  { value: "APPROVED", label: "APPROVED — Upon KYC approval" },
  {
    value: "TRIPS_COMPLETED",
    label: "TRIPS_COMPLETED — After completing N trips",
  },
] as const;

const DECIMAL_RE = /^\d{1,8}(\.\d{1,2})?$/;

function asStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function parseOptionalInt(
  raw: string,
  fieldLabel: string,
  min: number,
  max: number,
): number | null {
  const text = raw.trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) {
    throw new Error(`${fieldLabel} must be a whole number.`);
  }
  const n = Number(text);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${fieldLabel} must be between ${min} and ${max}.`);
  }
  return n;
}

function parseOptionalDecimal(raw: string, fieldLabel: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (!DECIMAL_RE.test(text)) {
    throw new Error(
      `${fieldLabel} must be a non-negative amount with at most 2 decimal places.`,
    );
  }
  return text;
}

function parseRequiredDecimal(raw: string, fieldLabel: string): string {
  const parsed = parseOptionalDecimal(raw, fieldLabel);
  if (parsed === null) {
    throw new Error(`${fieldLabel} is required.`);
  }
  return parsed;
}

export function extractSettingValidationErrors(error: unknown): string[] {
  if (!(error instanceof RequestError)) {
    return [error instanceof Error ? error.message : "Could not save rule."];
  }
  if (error.code === "SETTING_VALUE_INVALID") {
    const details = error.details as { errors?: unknown } | null;
    if (Array.isArray(details?.errors) && details.errors.length > 0) {
      const formatted = details.errors
        .map((item) => {
          if (!item || typeof item !== "object") return String(item);
          const rec = item as { loc?: unknown; msg?: unknown };
          const loc = Array.isArray(rec.loc)
            ? rec.loc.map(String).join(".")
            : "";
          const msg =
            typeof rec.msg === "string" ? rec.msg : "Invalid field value";
          return loc ? `${loc}: ${msg}` : msg;
        })
        .filter(Boolean);
      if (formatted.length > 0) return formatted;
    }
  }
  return [error.message];
}

export function displayRowsForSetting(
  setting: SettingItem,
): { key: string; label: string; value: string }[] {
  const v = setting.value;
  switch (setting.key) {
    case "payouts.limits":
      return [
        {
          key: "transfers_per_week",
          label: "Transfers per week",
          value:
            v.transfers_per_week == null
              ? "Unlimited"
              : String(v.transfers_per_week),
        },
        {
          key: "renew_day",
          label: "Week renew day",
          value: v.renew_day ? label(v.renew_day) : "Monday",
        },
        {
          key: "minimum_amount",
          label: "Minimum amount",
          value:
            v.minimum_amount == null ? "No minimum" : rupees(v.minimum_amount),
        },
      ];
    case "incentives.stacking":
      return [
        {
          key: "mode",
          label: "Stacking mode",
          value: v.mode ? String(v.mode) : "HIGHEST_ONLY",
        },
      ];
    case "incentives.caps":
      return [
        {
          key: "daily_max",
          label: "Daily cap",
          value: v.daily_max == null ? "No cap" : rupees(v.daily_max),
        },
        {
          key: "weekly_max",
          label: "Weekly cap",
          value: v.weekly_max == null ? "No cap" : rupees(v.weekly_max),
        },
      ];
    case "referrals.policy": {
      const cust = asObj(v.customer_referee);
      const drv = asObj(v.driver_referee);
      const drvTrigger = asStr(drv.trigger) || "TRIPS_COMPLETED";
      const drvSummary =
        drvTrigger === "TRIPS_COMPLETED" && drv.trips != null
          ? `${label(drvTrigger)} (${drv.trips} ${Number(drv.trips) === 1 ? "trip" : "trips"})`
          : label(drvTrigger);
      return [
        {
          key: "referrer_amount",
          label: "Referrer bonus",
          value: rupees(v.referrer_amount),
        },
        {
          key: "referee_amount",
          label: "Referee bonus",
          value:
            Number(v.referee_amount ?? 0) === 0
              ? `${rupees(0)} (Off)`
              : rupees(v.referee_amount),
        },
        {
          key: "customer_referee",
          label: "Customer referee trigger",
          value: label(asStr(cust.trigger) || "FIRST_ORDER_COMPLETED"),
        },
        {
          key: "driver_referee",
          label: "Driver referee trigger",
          value: drvSummary,
        },
        {
          key: "deadline_days",
          label: "Deadline",
          value:
            v.deadline_days == null
              ? "No deadline"
              : `${v.deadline_days} ${Number(v.deadline_days) === 1 ? "day" : "days"}`,
        },
      ];
    }
    case "referrals.driver_referrer_enabled":
      return [
        {
          key: "enabled",
          label: "Drivers can refer",
          value: Boolean(v.enabled) ? "Enabled (Yes)" : "Disabled (No)",
        },
      ];
    default:
      return Object.entries(v).map(([k, val]) => ({
        key: k,
        label: label(k.replaceAll(".", "_")),
        value:
          val === null || val === undefined
            ? "Not set"
            : typeof val === "boolean"
              ? val
                ? "Yes"
                : "No"
              : typeof val === "object"
                ? JSON.stringify(val)
                : String(val),
      }));
  }
}

type DraftState = {
  // payouts.limits
  transfersPerWeek: string;
  renewDay: string;
  minimumAmount: string;
  // incentives.stacking
  stackingMode: string;
  // incentives.caps
  dailyMax: string;
  weeklyMax: string;
  // referrals.policy
  referrerAmount: string;
  refereeAmount: string;
  customerTrigger: string;
  driverTrigger: string;
  driverTrips: string;
  deadlineDays: string;
  // referrals.driver_referrer_enabled
  driverReferrerEnabled: boolean;
  // fallback JSON
  rawJson: string;
};

function draftFromSetting(s: SettingItem): DraftState {
  const v = s.value;
  const cust = asObj(v.customer_referee);
  const drv = asObj(v.driver_referee);
  return {
    transfersPerWeek: asStr(v.transfers_per_week),
    renewDay: asStr(v.renew_day) || "MONDAY",
    minimumAmount: asStr(v.minimum_amount),
    stackingMode: asStr(v.mode) || "HIGHEST_ONLY",
    dailyMax: asStr(v.daily_max),
    weeklyMax: asStr(v.weekly_max),
    referrerAmount: asStr(v.referrer_amount),
    refereeAmount: asStr(v.referee_amount),
    customerTrigger: asStr(cust.trigger) || "FIRST_ORDER_COMPLETED",
    driverTrigger: asStr(drv.trigger) || "TRIPS_COMPLETED",
    driverTrips: asStr(drv.trips ?? 1),
    deadlineDays: asStr(v.deadline_days),
    driverReferrerEnabled: Boolean(v.enabled),
    rawJson: JSON.stringify(v, null, 2),
  };
}

function buildPayload(key: string, d: DraftState): Record<string, unknown> {
  switch (key) {
    case "payouts.limits":
      return {
        transfers_per_week: parseOptionalInt(
          d.transfersPerWeek,
          "Transfers per week",
          1,
          100,
        ),
        renew_day: d.renewDay,
        minimum_amount: parseOptionalDecimal(
          d.minimumAmount,
          "Minimum transfer amount",
        ),
      };
    case "incentives.stacking":
      return { mode: d.stackingMode };
    case "incentives.caps":
      return {
        daily_max: parseOptionalDecimal(d.dailyMax, "Daily cap"),
        weekly_max: parseOptionalDecimal(d.weeklyMax, "Weekly cap"),
      };
    case "referrals.policy": {
      const driverTrips =
        d.driverTrigger === "TRIPS_COMPLETED"
          ? parseOptionalInt(d.driverTrips, "Required driver trips", 1, 1000)
          : null;
      if (d.driverTrigger === "TRIPS_COMPLETED" && driverTrips === null) {
        throw new Error(
          "Driver trips (1–1000) is required when trigger is TRIPS_COMPLETED.",
        );
      }
      return {
        referrer_amount: parseRequiredDecimal(
          d.referrerAmount,
          "Referrer amount",
        ),
        referee_amount: parseRequiredDecimal(d.refereeAmount, "Referee amount"),
        // Customer referee never exposes or sends a trips count.
        customer_referee: {
          trigger: d.customerTrigger,
          trips: null,
        },
        driver_referee: {
          trigger: d.driverTrigger,
          trips: driverTrips,
        },
        deadline_days: parseOptionalInt(
          d.deadlineDays,
          "Deadline (days)",
          1,
          365,
        ),
      };
    }
    case "referrals.driver_referrer_enabled":
      return { enabled: d.driverReferrerEnabled };
    default: {
      const parsed: unknown = JSON.parse(d.rawJson);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Setting value must be a JSON object.");
      }
      return parsed as Record<string, unknown>;
    }
  }
}

export function SettingEditorModal({
  setting: initialSetting,
  scope,
  scopeName,
  actions,
  onClose,
}: {
  setting: SettingItem;
  scope: string;
  scopeName: string;
  actions: Actions;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [setting, setSetting] = useState<SettingItem>(initialSetting);
  const [draft, setDraft] = useState<DraftState>(() =>
    draftFromSetting(initialSetting),
  );
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [versionConflict, setVersionConflict] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  const ownVersion =
    setting.source === (scope ? "MARKET" : "GLOBAL") ? setting.version : null;

  async function handleReloadLatest() {
    setReloading(true);
    setErrors([]);
    try {
      const fresh = await api<SettingItem>(
        `/admin/settings/${encodeURIComponent(setting.key)}${scope ? `?market_id=${encodeURIComponent(scope)}` : ""}`,
      );
      setSetting(fresh);
      setDraft(draftFromSetting(fresh));
      setVersionConflict(false);
      actions.refresh();
      actions.notify("Loaded latest setting value.");
    } catch (err) {
      setErrors([
        err instanceof Error
          ? err.message
          : "Could not reload the latest value.",
      ]);
    } finally {
      setReloading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors([]);
    setVersionConflict(false);

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3 || trimmedReason.length > 500) {
      setErrors(["Write a reason between 3 and 500 characters."]);
      return;
    }

    let valuePayload: Record<string, unknown>;
    try {
      valuePayload = buildPayload(setting.key, draft);
    } catch (err) {
      setErrors([err instanceof Error ? err.message : "Invalid input."]);
      return;
    }

    setBusy(true);
    try {
      await api<SettingItem>(
        `/admin/settings/${encodeURIComponent(setting.key)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            market_id: scope || null,
            value: valuePayload,
            version: ownVersion,
            reason: trimmedReason,
          }),
        },
      );
      actions.refresh();
      actions.notify(`${label(setting.key.replaceAll(".", "_"))} saved.`);
      onClose();
    } catch (err) {
      if (err instanceof RequestError && err.code === "VERSION_CONFLICT") {
        setVersionConflict(true);
        setErrors([
          "This setting was updated by someone else. Reload the latest version before saving.",
        ]);
      } else {
        setErrors(extractSettingValidationErrors(err));
      }
    } finally {
      setBusy(false);
    }
  }

  const defaults = setting.default;

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={`Edit ${setting.key}`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && !reloading) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !reloading) {
          const bounds = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < bounds.left ||
            e.clientX > bounds.right ||
            e.clientY < bounds.top ||
            e.clientY > bounds.bottom
          ) {
            onClose();
          }
        }
      }}
    >
      <div className="panel-heading modal-heading">
        <h2>
          {label(setting.key.replaceAll(".", "_"))} · {scopeName}
        </h2>
        <button
          type="button"
          className="close"
          aria-label="Close dialog"
          disabled={busy || reloading}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <p className="muted">{setting.description}</p>

      <form className="stack mt-4" onSubmit={(e) => void handleSubmit(e)}>
        {setting.key === "payouts.limits" && (
          <>
            <label>
              Transfers per week (1–100; leave empty for unlimited)
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                disabled={busy}
                placeholder="Unlimited"
                value={draft.transfersPerWeek}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, transfersPerWeek: e.target.value }))
                }
              />
            </label>
            <label>
              Week renew day (restarts at 00:00)
              <select
                disabled={busy}
                value={draft.renewDay}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, renewDay: e.target.value }))
                }
              >
                {WEEKDAYS.map((day) => (
                  <option key={day} value={day}>
                    {label(day)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Minimum transfer amount in ₹ (default:{" "}
              {defaults.minimum_amount == null
                ? "None"
                : rupees(defaults.minimum_amount)}
              ; empty = no minimum)
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={busy}
                placeholder="No minimum"
                value={draft.minimumAmount}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, minimumAmount: e.target.value }))
                }
              />
            </label>
          </>
        )}

        {setting.key === "incentives.stacking" && (
          <label>
            Stacking mode
            <select
              disabled={busy}
              value={draft.stackingMode}
              onChange={(e) =>
                setDraft((d) => ({ ...d, stackingMode: e.target.value }))
              }
            >
              {STACKING_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {setting.key === "incentives.caps" && (
          <>
            <label>
              Daily maximum per driver in ₹ (leave empty for no daily cap)
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={busy}
                placeholder="No daily cap"
                value={draft.dailyMax}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, dailyMax: e.target.value }))
                }
              />
            </label>
            <label>
              Weekly maximum per driver in ₹ (leave empty for no weekly cap)
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={busy}
                placeholder="No weekly cap"
                value={draft.weeklyMax}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, weeklyMax: e.target.value }))
                }
              />
            </label>
          </>
        )}

        {setting.key === "referrals.policy" && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label>
                Referrer bonus (₹)
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  disabled={busy}
                  value={draft.referrerAmount}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, referrerAmount: e.target.value }))
                  }
                />
              </label>
              <label>
                Referee bonus (₹, 0 = off)
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  disabled={busy}
                  value={draft.refereeAmount}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, refereeAmount: e.target.value }))
                  }
                />
              </label>
            </div>

            <label>
              Customer referee trigger
              <select
                disabled={busy}
                value={draft.customerTrigger}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, customerTrigger: e.target.value }))
                }
              >
                {CUSTOMER_TRIGGERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Driver referee trigger
              <select
                disabled={busy}
                value={draft.driverTrigger}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    driverTrigger: e.target.value,
                    driverTrips:
                      e.target.value === "TRIPS_COMPLETED" && !d.driverTrips
                        ? "1"
                        : d.driverTrips,
                  }))
                }
              >
                {DRIVER_TRIGGERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            {draft.driverTrigger === "TRIPS_COMPLETED" && (
              <label>
                Completed trips required for driver referee (1–1000)
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step={1}
                  required
                  disabled={busy}
                  value={draft.driverTrips}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, driverTrips: e.target.value }))
                  }
                />
              </label>
            )}

            <label>
              Deadline in days (1–365; leave empty for no deadline)
              <input
                type="number"
                min={1}
                max={365}
                step={1}
                disabled={busy}
                placeholder="No deadline"
                value={draft.deadlineDays}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, deadlineDays: e.target.value }))
                }
              />
            </label>
          </>
        )}

        {setting.key === "referrals.driver_referrer_enabled" && (
          <label>
            Allow drivers to refer friends
            <select
              disabled={busy}
              value={draft.driverReferrerEnabled ? "true" : "false"}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  driverReferrerEnabled: e.target.value === "true",
                }))
              }
            >
              <option value="true">Enabled (Yes)</option>
              <option value="false">Disabled (No)</option>
            </select>
          </label>
        )}

        {setting.key !== "payouts.limits" &&
          setting.key !== "incentives.stacking" &&
          setting.key !== "incentives.caps" &&
          setting.key !== "referrals.policy" &&
          setting.key !== "referrals.driver_referrer_enabled" && (
            <label>
              Setting JSON value
              <textarea
                className="modal-textarea"
                rows={6}
                disabled={busy}
                value={draft.rawJson}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, rawJson: e.target.value }))
                }
              />
            </label>
          )}

        <label>
          Reason for change (3–500 characters)
          <input
            type="text"
            required
            maxLength={500}
            disabled={busy}
            placeholder="Why are you changing this business rule?"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>

        {versionConflict && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs"
          >
            <span>
              Version conflict — this setting changed since you opened it.
            </span>
            <button
              type="button"
              className="dash-button inline-flex items-center gap-1"
              disabled={reloading}
              onClick={() => void handleReloadLatest()}
            >
              <RefreshCw size={13} aria-hidden="true" />
              {reloading ? "Reloading…" : "Reload latest"}
            </button>
          </div>
        )}

        {errors.length > 0 && !versionConflict && (
          <div role="alert" className="inline-error">
            {errors.length === 1 ? (
              <p>{errors[0]}</p>
            ) : (
              <ul className="m-0 list-disc pl-4">
                {errors.map((msg, i) => (
                  <li key={i}>{msg}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            className="button"
            disabled={busy || reloading}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="button primary"
            disabled={busy || reloading || versionConflict}
          >
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function openResetSettingDialog(
  actions: Actions,
  s: SettingItem,
  scope: string,
  scopeName: string,
) {
  actions.dialog({
    title: `Reset ${label(s.key.replaceAll(".", "_"))} · ${scopeName}`,
    body: (
      <p className="muted">
        {scope
          ? "This market will inherit the All markets (Global) value again."
          : "All markets will fall back to the built-in code default unless overridden per market."}
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (3–500 characters)",
        required: true,
        placeholder: "Why are you resetting this rule?",
      },
    ],
    submitLabel: "Reset",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3 || reason.length > 500) {
        throw new Error("Write a reason between 3 and 500 characters.");
      }
      try {
        await post(`/admin/settings/${encodeURIComponent(s.key)}/reset`, {
          market_id: scope || null,
          version: s.version,
          reason,
        });
      } catch (err) {
        if (err instanceof RequestError && err.code === "VERSION_CONFLICT") {
          actions.refresh();
          throw new Error(
            "This setting changed in the background. Close this dialog and try again with the refreshed value.",
          );
        }
        throw err;
      }
      actions.refresh();
      actions.notify("Rule reset.");
    },
  });
}
