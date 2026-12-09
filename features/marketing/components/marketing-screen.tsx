"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import {
  api,
  dateTime,
  label,
  number,
  post,
  query,
  rupees,
  useApi,
  type Actions,
  type Aggregate,
  type Page,
  type Row,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard, KpiRow } from "@/components/cms/ops-ui";
import { HowItWorks } from "./how-it-works";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import { campaignDialog, uploadCreativeAsset } from "./marketing-dialogs";

type Coupon = {
  id: string;
  code: string;
  title: string;
  description: string;
  discount_type: "PERCENT" | "FLAT";
  discount_value: string;
  max_discount: string | null;
  min_fare: string | null;
  valid_until: string | null;
  is_active: boolean;
};
type Usage = {
  id: string;
  applied_count: number;
  reversed_count: number;
  discount_amount: string | null;
};
type Summary = Aggregate<{
  live_campaigns: number;
  impressions: number;
  coupon_redemptions: number;
}>;

const tabs = [
  "Coupons",
  "Campaigns",
  "Creative library",
  "Referrals",
  "App content",
] as const;
type Tab = (typeof tabs)[number];

export function MarketingScreen({ period, actions }: ScreenProps) {
  const [tab, setTab] = useState<Tab>("Coupons");
  const summary = useApi<[Summary]>([
    `/admin/marketing/summary?${query(period)}`,
  ]);
  const s = summary.data?.[0].data;

  return (
    <div className="orders">
      <KpiRow
        items={[
          {
            label: "Coupon redemptions",
            value: s ? number(s.coupon_redemptions) : "…",
            note: "Discounts applied in the period",
          },
          {
            label: "Live campaigns",
            value: s ? number(s.live_campaigns) : "…",
            note: "Banners showing in the apps now",
          },
          {
            label: "Impressions",
            value: s ? number(s.impressions) : "…",
            note: "Campaign views in the period",
          },
        ]}
      />
      <div className="orders-tabs">
        <div role="tablist" aria-label="Marketing views">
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
      {tab === "Coupons" && <Coupons actions={actions} />}
      {tab === "Campaigns" && (
        <Campaigns actions={actions} asOf={summary.data?.[0].as_of} />
      )}
      {tab === "Creative library" && <Creatives actions={actions} />}
      {tab === "Referrals" && <Referrals actions={actions} />}
      {tab === "App content" && <HowItWorks actions={actions} />}
    </div>
  );
}

function couponBenefit(c: Coupon) {
  return c.discount_type === "PERCENT"
    ? `${Number(c.discount_value)}% off${c.max_discount ? ` up to ${rupees(c.max_discount)}` : ""}`
    : `${rupees(c.discount_value)} off`;
}

