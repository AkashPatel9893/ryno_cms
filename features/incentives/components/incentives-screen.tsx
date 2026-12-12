"use client";
import { useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import {
  api,
  dateTime,
  label,
  number,
  post,
  rupees,
  useApi,
  useWorkspace,
  type Actions,
  type Page,
  type WorkspaceMarket,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";

type Program = {
  id: string;
  code: string;
  title: string;
  reward_amount: string;
  currency?: string;
  required_rides: number | null;
  status: "DRAFT" | "ACTIVE" | "ENDED";
  market_id?: string;
  claims_count: number;
  type?: string | null;
  unit?: string | null;
  target?: string | null;
  tiers?: { target: string; reward_amount: string }[] | null;
  description?: string | null;
  vehicle_type_id?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  version?: number;
};

type Claim = {
  id: string;
  program_id: string;
  driver_id: string;
  status: string;
  amount: string;
  currency?: string;
  gross_amount?: string;
  period_start?: string | null;
  tier_target?: string | null;
  wallet_ledger_entry_id?: string | null;
  note?: string | null;
  created_at: string;
  credited_at?: string | null;
};

type Reward = {
  id: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  link_url: string | null;
  sort_order: number;
  is_active: boolean;
  market_id: string | null;
  vehicle_type_id: string | null;
  version: number;
};

type VehicleType = { id: string; display_name: string };

const tabs = ["Programmes", "Payouts to riders", "Rewards"] as const;
type Tab = (typeof tabs)[number];

const POSITIVE_DECIMAL = /^\d+(\.\d{1,2})?$/;

function reasonOf(form: FormData) {
  const reason = String(form.get("reason") || "").trim();
  if (reason.length < 3 || reason.length > 500)
    throw new Error("Write a reason (3 to 500 characters).");
  return reason;
}

function text(form: FormData, name: string) {
  return String(form.get(name) || "").trim();
}

function moneyOf(form: FormData, name: string, required = true) {
  const value = text(form, name);
  if (!value && !required) return null;
  if (!POSITIVE_DECIMAL.test(value) || Number(value) <= 0)
    throw new Error("Enter a positive amount (up to 2 decimal places).");
  return value;
}

function wholeOf(form: FormData, name: string) {
  const value = text(form, name);
  if (!value) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 10_000)
    throw new Error("Enter a whole number from 1 to 10000.");
  return n;
}

function params(values: Record<string, string>) {
  return new URLSearchParams(
    Object.fromEntries(Object.entries(values).filter(([, v]) => v)),
  ).toString();
}

const typeOptions = (types: VehicleType[]) => [
  { value: "", label: "All vehicle types" },
  ...types.map((t) => ({ value: t.id, label: t.display_name })),
];

function safeHttpUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function IncentivesScreen({ actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Programmes");
  return (
    <div className="orders">
      <div className="orders-tabs">
        <div role="tablist" aria-label="Incentive views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={tab === t ? "active" : ""}
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {tab === "Programmes" && <Programs actions={actions} />}
      {tab === "Payouts to riders" && <Claims actions={actions} />}
      {tab === "Rewards" && <Rewards actions={actions} />}
    </div>
  );
}

/* ── Programmes ─────────────────────────────────────────────────────────── */

function createProgram(
  actions: Actions,
  markets: WorkspaceMarket[],
  activeMarket: WorkspaceMarket | null,
) {
  const defaultMarketId = activeMarket?.id ?? markets[0]?.id ?? "";
  actions.dialog({
    title: "New incentive programme",
    body: (
      <p className="muted">
        Saved as a draft in the chosen market&apos;s currency. Riders see it
        only after you start it.
      </p>
    ),
    fields: [
      {
        name: "code",
        label: "Code (3–32 chars: A–Z, 0–9, _ or -)",
        required: true,
      },
      {
        name: "title",
        label: "Title riders see (1–120 chars)",
        required: true,
      },
      {
        name: "reward_amount",
        label: `Reward (${activeMarket?.currency || "INR"})`,
        required: true,
      },
      {
        name: "required_rides",
        label: "Trips needed (optional, 1–10000)",
        type: "number",
        min: "1",
        max: "10000",
        step: "1",
      },
      ...(markets.length > 0
        ? [
            {
              name: "market_id",
              label: "Market",
              value: defaultMarketId,
              options: markets.map((m) => ({
                value: m.id,
                label: `${m.name} (${m.code} · ${m.currency})`,
              })),
            },
          ]
        : []),
    ],
    submitLabel: "Save draft",
    submit: async (form) => {
      const code = text(form, "code").toUpperCase();
      if (!/^[A-Z0-9_-]{3,32}$/.test(code))
        throw new Error("Code: 3 to 32 letters, digits, _ or -.");
      const title = text(form, "title");
      if (!title || title.length > 120)
        throw new Error("Enter a title (1 to 120 characters).");
      const marketId = text(form, "market_id") || defaultMarketId;
      await post("/admin/incentive-programs", {
        code,
        title,
        reward_amount: moneyOf(form, "reward_amount"),
        required_rides: wholeOf(form, "required_rides"),
        ...(marketId ? { market_id: marketId } : {}),
      });
      actions.refresh();
      actions.notify(`${code} saved as a draft.`);
    },
  });
}

function editProgram(actions: Actions, p: Program) {
  actions.dialog({
    title: `Edit ${p.code}`,
    fields: [
      { name: "title", label: "Title", value: p.title, required: true },
      {
        name: "reward_amount",
        label: `Reward (${p.currency || "INR"})`,
        value: p.reward_amount,
        required: true,
      },
      {
        name: "required_rides",
        label: "Trips needed (optional)",
        type: "number",
        min: "1",
        max: "10000",
        step: "1",
        value: p.required_rides ? String(p.required_rides) : "",
      },
      {
        name: "description",
        label: "Description (optional, max 1000 chars)",
        type: "textarea",
        value: p.description ?? "",
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Save",
    submit: async (form) => {
      const title = text(form, "title");
      if (!title || title.length > 120)
        throw new Error("Title must be 1 to 120 characters.");
      const desc = text(form, "description");
      if (desc.length > 1000)
        throw new Error("Description must be at most 1000 characters.");
      await api(`/admin/incentive-programs/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title,
          reward_amount: moneyOf(form, "reward_amount"),
          required_rides: wholeOf(form, "required_rides"),
          description: desc || null,
          version: p.version,
          reason: reasonOf(form),
        }),
      });
      actions.refresh();
      actions.notify(`${p.code} saved.`);
    },
  });
}

/**
 * Parses and validates 1–10 multi-tier slabs (`"target, reward"` per line):
 * positive numbers, strictly ascending targets & rewards, integer targets on `TRIPS`.
 */
function parseTiers(raw: string, unit: string) {
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;
  if (lines.length > 10) throw new Error("At most 10 tiers are allowed.");

  const parsed = lines.map((line, i) => {
    const parts = line.split(/[,\s]+/).filter(Boolean);
    if (parts.length !== 2)
      throw new Error(`Tier ${i + 1} must be formatted as "target, reward".`);
    const [targetStr, rewardStr] = parts;
    const targetNum = Number(targetStr);
    const rewardNum = Number(rewardStr);
    if (
      !POSITIVE_DECIMAL.test(targetStr) ||
      !Number.isFinite(targetNum) ||
      targetNum <= 0
    ) {
      throw new Error(`Tier ${i + 1}: target must be a positive number.`);
    }
    if (unit === "TRIPS" && !Number.isInteger(targetNum)) {
      throw new Error(
        `Tier ${i + 1}: trip targets must be whole numbers when counted in Trips.`,
      );
    }
    if (
      !POSITIVE_DECIMAL.test(rewardStr) ||
      !Number.isFinite(rewardNum) ||
      rewardNum <= 0
    ) {
      throw new Error(
        `Tier ${i + 1}: reward must be a positive amount (up to 2 decimals).`,
      );
    }
    return {
      target: targetStr,
      reward_amount: rewardStr,
      targetNum,
      rewardNum,
    };
  });

  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i].targetNum <= parsed[i - 1].targetNum) {
      throw new Error(
        `Tier ${i + 1}: target (${parsed[i].target}) must be strictly greater than tier ${i} (${parsed[i - 1].target}).`,
      );
    }
    if (parsed[i].rewardNum <= parsed[i - 1].rewardNum) {
      throw new Error(
        `Tier ${i + 1}: reward (${parsed[i].reward_amount}) must be strictly greater than tier ${i} (${parsed[i - 1].reward_amount}).`,
      );
    }
  }

  return parsed.map(({ target, reward_amount }) => ({ target, reward_amount }));
}

function startProgram(actions: Actions, p: Program, types: VehicleType[]) {
  actions.dialog({
    title: `Start ${p.code}`,
    body: (
      <p className="muted">
        Riders see it from the start time. You can&apos;t edit it after this,
        only end it. Enter either a single target OR multi-tier slabs (not
        both).
      </p>
    ),
    fields: [
      {
        name: "type",
        label: "Resets",
        value: "DAILY",
        options: [
          { value: "DAILY", label: "Every day" },
          { value: "WEEKLY", label: "Every week" },
          { value: "BONUS", label: "Once (bonus)" },
        ],
      },
      {
        name: "unit",
        label: "Counted in",
        value: "TRIPS",
        options: [
          { value: "TRIPS", label: "Trips" },
          { value: "EARNINGS", label: `Earnings (${p.currency || "INR"})` },
        ],
      },
      {
        name: "target",
        label: `Single target (leave blank if using tiers; default for Trips: ${p.required_rides ?? "none"})`,
        type: "number",
        min: "0.01",
      },
      {
        name: "tiers",
        label:
          'Multi-tier slabs (1–10 lines of "target, reward", strictly ascending — leave blank if using single target)',
        type: "textarea",
        placeholder: "5, 100\n10, 250\n15, 500",
      },
      {
        name: "starts_at",
        label: "Starts",
        type: "datetime-local",
        required: true,
      },
      {
        name: "ends_at",
        label: "Ends",
        type: "datetime-local",
        required: true,
      },
      {
        name: "description",
        label: "Description (optional, max 1000 chars)",
        type: "textarea",
        value: p.description ?? "",
      },
      {
        name: "vehicle_type_id",
        label: "Vehicle type",
        options: typeOptions(types),
      },
      {
        name: "max_cancellations",
        label:
          "Most driver cancellations allowed (optional, whole number 0–100)",
        type: "number",
        min: "0",
        max: "100",
        step: "1",
      },
      {
        name: "display",
        label: "Rules riders see, one per line (optional, up to 10 lines)",
        type: "textarea",
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Start programme",
    submit: async (form) => {
      const reason = reasonOf(form);
      const unit = String(form.get("unit") || "TRIPS");
      const rawTarget = text(form, "target");
      const rawTiers = text(form, "tiers");

      if (rawTarget && rawTiers) {
        throw new Error(
          "Enter either a single target OR multi-tier slabs, not both.",
        );
      }

      const tiers = parseTiers(rawTiers, unit);

      let singleTarget: string | null = null;
      if (!tiers) {
        if (rawTarget) {
          const targetNum = Number(rawTarget);
          if (
            !POSITIVE_DECIMAL.test(rawTarget) ||
            !Number.isFinite(targetNum) ||
            targetNum <= 0
          ) {
            throw new Error("Single target must be a positive number.");
          }
          if (unit === "TRIPS" && !Number.isInteger(targetNum)) {
            throw new Error("Trip target must be a whole number.");
          }
          singleTarget = rawTarget;
        } else if (!(unit === "TRIPS" && p.required_rides)) {
          throw new Error("Enter a single target or at least one tier slab.");
        }
      }

      const maxCancelRaw = text(form, "max_cancellations");
      let maxDriverCancellations: number | null = null;
      if (maxCancelRaw !== "") {
        const n = Number(maxCancelRaw);
        if (!Number.isInteger(n) || n < 0 || n > 100) {
          throw new Error(
            "Most cancellations allowed must be a whole number from 0 to 100.",
          );
        }
        maxDriverCancellations = n;
      }

      const description = text(form, "description");
      if (description.length > 1000) {
        throw new Error("Description must be at most 1000 characters.");
      }

      const display = text(form, "display")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (display.length > 10) {
        throw new Error("List at most 10 display rules.");
      }
      if (display.some((line) => line.length > 200)) {
        throw new Error("Each display rule must be at most 200 characters.");
      }

      const starts = text(form, "starts_at");
      const ends = text(form, "ends_at");
      if (!starts || !ends) throw new Error("Choose the start and end.");
      const startDate = new Date(starts);
      const endDate = new Date(ends);
      if (
        Number.isNaN(startDate.getTime()) ||
        Number.isNaN(endDate.getTime())
      ) {
        throw new Error("Enter valid start and end dates.");
      }
      if (endDate <= startDate) {
        throw new Error("End date/time must be after the start date/time.");
      }
      if (endDate.getTime() <= Date.now()) {
        throw new Error("End date/time must be in the future.");
      }

      await post(`/admin/incentive-programs/${p.id}/activate`, {
        type: form.get("type"),
        unit,
        target: tiers ? null : singleTarget,
        tiers,
        starts_at: startDate.toISOString(),
        ends_at: endDate.toISOString(),
        description: description || null,
        vehicle_type_id: text(form, "vehicle_type_id") || null,
        conditions: {
          display,
          max_driver_cancellations: maxDriverCancellations,
        },
        version: p.version,
        reason,
      });
      actions.refresh();
      actions.notify(`${p.code} started.`);
    },
  });
}

function endProgram(actions: Actions, p: Program) {
  actions.dialog({
    title: `End ${p.code} now`,
    body: (
      <p className="muted">
        Riders stop earning from it now. Payouts already made stay.
      </p>
    ),
    fields: [{ name: "reason", label: "Reason", required: true }],
    submitLabel: "End programme",
    submit: async (form) => {
      await post(`/admin/incentive-programs/${p.id}/end`, {
        version: p.version,
        reason: reasonOf(form),
      });
      actions.refresh();
      actions.notify(`${p.code} ended.`);
    },
  });
}

const programViews = ["", "DRAFT", "ACTIVE", "ENDED"];

function Programs({ actions }: { actions: Actions }) {
  const { markets, activeMarket } = useWorkspace();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];

  const programsState = useApi<[Page<Program>]>([
    `/admin/incentive-programs?${params({ status, q: search.trim(), cursor, limit: "25" })}`,
  ]);
  // Public/authenticated active vehicle catalog — does not require `pricing.manage`.
  const typesState = useApi<[VehicleType[]]>(["/vehicle-types"]);
  const types = typesState.data?.[0] ?? [];
  const typeName = (id?: string | null) =>
    id
      ? (types.find((t) => t.id === id)?.display_name ?? "Selected vehicle")
      : "All vehicles";
  const marketName = (id?: string | null) =>
    id ? (markets.find((m) => m.id === id)?.code ?? "") : "";

  return (
    <div className="pricing-body">
      <DashCard
        title="Incentive programmes"
        sub="Extra money riders earn for reaching a target. Click a programme code to inspect full details."
        action={
          <button
            type="button"
            className="dash-button"
            onClick={() => createProgram(actions, markets, activeMarket)}
          >
            <Plus size={13} aria-hidden="true" /> Programme
          </button>
        }
      >
        <div className="drivers-filters">
          <input
            aria-label="Search programmes"
            placeholder="Search code or title"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursors([""]);
            }}
          />
          <div className="dash-segmented" role="group" aria-label="Status">
            {programViews.map((s) => (
              <button
                key={s || "all"}
                type="button"
                aria-pressed={status === s}
                className={status === s ? "active" : ""}
                onClick={() => {
                  setStatus(s);
                  setCursors([""]);
                }}
              >
                {s ? label(s) : "All"}
              </button>
            ))}
          </div>
        </div>
        {!programsState.data ? (
          <LoadState error={programsState.error} retry={actions.refresh} />
        ) : programsState.data[0].items.length === 0 ? (
          <p className="dash-empty orders-empty">No programmes.</p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Reward</th>
                    <th>Target</th>
                    <th>When</th>
                    <th>Payouts</th>
                    <th>Status</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {programsState.data[0].items.map((p) => {
                    const curr = p.currency || activeMarket?.currency || "INR";
                    const mktCode = marketName(p.market_id);
                    return (
                      <tr key={p.id}>
                        <td>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() =>
                              actions.inspect(
                                `Programme · ${p.code}`,
                                `/admin/incentive-programs/${p.id}`,
                              )
                            }
                          >
                            <code className="customers-code">{p.code}</code>
                          </button>
                          <small>
                            {p.title}
                            {mktCode ? ` · ${mktCode}` : ""}
                          </small>
                        </td>
                        <td className="orders-num">
                          {p.tiers?.length
                            ? `up to ${rupees(p.tiers[p.tiers.length - 1].reward_amount, curr)}`
                            : rupees(p.reward_amount, curr)}
                        </td>
                        <td>
                          {p.tiers?.length
                            ? `${p.tiers.length} tiers`
                            : (p.target ?? p.required_rides ?? "—")}{" "}
                          {p.unit && <small>{label(p.unit)}</small>}
                          <small>{typeName(p.vehicle_type_id)}</small>
                        </td>
                        <td className="orders-date">
                          {p.starts_at ? (
                            <>
                              {label(p.type)}
                              <small>
                                {dateTime(p.starts_at)} – {dateTime(p.ends_at)}
                              </small>
                            </>
                          ) : (
                            "Not started"
                          )}
                        </td>
                        <td className="orders-num">{number(p.claims_count)}</td>
                        <td>
                          <span
                            className={
                              "order-pill " +
                              (p.status === "ACTIVE"
                                ? "good"
                                : p.status === "DRAFT"
                                  ? "wait"
                                  : "")
                            }
                          >
                            {label(p.status)}
                          </span>
                        </td>
                        <td>
                          <div className="zones-head-actions">
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() =>
                                actions.inspect(
                                  `Programme · ${p.code}`,
                                  `/admin/incentive-programs/${p.id}`,
                                )
                              }
                            >
                              Details
                            </button>
                            {p.status === "DRAFT" && (
                              <>
                                <button
                                  type="button"
                                  className="dash-button"
                                  onClick={() => editProgram(actions, p)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="dash-button"
                                  onClick={() =>
                                    startProgram(actions, p, types)
                                  }
                                >
                                  Start
                                </button>
                              </>
                            )}
                            {p.status === "ACTIVE" && (
                              <button
                                type="button"
                                className="dash-button"
                                onClick={() => endProgram(actions, p)}
                              >
                                End
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              count={programsState.data[0].total_count}
              cursor={cursor}
              next={programsState.data[0].next_cursor}
              onNext={(c) => setCursors([...cursors, c])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </DashCard>
    </div>
  );
}

/* ── Claims (payouts to riders) ─────────────────────────────────────────── */

const claimViews = ["", "PENDING", "APPROVED", "CREDITED", "REJECTED"];

function Claims({ actions }: { actions: Actions }) {
  const { activeMarket } = useWorkspace();
  const [status, setStatus] = useState("");
  const [programId, setProgramId] = useState("");
  const [search, setSearch] = useState("");
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];

  const state = useApi<[Page<Claim>, Page<Program>]>([
    `/admin/incentive-claims?${params({
      status,
      program_id: programId,
      q: search.trim(),
      cursor,
      limit: "25",
    })}`,
    "/admin/incentive-programs?limit=200",
  ]);
  const programList = state.data?.[1].items ?? [];
  const programs = new Map(programList.map((p) => [p.id, p]));

  return (
    <div className="pricing-body">
      <DashCard
        title="Payouts to riders"
        sub="Money riders earned from programmes. Paid into their wallet automatically."
      >
        <div className="drivers-filters">
          <input
            aria-label="Search by driver number"
            placeholder="Driver number"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCursors([""]);
            }}
          />
          <select
            aria-label="Filter by programme"
            className="zones-select"
            value={programId}
            onChange={(e) => {
              setProgramId(e.target.value);
              setCursors([""]);
            }}
          >
            <option value="">All programmes</option>
            {programList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.title}
              </option>
            ))}
          </select>
          <div className="dash-segmented" role="group" aria-label="Status">
            {claimViews.map((s) => (
              <button
                key={s || "all"}
                type="button"
                aria-pressed={status === s}
                className={status === s ? "active" : ""}
                onClick={() => {
                  setStatus(s);
                  setCursors([""]);
                }}
              >
                {s ? label(s) : "All"}
              </button>
            ))}
          </div>
        </div>
        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : state.data[0].items.length === 0 ? (
          <p className="dash-empty orders-empty">No payouts yet.</p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Programme</th>
                    <th>Driver</th>
                    <th>Period start</th>
                    <th>Tier target</th>
                    <th>Amount</th>
                    <th>Ledger entry</th>
                    <th>Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data[0].items.map((c) => {
                    const p = programs.get(c.program_id);
                    const curr =
                      c.currency ||
                      p?.currency ||
                      activeMarket?.currency ||
                      "INR";
                    return (
                      <tr key={c.id}>
                        <td>
                          {p ? (
                            <>
                              <code className="customers-code">{p.code}</code>
                              <small>{p.title}</small>
                            </>
                          ) : (
                            <code className="customers-code">
                              {c.program_id.slice(0, 8)}
                            </code>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() =>
                              actions.inspect(
                                "Driver",
                                `/admin/drivers/${c.driver_id}`,
                              )
                            }
                          >
                            Open driver
                          </button>
                        </td>
                        <td className="orders-date">{c.period_start ?? "—"}</td>
                        <td className="orders-num">
                          {c.tier_target != null ? number(c.tier_target) : "—"}
                        </td>
                        <td className="orders-num">
                          {rupees(c.amount, curr)}
                          {c.gross_amount && c.gross_amount !== c.amount && (
                            <small>of {rupees(c.gross_amount, curr)}</small>
                          )}
                        </td>
                        <td>
                          {c.wallet_ledger_entry_id ? (
                            <code
                              className="customers-code"
                              title={c.wallet_ledger_entry_id}
                            >
                              {c.wallet_ledger_entry_id.slice(0, 8)}…
                            </code>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="orders-date">
                          {dateTime(c.credited_at ?? c.created_at)}
                        </td>
                        <td>
                          <span
                            className={
                              "order-pill " +
                              (c.status === "CREDITED"
                                ? "good"
                                : c.status === "REJECTED"
                                  ? "bad"
                                  : "wait")
                            }
                          >
                            {label(c.status)}
                          </span>
                          {c.note && <small>{label(c.note)}</small>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              count={state.data[0].total_count}
              cursor={cursor}
              next={state.data[0].next_cursor}
              onNext={(c) => setCursors([...cursors, c])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </DashCard>
    </div>
  );
}

/* ── Rewards (perks) ────────────────────────────────────────────────────── */

function rewardFields(
  types: VehicleType[],
  markets: WorkspaceMarket[],
  activeMarket: WorkspaceMarket | null,
  r?: Reward,
) {
  return [
    { name: "title", label: "Title", value: r?.title ?? "", required: true },
    {
      name: "subtitle",
      label: "Short line (optional)",
      value: r?.subtitle ?? "",
    },
    {
      name: "description",
      label: "Details (optional)",
      type: "textarea",
      value: r?.description ?? "",
    },
    {
      name: "link_url",
      label: "Link (optional, https://…)",
      type: "url",
      value: r?.link_url ?? "",
    },
    {
      name: "market_id",
      label: "Market",
      value: r ? (r.market_id ?? "") : (activeMarket?.id ?? ""),
      options: [
        { value: "", label: "All markets" },
        ...markets.map((m) => ({
          value: m.id,
          label: `${m.name} (${m.code})`,
        })),
      ],
    },
    {
      name: "vehicle_type_id",
      label: "Vehicle type",
      value: r?.vehicle_type_id ?? "",
      options: typeOptions(types),
    },
    {
      name: "sort_order",
      label: "Order (0–10000, lower shows first)",
      type: "number",
      min: "0",
      max: "10000",
      step: "1",
      value: String(r?.sort_order ?? 0),
    },
    {
      name: "is_active",
      label: "Shown in the app",
      value: r && !r.is_active ? "false" : "true",
      options: [
        { value: "true", label: "Yes" },
        { value: "false", label: "No" },
      ],
    },
    { name: "reason", label: "Reason", required: true },
  ];
}

function rewardBody(form: FormData) {
  const title = text(form, "title");
  if (!title || title.length > 120)
    throw new Error("Enter a title (1 to 120 characters).");
  const order = Number(text(form, "sort_order") || 0);
  if (!Number.isInteger(order) || order < 0 || order > 10_000)
    throw new Error("Order must be a whole number from 0 to 10000.");
  const rawLink = text(form, "link_url");
  if (rawLink && !safeHttpUrl(rawLink)) {
    throw new Error("Link must be a valid http:// or https:// URL.");
  }
  return {
    title,
    subtitle: text(form, "subtitle") || null,
    description: text(form, "description") || null,
    link_url: rawLink || null,
    market_id: text(form, "market_id") || null,
    vehicle_type_id: text(form, "vehicle_type_id") || null,
    sort_order: order,
    is_active: form.get("is_active") === "true",
    reason: reasonOf(form),
  };
}

function Rewards({ actions }: { actions: Actions }) {
  const { markets, activeMarket } = useWorkspace();
  const rewardsState = useApi<[Reward[]]>([
    "/admin/partner-rewards?include_inactive=true",
  ]);
  // Public/authenticated active vehicle catalog — does not require `pricing.manage`.
  const typesState = useApi<[VehicleType[]]>(["/vehicle-types"]);
  const types = typesState.data?.[0] ?? [];

  const marketLabel = (id: string | null) =>
    id
      ? (markets.find((m) => m.id === id)?.name ?? "Selected market")
      : "All markets";

  return (
    <div className="pricing-body">
      <DashCard
        title="Rewards"
        sub="Perks shown to riders in the app, like partner discounts."
        action={
          <button
            type="button"
            className="dash-button"
            onClick={() =>
              actions.dialog({
                title: "New reward",
                fields: rewardFields(types, markets, activeMarket),
                submitLabel: "Add reward",
                submit: async (form) => {
                  await post("/admin/partner-rewards", rewardBody(form));
                  actions.refresh();
                  actions.notify("Reward added.");
                },
              })
            }
          >
            <Plus size={13} aria-hidden="true" /> Reward
          </button>
        }
      >
        {!rewardsState.data ? (
          <LoadState error={rewardsState.error} retry={actions.refresh} />
        ) : rewardsState.data[0].length === 0 ? (
          <p className="dash-empty orders-empty">No rewards yet.</p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Reward</th>
                  <th>Audience</th>
                  <th>Link</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rewardsState.data[0].map((r) => {
                  const href = safeHttpUrl(r.link_url);
                  return (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.title}</strong>
                        {r.subtitle && <small>{r.subtitle}</small>}
                      </td>
                      <td>
                        {types.find((t) => t.id === r.vehicle_type_id)
                          ?.display_name ?? "All riders"}
                        <small>{marketLabel(r.market_id)}</small>
                      </td>
                      <td>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[var(--accent-text)] underline-offset-2 hover:underline"
                          >
                            <span className="max-w-44 truncate">
                              {r.link_url}
                            </span>
                            <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="orders-num">{r.sort_order}</td>
                      <td>
                        <span
                          className={
                            "order-pill " + (r.is_active ? "good" : "")
                          }
                        >
                          {r.is_active ? "Shown" : "Hidden"}
                        </span>
                      </td>
                      <td>
                        <div className="zones-head-actions">
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() =>
                              actions.dialog({
                                title: `Edit ${r.title}`,
                                fields: rewardFields(
                                  types,
                                  markets,
                                  activeMarket,
                                  r,
                                ),
                                submitLabel: "Save",
                                submit: async (form) => {
                                  await api(`/admin/partner-rewards/${r.id}`, {
                                    method: "PATCH",
                                    body: JSON.stringify({
                                      ...rewardBody(form),
                                      version: r.version,
                                    }),
                                  });
                                  actions.refresh();
                                  actions.notify("Reward saved.");
                                },
                              })
                            }
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() =>
                              actions.dialog({
                                title: `Delete ${r.title}`,
                                body: (
                                  <p className="muted">
                                    Riders won&apos;t see it again. This
                                    can&apos;t be undone.
                                  </p>
                                ),
                                fields: [
                                  {
                                    name: "reason",
                                    label: "Reason",
                                    required: true,
                                  },
                                ],
                                submitLabel: "Delete",
                                submit: async (form) => {
                                  await post(
                                    `/admin/partner-rewards/${r.id}/delete`,
                                    {
                                      version: r.version,
                                      reason: reasonOf(form),
                                    },
                                  );
                                  actions.refresh();
                                  actions.notify("Reward deleted.");
                                },
                              })
                            }
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DashCard>
    </div>
  );
}
