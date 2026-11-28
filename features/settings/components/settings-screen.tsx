"use client";
import { useState } from "react";
import {
  dateTime,
  label,
  post,
  api,
  useApi,
  type Actions,
  type FormField,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";

type Setting = {
  key: string;
  description: string;
  market_id: string | null;
  source: "MARKET" | "GLOBAL" | "DEFAULT";
  value: Record<string, unknown>;
  default: Record<string, unknown>;
  version: number | null;
  updated_at: string | null;
};
type Market = { id: string; name: string; code: string };
type Leaf = string | number | boolean | null;

/** {a: {b: 1}} -> {"a.b": 1}. Settings are small objects; nesting is shallow. */
function flatten(
  value: Record<string, unknown>,
  prefix = "",
): Record<string, Leaf> {
  const out: Record<string, Leaf> = {};
  for (const [k, v] of Object.entries(value)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v))
      Object.assign(out, flatten(v as Record<string, unknown>, key));
    else out[key] = (Array.isArray(v) ? JSON.stringify(v) : v) as Leaf;
  }
  return out;
}

function unflatten(flat: Record<string, Leaf>) {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(flat)) {
    const parts = key.split(".");
    let node = out;
    parts.slice(0, -1).forEach((p) => {
      node[p] = (node[p] as Record<string, unknown>) ?? {};
      node = node[p] as Record<string, unknown>;
    });
    node[parts[parts.length - 1]] = v;
  }
  return out;
}

function show(v: Leaf) {
  if (v === null) return "Not set";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

/** Reads a field back with the type the setting already had. Empty means "not set" (null). */
function parse(raw: string, was: Leaf, def: Leaf): Leaf {
  const text = raw.trim();
  const sample = was ?? def;
  if (typeof sample === "boolean") return text === "true";
  if (!text) return null;
  if (typeof sample === "string") return text;
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  return text;
}

function editSetting(
  actions: Actions,
  s: Setting,
  scope: string,
  scopeName: string,
) {
  const current = flatten(s.value);
  const defaults = flatten(s.default);
  const fields: FormField[] = Object.entries(current).map(([key, v]) => {
    const sample = v ?? defaults[key];
    return typeof sample === "boolean"
      ? {
          name: key,
          label: label(key.replaceAll(".", "_")),
          value: String(v),
          options: [
            { value: "true", label: "Yes" },
            { value: "false", label: "No" },
          ],
        }
      : {
          name: key,
          label: `${label(key.replaceAll(".", "_"))} (default: ${show(defaults[key] ?? null)})`,
          value: v === null ? "" : String(v),
        };
  });
  actions.dialog({
    title: `${label(s.key.replaceAll(".", "_"))} · ${scopeName}`,
    body: (
      <p className="muted">
        {s.description} Leave a box empty for &quot;not set&quot;.
      </p>
    ),
    fields: [...fields, { name: "reason", label: "Reason", required: true }],
    submitLabel: "Save",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Write a reason (3 characters or more).");
      const flat: Record<string, Leaf> = {};
      for (const key of Object.keys(current)) {
        const raw = String(form.get(key) ?? "");
        const was = current[key];
        // Lists were shown as JSON; read them back the same way.
        flat[key] =
          typeof was === "string" && was.startsWith("[")
            ? JSON.parse(raw || "[]")
            : parse(raw, was, defaults[key] ?? null);
      }
      await api(`/admin/settings/${encodeURIComponent(s.key)}`, {
        method: "PUT",
        body: JSON.stringify({
          market_id: scope || null,
          value: unflatten(flat),
          // The version guards the row at this scope; a value inherited from elsewhere has none.
          version:
            s.source === (scope ? "MARKET" : "GLOBAL") ? s.version : null,
          reason,
        }),
      });
      actions.refresh();
      actions.notify("Saved.");
    },
  });
}

function resetSetting(
  actions: Actions,
  s: Setting,
  scope: string,
  scopeName: string,
) {
  actions.dialog({
    title: `Reset ${label(s.key.replaceAll(".", "_"))} · ${scopeName}`,
    body: (
      <p className="muted">
        {scope
          ? "This market then uses the value for all markets."
          : "All markets then use the built-in default, unless a market has its own value."}
      </p>
    ),
    fields: [{ name: "reason", label: "Reason", required: true }],
    submitLabel: "Reset",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Write a reason (3 characters or more).");
      await post(`/admin/settings/${encodeURIComponent(s.key)}/reset`, {
        market_id: scope || null,
        version: s.version,
        reason,
      });
      actions.refresh();
      actions.notify("Reset.");
    },
  });
}

const sourceText = {
  MARKET: "Set for this market",
  GLOBAL: "Set for all markets",
  DEFAULT: "Built-in default",
};

export function SettingsScreen({ actions }: ScreenProps) {
  const [scope, setScope] = useState("");
  const markets = useApi<[Market[]]>(["/admin/markets"]);
  const list = markets.data?.[0] ?? [];
  const scopeName = scope
    ? (list.find((m) => m.id === scope)?.name ?? "Market")
    : "All markets";
  const state = useApi<[Setting[]]>([
    `/admin/settings${scope ? `?market_id=${scope}` : ""}`,
  ]);
  // A reset only does something where this scope has its own value.
  const ownHere = (s: Setting) => s.source === (scope ? "MARKET" : "GLOBAL");

  return (
    <div className="orders">
      <DashCard
        title="Business rules"
        sub="A market's own value wins, then the value for all markets, then the built-in default. Only rules your role may change are listed."
        action={
          <select
            aria-label="Scope"
            className="zones-select"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="">All markets</option>
            {list.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.code})
              </option>
            ))}
          </select>
        }
      >
        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : state.data[0].length === 0 ? (
          <p className="dash-empty orders-empty">
            Your role can&apos;t change any business rules.
          </p>
        ) : (
          <div className="settings-list">
            {state.data[0].map((s) => (
              <section key={s.key} className="settings-item">
                <div className="settings-item-head">
                  <div>
                    <strong>{label(s.key.replaceAll(".", "_"))}</strong>
                    <small>{s.description}</small>
                  </div>
                  <div className="zones-head-actions">
                    <span
                      className={
                        "order-pill " + (s.source === "DEFAULT" ? "" : "live")
                      }
                    >
                      {sourceText[s.source]}
                    </span>
                    <button
                      type="button"
                      className="dash-button"
                      onClick={() => editSetting(actions, s, scope, scopeName)}
                    >
                      Change
                    </button>
                    {ownHere(s) && (
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() =>
                          resetSetting(actions, s, scope, scopeName)
                        }
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <dl className="settings-values">
                  {Object.entries(flatten(s.value)).map(([k, v]) => (
                    <div key={k}>
                      <dt>{label(k.replaceAll(".", "_"))}</dt>
                      <dd>{show(v)}</dd>
                    </div>
                  ))}
                </dl>
                {s.updated_at && ownHere(s) && (
                  <small className="muted">
                    Last changed {dateTime(s.updated_at)}
                  </small>
                )}
              </section>
            ))}
          </div>
        )}
      </DashCard>
    </div>
  );
}