function toggleCoupon(actions: Actions, c: Coupon) {
  const enabling = !c.is_active;
  actions.dialog({
    title: `${enabling ? "Enable" : "Disable"} ${c.code}`,
    body: (
      <p className="muted">
        {enabling
          ? "Customers can apply this code again on new bookings."
          : "Customers can no longer apply this code. Bookings that already used it keep their discount."}
      </p>
    ),
    fields: [
      {
        name: "reason",
        label: "Reason (at least 3 characters)",
        required: true,
      },
    ],
    submitLabel: enabling ? "Enable" : "Disable",
    submit: async (form) => {
      const reason = String(form.get("reason") || "").trim();
      if (reason.length < 3)
        throw new Error("Enter a reason of at least 3 characters.");
      await api(`/admin/coupons/${c.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: enabling, reason }),
      });
      actions.refresh();
      actions.notify(`${c.code} ${enabling ? "enabled" : "disabled"}.`);
    },
  });
}

function Coupons({ actions }: { actions: Actions }) {
  const state = useApi<[Coupon[], Page<Usage>]>([
    "/admin/coupons",
    "/admin/coupons/usage?limit=200",
  ]);
  // Read the clock once per mount; render stays pure.
  const [now] = useState(() => Date.now());
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const [coupons, usage] = state.data;
  const used = new Map(usage.items.map((u) => [u.id, u]));

  return (
    <div className="pricing-body">
      <DashCard
        title="Coupons"
        sub="Fare discounts customers apply at booking."
      >
        {coupons.length === 0 ? (
          <p className="dash-empty orders-empty">No coupons yet.</p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Discount</th>
                  <th>Min fare</th>
                  <th>Valid till</th>
                  <th>Used</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {coupons.map((c) => {
                  const u = used.get(c.id);
                  const expired =
                    c.valid_until != null &&
                    new Date(c.valid_until).getTime() < now;
                  return (
                    <tr key={c.id}>
                      <td>
                        <code className="customers-code marketing-code">
                          {c.code}
                        </code>
                        <small>{c.title}</small>
                      </td>
                      <td>{couponBenefit(c)}</td>
                      <td className="orders-num">
                        {c.min_fare ? rupees(c.min_fare) : "—"}
                      </td>
                      <td className="orders-date">
                        {c.valid_until
                          ? new Date(c.valid_until).toLocaleDateString(
                              "en-IN",
                              {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              },
                            )
                          : "No end"}
                      </td>
                      <td className="orders-num">
                        {u ? number(u.applied_count) : "—"}
                        {u?.discount_amount != null && (
                          <small>{rupees(u.discount_amount)} given</small>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            "order-pill " +
                            (expired ? "" : c.is_active ? "good" : "")
                          }
                        >
                          {expired
                            ? "Expired"
                            : c.is_active
                              ? "Enabled"
                              : "Disabled"}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() => toggleCoupon(actions, c)}
                        >
                          {c.is_active ? "Disable" : "Enable"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DashCard>
      <CreateCoupon actions={actions} />
    </div>
  );
}

function CreateCoupon({ actions }: { actions: Actions }) {
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"PERCENT" | "FLAT">("PERCENT");
  const [value, setValue] = useState("");
  const [cap, setCap] = useState("");
  const [minFare, setMinFare] = useState("");
  const [until, setUntil] = useState("");
  const [perCustomer, setPerCustomer] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const v = Number(value);
  const problem = !/^[A-Za-z0-9_-]{3,32}$/.test(code)
    ? "Code: 3–32 letters, numbers, - or _."
    : !title.trim()
      ? "Add a short title customers will see."
      : !(v > 0) || (type === "PERCENT" && v > 100)
        ? type === "PERCENT"
          ? "Percent must be between 1 and 100."
          : "Enter an amount above zero."
        : until && until < today
          ? "Valid till must be in the future."
          : "";

  return (
    <DashCard
      title="Create coupon"
      sub="Starts enabled. Every change is audited."
    >
      <form
        className="zones-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (problem) return;
          setBusy(true);
          setError("");
          try {
            await post("/admin/coupons", {
              code: code.trim().toUpperCase(),
              title: title.trim(),
              description: title.trim(),
              discount_type: type,
              discount_value: v.toFixed(2),
              ...(type === "PERCENT" && Number(cap) > 0
                ? { max_discount: Number(cap).toFixed(2) }
                : {}),
              ...(Number(minFare) > 0
                ? { min_fare: Number(minFare).toFixed(2) }
                : {}),
              ...(until
                ? { valid_until: new Date(`${until}T23:59:59`).toISOString() }
                : {}),
              ...(Number(perCustomer) >= 1
                ? { max_uses_per_customer: Math.floor(Number(perCustomer)) }
                : {}),
            });
            setCode("");
            setTitle("");
            setValue("");
            setCap("");
            setMinFare("");
            setUntil("");
            actions.refresh();
            actions.notify("Coupon created.");
          } catch (err) {
            setError(err instanceof Error ? err.message : "Could not create.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          <span>Code</span>
          <input
            value={code}
            maxLength={32}
            placeholder="DIWALI50"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
        </label>
        <label>
          <span>Title</span>
          <input
            value={title}
            maxLength={120}
            placeholder="50% off your first delivery"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <div
          className="dash-segmented"
          role="radiogroup"
          aria-label="Discount type"
        >
          {(["PERCENT", "FLAT"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              className={type === t ? "active" : ""}
              onClick={() => setType(t)}
            >
              {t === "PERCENT" ? "% off" : "Flat ₹ off"}
            </button>
          ))}
        </div>
        <div className="zones-form-row">
          <label>
            <span>{type === "PERCENT" ? "Percent" : "Amount (₹)"}</span>
            <input
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          {type === "PERCENT" ? (
            <label>
              <span>Up to (₹)</span>
              <input
                inputMode="decimal"
                placeholder="No cap"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            </label>
          ) : (
            <span />
          )}
        </div>
        <div className="zones-form-row">
          <label>
            <span>Min fare (₹)</span>
            <input
              inputMode="decimal"
              placeholder="None"
              value={minFare}
              onChange={(e) => setMinFare(e.target.value)}
            />
          </label>
          <label>
            <span>Uses per customer</span>
            <input
              inputMode="numeric"
              placeholder="Unlimited"
              value={perCustomer}
              onChange={(e) => setPerCustomer(e.target.value)}
            />
          </label>
        </div>
        <label>
          <span>Valid till</span>
          <input
            type="date"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
        {(code || title || value) && problem && (
          <p className="drivers-hint zones-invalid" role="alert">
            {problem}
          </p>
        )}
        {error && (
          <p className="order-error" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="button primary"
          disabled={busy || Boolean(problem)}
        >
          {busy ? "Creating…" : "Create coupon"}
        </button>
      </form>
    </DashCard>
  );
}

function Campaigns({ actions, asOf }: { actions: Actions; asOf?: string }) {
  const state = useApi<[Page<Row>]>(["/admin/campaigns?limit=50"]);
  const [mountedAt] = useState(() => Date.now());
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const rows = state.data[0];
  const now = asOf ? Date.parse(asOf) : mountedAt;
  return (
    <DashCard
      title="Campaigns"
      sub={`${rows.total_count} banners and promotions shown in the apps.`}
      action={
        <button
          type="button"
          className="button primary drivers-small button-icon"
          onClick={() => campaignDialog(actions)}
        >
          <Plus size={13} aria-hidden="true" /> Create campaign
        </button>
      }
    >
      {rows.items.length === 0 ? (
        <p className="dash-empty orders-empty">No campaigns yet.</p>
      ) : (
        <div className="orders-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Format</th>
                <th>Audience</th>
                <th>Schedule</th>
                <th>Views</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.items.map((r) => {
                const live = r.status === "LIVE";
                const status =
                  live && r.start_at && Date.parse(String(r.start_at)) > now
                    ? "Scheduled"
                    : live && r.end_at && Date.parse(String(r.end_at)) <= now
                      ? "Ended"
                      : label(r.status);
                return (
                  <tr key={String(r.id)}>
                    <td>
                      <strong>{String(r.title)}</strong>
                      <small>{String(r.description ?? "")}</small>
                    </td>
                    <td>{label(r.format)}</td>
                    <td>{r.audience === "DRIVER" ? "Drivers" : "Customers"}</td>
                    <td className="orders-date">
                      {r.start_at && r.end_at
                        ? `${String(r.start_at).slice(0, 10)} → ${String(r.end_at).slice(0, 10)}`
                        : "Not scheduled"}
                    </td>
                    <td className="orders-num">{number(r.impressions)}</td>
                    <td>
                      <span
                        className={
                          "order-pill " + (status === "Live" ? "good" : "")
                        }
                      >
                        {status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="dash-button"
                        onClick={() =>
                          attempt(actions, async () => {
                            await post(
                              `/admin/campaigns/${r.id}/${live ? "pause" : "publish"}`,
                              {
                                reason: `${live ? "Paused" : "Published"} from Marketing`,
                              },
                            );
                            actions.refresh();
                            actions.notify(
                              live ? "Campaign paused." : "Campaign published.",
                            );
                          })
                        }
                      >
                        {live ? "Pause" : "Publish"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </DashCard>
  );
}

function Creatives({ actions }: { actions: Actions }) {
  const state = useApi<[Page<Row>]>(["/admin/creative-assets"]);
  if (!state.data)
    return <LoadState error={state.error} retry={actions.refresh} />;
  const rows = state.data[0].items;
  return (
    <DashCard
      title="Creative library"
      sub="Images used by campaigns."
      action={
        <button
          type="button"
          className="button primary drivers-small button-icon"
          onClick={() => uploadCreativeAsset(actions)}
        >
          <Plus size={13} aria-hidden="true" /> Upload asset
        </button>
      }
    >
      {rows.length === 0 ? (
        <p className="dash-empty orders-empty">No assets yet.</p>
      ) : (
        <ul className="marketing-assets">
          {rows.map((r) => (
            <li key={String(r.id)}>
              {r.url && String(r.content_type).startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={String(r.url)} alt={String(r.name)} />
              ) : (
                <span className="marketing-asset-empty">No preview</span>
              )}
              <strong>{String(r.name)}</strong>
              <small>{String(r.content_type)}</small>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}

type Referral = {
  id: string;
  code: string;
  status: string;
  referrer_type: string;
  referrer_number: string;
  referee_type: string;
  referee_number: string;
  trigger: string;
  trigger_trips: number | null;
  deadline_at: string | null;
  referrer_amount: string;
  referee_amount: string;
  onboarded_at: string | null;
  referrer_rewarded_at: string | null;
  created_at: string;
};

const referralViews = ["", "SIGNED_UP", "ONBOARDED", "REWARDED", "EXPIRED"];

/** Who brought whom. Read-only: rewards are paid by the backend; amounts are set in Business rules. */
function Referrals({ actions }: { actions: Actions }) {
  const [status, setStatus] = useState("");
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];
  const params = new URLSearchParams(
    Object.entries({ status, cursor, limit: "25" }).filter(([, v]) => v),
  ).toString();
  const state = useApi<[Page<Referral>]>([`/admin/referrals?${params}`]);

  return (
    <div className="pricing-body">
      <DashCard
        title="Referrals"
        sub="Customers and riders who invited someone. Reward amounts are in Business rules."
      >
        <div className="drivers-filters">
          <div className="dash-segmented" role="group" aria-label="Status">
            {referralViews.map((v) => (
              <button
                key={v || "all"}
                type="button"
                aria-pressed={status === v}
                className={status === v ? "active" : ""}
                onClick={() => {
                  setStatus(v);
                  setCursors([""]);
                }}
              >
                {v ? label(v) : "All"}
              </button>
            ))}
          </div>
        </div>
        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : state.data[0].items.length === 0 ? (
          <p className="dash-empty orders-empty">No referrals yet.</p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Invited by</th>
                    <th>Joined</th>
                    <th>Reward when</th>
                    <th>Rewards</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.data[0].items.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.referrer_number}
                        <small>
                          {label(r.referrer_type)} ·{" "}
                          <code className="customers-code">{r.code}</code>
                        </small>
                      </td>
                      <td>
                        {r.referee_number}
                        <small>
                          {label(r.referee_type)} · {dateTime(r.created_at)}
                        </small>
                      </td>
                      <td>
                        {r.trigger === "TRIPS_COMPLETED" && r.trigger_trips
                          ? `${r.trigger_trips} trips done`
                          : label(r.trigger)}
                        {r.deadline_at && (
                          <small>by {dateTime(r.deadline_at)}</small>
                        )}
                      </td>
                      <td className="orders-num">
                        {rupees(r.referrer_amount)} + {rupees(r.referee_amount)}
                        <small>inviter + friend</small>
                      </td>
                      <td>
                        <span
                          className={
                            "order-pill " +
                            (r.status === "REWARDED"
                              ? "good"
                              : r.status === "EXPIRED"
                                ? ""
                                : "wait")
                          }
                        >
                          {label(r.status)}
                        </span>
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
