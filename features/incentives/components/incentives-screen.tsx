"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import {
  api,
  dateTime,
  label,
  number,
  post,
  rupees,
  useApi,
  type Actions,
  type Page,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import { type ScreenProps } from "@/components/cms/screen-utils";

type Program = {
  id: string;
  code: string;
  title: string;
  reward_amount: string;
  required_rides: number | null;
  status: "DRAFT" | "ACTIVE" | "ENDED";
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
  gross_amount?: string;
  tier_target?: string | null;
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
  vehicle_type_id: string | null;
  version: number;
};
type VehicleType = { id: string; display_name: string };

const tabs = ["Programmes", "Payouts to riders", "Rewards"] as const;
type Tab = (typeof tabs)[number];

function reasonOf(form: FormData) {
  const reason = String(form.get("reason") || "").trim();
  if (reason.length < 3)
    throw new Error("Write a reason (3 characters or more).");
  return reason;
}
function text(form: FormData, name: string) {
  return String(form.get(name) || "").trim();
}
function moneyOf(form: FormData, name: string, required = true) {
  const value = text(form, name);
  if (!value && !required) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) <= 0)
    throw new Error("Enter an amount in rupees above zero.");
  return value;
}
function wholeOf(form: FormData, name: string) {
  const value = text(form, name);
  if (!value) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1)
    throw new Error("Enter a whole number of 1 or more.");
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

function createProgram(actions: Actions) {
  actions.dialog({
    title: "New incentive programme",
    body: (
      <p className="muted">
        Saved as a draft. Riders see it only after you start it.
      </p>
    ),
    fields: [
      { name: "code", label: "Code (letters, digits, _ or -)", required: true },
      { name: "title", label: "Title riders see", required: true },
      { name: "reward_amount", label: "Reward (₹)", required: true },
      {
        name: "required_rides",
        label: "Trips needed (optional)",
        type: "number",
      },
    ],
    submitLabel: "Save draft",
    submit: async (form) => {
      const code = text(form, "code").toUpperCase();
      if (!/^[A-Z0-9_-]{3,32}$/.test(code))
        throw new Error("Code: 3 to 32 letters, digits, _ or -.");
      const title = text(form, "title");
      if (!title) throw new Error("Enter a title.");
      await post("/admin/incentive-programs", {
        code,
        title,
        reward_amount: moneyOf(form, "reward_amount"),
        required_rides: wholeOf(form, "required_rides"),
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
        label: "Reward (₹)",
        value: p.reward_amount,
        required: true,
      },
      {
        name: "required_rides",
        label: "Trips needed",
        type: "number",
        value: p.required_rides ? String(p.required_rides) : "",
      },
      {
        name: "description",
        label: "Description",
        type: "textarea",
        value: p.description ?? "",
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Save",
    submit: async (form) => {
      await api(`/admin/incentive-programs/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: text(form, "title"),
          reward_amount: moneyOf(form, "reward_amount"),
          required_rides: wholeOf(form, "required_rides"),
          description: text(form, "description") || null,
          version: p.version,
          reason: reasonOf(form),
        }),
      });
      actions.refresh();
      actions.notify(`${p.code} saved.`);
    },
  });
}

/** "target, reward" per line, lowest target first. */
function parseTiers(raw: string) {
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;
  return lines.map((line, i) => {
    const [target, reward] = line.split(/[,\s]+/);
    if (!Number(target) || !Number(reward))
      throw new Error(`Tier ${i + 1} isn't "target, reward".`);
    return { target, reward_amount: reward };
  });
}

function startProgram(actions: Actions, p: Program, types: VehicleType[]) {
  actions.dialog({
    title: `Start ${p.code}`,
    body: (
      <p className="muted">
        Riders see it from the start time. You can&apos;t edit it after this,
        only end it.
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
          { value: "EARNINGS", label: "Earnings (₹)" },
        ],
      },
      {
        name: "target",
        label: `Target (default: ${p.required_rides ?? "trips needed"})`,
        type: "number",
      },
      {
        name: "tiers",
        label: 'Tiers instead of one target: "target, reward" per line',
        type: "textarea",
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
        name: "vehicle_type_id",
        label: "Vehicle type",
        options: typeOptions(types),
      },
      {
        name: "max_cancellations",
        label: "Most cancellations allowed (optional)",
        type: "number",
      },
      {
        name: "display",
        label: "Rules riders see, one per line (optional)",
        type: "textarea",
      },
      { name: "reason", label: "Reason", required: true },
    ],
    submitLabel: "Start programme",
    submit: async (form) => {
      const reason = reasonOf(form);
      const tiers = parseTiers(text(form, "tiers"));
      const maxCancel = text(form, "max_cancellations");
      const display = text(form, "display")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const starts = text(form, "starts_at");
      const ends = text(form, "ends_at");
      if (!starts || !ends) throw new Error("Choose the start and end.");
      await post(`/admin/incentive-programs/${p.id}/activate`, {
        type: form.get("type"),
        unit: form.get("unit"),
        target: tiers ? null : text(form, "target") || null,
        tiers,
        starts_at: new Date(starts).toISOString(),
        ends_at: new Date(ends).toISOString(),
        vehicle_type_id: text(form, "vehicle_type_id") || null,
        conditions: {
          display,
          max_driver_cancellations: maxCancel ? Number(maxCancel) : null,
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
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];
  const state = useApi<[Page<Program>, VehicleType[]]>([
    `/admin/incentive-programs?${params({ status, q: search.trim(), cursor, limit: "25" })}`,
    "/admin/vehicle-types",
  ]);
  const types = state.data?.[1] ?? [];
  const typeName = (id?: string | null) =>
    types.find((t) => t.id === id)?.display_name ?? "All vehicles";

  return (
    <div className="pricing-body">
      <DashCard
        title="Incentive programmes"
        sub="Extra money riders earn for reaching a target."
        action={
          <button
            type="button"
            className="dash-button"
            onClick={() => createProgram(actions)}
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
        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : state.data[0].items.length === 0 ? (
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
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {state.data[0].items.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <code className="customers-code">{p.code}</code>
                        <small>{p.title}</small>
                      </td>
                      <td className="orders-num">
                        {p.tiers?.length
                          ? `up to ${rupees(p.tiers[p.tiers.length - 1].reward_amount)}`
                          : rupees(p.reward_amount)}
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
                                onClick={() => startProgram(actions, p, types)}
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
                  ))}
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

/* ── Claims (payouts to riders) ─────────────────────────────────────────── */

const claimViews = ["", "PENDING", "APPROVED", "CREDITED", "REJECTED"];

function Claims({ actions }: { actions: Actions }) {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];
  const state = useApi<[Page<Claim>, Page<Program>]>([
    `/admin/incentive-claims?${params({ status, q: search.trim(), cursor, limit: "25" })}`,
    "/admin/incentive-programs?limit=200",
  ]);
  const programs = new Map((state.data?.[1].items ?? []).map((p) => [p.id, p]));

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
                    <th>Amount</th>
                    <th>Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data[0].items.map((c) => {
                    const p = programs.get(c.program_id);
                    return (
                      <tr key={c.id}>
                        <td>
                          {p ? (
                            <>
                              <code className="customers-code">{p.code}</code>
                              <small>{p.title}</small>
                            </>
                          ) : (
                            "—"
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
                        <td className="orders-num">
                          {rupees(c.amount)}
                          {c.gross_amount && c.gross_amount !== c.amount && (
                            <small>of {rupees(c.gross_amount)}</small>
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

function rewardFields(types: VehicleType[], r?: Reward) {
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
      name: "vehicle_type_id",
      label: "Vehicle type",
      value: r?.vehicle_type_id ?? "",
      options: typeOptions(types),
    },
    {
      name: "sort_order",
      label: "Order (lower shows first)",
      type: "number",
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
  if (!title) throw new Error("Enter a title.");
  const order = Number(text(form, "sort_order") || 0);
  if (!Number.isInteger(order))
    throw new Error("Order must be a whole number.");
  return {
    title,
    subtitle: text(form, "subtitle") || null,
    description: text(form, "description") || null,
    link_url: text(form, "link_url") || null,
    vehicle_type_id: text(form, "vehicle_type_id") || null,
    sort_order: order,
    is_active: form.get("is_active") === "true",
    reason: reasonOf(form),
  };
}

function Rewards({ actions }: { actions: Actions }) {
  const state = useApi<[Reward[], VehicleType[]]>([
    "/admin/partner-rewards?include_inactive=true",
    "/admin/vehicle-types",
  ]);
  const types = state.data?.[1] ?? [];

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
                fields: rewardFields(types),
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
        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : state.data[0].length === 0 ? (
          <p className="dash-empty orders-empty">No rewards yet.</p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Reward</th>
                  <th>For</th>
                  <th>Order</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {state.data[0].map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.title}</strong>
                      {r.subtitle && <small>{r.subtitle}</small>}
                    </td>
                    <td>
                      {types.find((t) => t.id === r.vehicle_type_id)
                        ?.display_name ?? "All riders"}
                    </td>
                    <td className="orders-num">{r.sort_order}</td>
                    <td>
                      <span
                        className={"order-pill " + (r.is_active ? "good" : "")}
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
                              fields: rewardFields(types, r),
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DashCard>
    </div>
  );
}
