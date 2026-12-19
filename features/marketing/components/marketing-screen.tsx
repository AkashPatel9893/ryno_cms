"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, Plus } from "lucide-react";
import {
  AccessDenied,
  api,
  dateTime,
  label,
  number,
  post,
  rupees,
  scopeQuery,
  useApi,
  useWorkspace,
  type Actions,
  type Aggregate,
  type Page,
} from "@/lib/cms/client";
import { LoadState, Pager } from "@/components/cms/ui";
import { DashCard, KpiRow } from "@/components/cms/ops-ui";
import { Modal } from "@/components/cms/modal";
import { HowItWorks } from "./how-it-works";
import { attempt, type ScreenProps } from "@/components/cms/screen-utils";
import {
  CampaignDetailModal,
  CreateCampaignModal,
  editCampaignDialog,
  isLiveServedCampaign,
  isoToIstDate,
  uploadCreativeAsset,
  type CampaignItem,
  type CouponBrief,
  type CreativeAsset,
} from "./marketing-dialogs";

type Coupon = {
  id: string;
  code: string;
  title: string;
  description: string;
  discount_type: "PERCENT" | "FLAT";
  discount_value: string;
  max_discount: string | null;
  min_fare: string | null;
  vehicle_type_codes: string[] | null;
  valid_from: string | null;
  valid_until: string | null;
  max_uses_per_customer: number | null;
  is_active: boolean;
};

type CouponDetail = Coupon & {
  usage_count: number;
};

type Usage = {
  id: string;
  applied_count: number;
  reversed_count: number;
  discount_amount: string | null;
};

type VehicleTypeBrief = {
  id: string;
  code: string;
  display_name: string;
  is_active?: boolean;
};

type Summary = Aggregate<{
  live_campaigns: number;
  impressions: number;
  clicks: number;
  conversions: number;
  coupon_redemptions: number;
  cashback_credited?: string | null;
  incentives_credited?: string | null;
}>;

const tabs = [
  "Coupons",
  "Campaigns",
  "Creative library",
  "Referrals",
  "App content",
] as const;
type Tab = (typeof tabs)[number];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function MarketingScreen({ period, actions }: ScreenProps) {
  const { activeMarket, can, loaded } = useWorkspace();
  const canPricing = loaded && can("pricing.manage");
  const canMarketing = loaded && can("marketing.manage");

  const defaultTab: Tab = canPricing ? "Coupons" : "Campaigns";
  const [selectedTab, setSelectedTab] = useState<Tab | null>(null);
  const activeTab: Tab = selectedTab ?? defaultTab;

  const summary = useApi<[Summary]>(
    [`/admin/marketing/summary?${scopeQuery(period, activeMarket?.id)}`],
    canMarketing,
  );
  const s = summary.data?.[0].data;

  if (loaded && !canMarketing && !canPricing) {
    return (
      <AccessDenied
        sectionLabel="Marketing"
        requiredPerms={["marketing.manage", "pricing.manage"]}
      />
    );
  }

  return (
    <div className="orders">
      {canMarketing && (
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
              note: "Unique banner views per day",
            },
            {
              label: "Clicks",
              value: s ? number(s.clicks) : "…",
              note: "Banner taps in the period",
            },
            {
              label: "Conversions",
              value: s ? number(s.conversions) : "…",
              note: "Bookings within 7 days of a click",
            },
          ]}
        />
      )}
      <div className="orders-tabs">
        <div role="tablist" aria-label="Marketing views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={activeTab === t}
              className={activeTab === t ? "active" : ""}
              onClick={() => setSelectedTab(t)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {activeTab === "Coupons" && (
        <Coupons actions={actions} canPricing={canPricing} loaded={loaded} />
      )}
      {activeTab === "Campaigns" &&
        (canMarketing ? (
          <Campaigns
            actions={actions}
            asOf={summary.data?.[0].as_of}
            canPricing={canPricing}
          />
        ) : (
          <MarketingPermissionNotice
            title="Campaigns"
            loaded={loaded}
            actions={actions}
          />
        ))}
      {activeTab === "Creative library" &&
        (canMarketing ? (
          <Creatives actions={actions} />
        ) : (
          <MarketingPermissionNotice
            title="Creative library"
            loaded={loaded}
            actions={actions}
          />
        ))}
      {activeTab === "Referrals" &&
        (canMarketing ? (
          <Referrals actions={actions} />
        ) : (
          <MarketingPermissionNotice
            title="Referrals"
            loaded={loaded}
            actions={actions}
          />
        ))}
      {activeTab === "App content" &&
        (canMarketing ? (
          <HowItWorks actions={actions} />
        ) : (
          <MarketingPermissionNotice
            title="App content"
            loaded={loaded}
            actions={actions}
          />
        ))}
    </div>
  );
}

function MarketingPermissionNotice({
  title,
  loaded,
  actions,
}: {
  title: string;
  loaded: boolean;
  actions: Actions;
}) {
  if (!loaded) return <LoadState error={null} retry={actions.refresh} />;
  return (
    <DashCard title={title} sub="Requires the marketing.manage permission.">
      <p className="dash-empty orders-empty">
        Ask a super admin for <code>marketing.manage</code> access to view or
        manage {title.toLowerCase()}.
      </p>
    </DashCard>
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

function extendCouponDialog(actions: Actions, c: Coupon) {
  const currentUntil = isoToIstDate(c.valid_until);
  actions.dialog({
    title: `Update validity · ${c.code}`,
    body: (
      <p className="muted">
        Set a new end date (IST, 23:59:59) for <code>{c.code}</code>. Current
        end: {c.valid_until ? dateTime(c.valid_until) : "No end date"}.
      </p>
    ),
    fields: [
      {
        name: "valid_until",
        label: "New valid-until date (IST)",
        type: "date",
        required: true,
        value: currentUntil,
      },
      {
        name: "reason",
        label: "Reason (at least 3 characters)",
        required: true,
        value: "Validity extended from Marketing",
      },
    ],
    submitLabel: "Update validity",
    submit: async (form) => {
      const until = String(form.get("valid_until") || "").trim();
      const reason = String(form.get("reason") || "").trim();
      if (!until) throw new Error("Choose a valid-until date.");
      if (reason.length < 3) {
        throw new Error("Enter a reason of at least 3 characters.");
      }
      const nextIso = `${until}T23:59:59+05:30`;
      if (c.valid_from && Date.parse(nextIso) <= Date.parse(c.valid_from)) {
        throw new Error("Valid till must be after valid from.");
      }
      await api(`/admin/coupons/${c.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          valid_until: nextIso,
          reason,
        }),
      });
      actions.refresh();
      actions.notify(`${c.code} validity updated.`);
    },
  });
}

function CouponDetailModal({
  couponId,
  usage,
  actions,
  onClose,
}: {
  couponId: string;
  usage: Usage | undefined;
  actions: Actions;
  onClose: () => void;
}) {
  const state = useApi<[CouponDetail]>([`/admin/coupons/${couponId}`]);
  const detail = state.data?.[0] ?? null;

  return (
    <Modal
      onClose={onClose}
      value={{
        title: detail ? `Coupon · ${detail.code}` : "Coupon details",
        body: !detail ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : (
          <div className="stack">
            <dl className="order-facts">
              <dt>Code</dt>
              <dd>
                <code className="customers-code">{detail.code}</code>
              </dd>
              <dt>Title</dt>
              <dd>{detail.title}</dd>
              <dt>Description</dt>
              <dd>{detail.description || "—"}</dd>
              <dt>Discount</dt>
              <dd>{couponBenefit(detail)}</dd>
              <dt>Min fare</dt>
              <dd>{detail.min_fare ? rupees(detail.min_fare) : "None"}</dd>
              <dt>Vehicle types</dt>
              <dd>
                {detail.vehicle_type_codes &&
                detail.vehicle_type_codes.length > 0
                  ? detail.vehicle_type_codes.join(", ")
                  : "All vehicle types"}
              </dd>
              <dt>Valid from</dt>
              <dd>
                {detail.valid_from ? dateTime(detail.valid_from) : "Immediate"}
              </dd>
              <dt>Valid until</dt>
              <dd>
                {detail.valid_until ? dateTime(detail.valid_until) : "No end"}
              </dd>
              <dt>Max uses / customer</dt>
              <dd>
                {detail.max_uses_per_customer != null
                  ? number(detail.max_uses_per_customer)
                  : "Unlimited"}
              </dd>
              <dt>Status</dt>
              <dd>
                <span
                  className={"order-pill " + (detail.is_active ? "good" : "")}
                >
                  {detail.is_active ? "Enabled" : "Disabled"}
                </span>
              </dd>
              <dt>Applied redemptions</dt>
              <dd>{number(detail.usage_count)}</dd>
              {usage && (
                <>
                  <dt>Reversed redemptions</dt>
                  <dd>{number(usage.reversed_count)}</dd>
                  <dt>Total discount given</dt>
                  <dd>
                    {usage.discount_amount != null
                      ? rupees(usage.discount_amount)
                      : "Hidden (requires payments.read)"}
                  </dd>
                </>
              )}
            </dl>
          </div>
        ),
      }}
    />
  );
}

function Coupons({
  actions,
  canPricing,
  loaded,
}: {
  actions: Actions;
  canPricing: boolean;
  loaded: boolean;
}) {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const usageParams = new URLSearchParams({ limit: "200" });
  if (q) usageParams.set("q", q);

  const couponsQuery = useApi<[Coupon[], VehicleTypeBrief[]]>(
    ["/admin/coupons", "/admin/vehicle-types"],
    canPricing,
  );
  const usageQuery = useApi<[Page<Usage>]>(
    [`/admin/coupons/usage?${usageParams}`],
    canPricing,
  );
  // Read the clock once per mount; render stays pure.
  const [now] = useState(() => Date.now());

  if (!loaded) return <LoadState error={null} retry={actions.refresh} />;
  if (!canPricing) {
    return (
      <DashCard
        title="Coupons"
        sub="Requires the pricing.manage permission to view or manage discount coupons."
      >
        <p className="dash-empty orders-empty">
          Ask a super admin for <code>pricing.manage</code> access if you need
          to manage coupons.
        </p>
      </DashCard>
    );
  }
  const allCoupons = couponsQuery.data?.[0] ?? null;
  const vehicleTypes = couponsQuery.data?.[1] ?? [];
  const usage = usageQuery.data?.[0] ?? null;
  const used = new Map((usage?.items ?? []).map((u) => [u.id, u]));
  const needle = q.toLowerCase();
  const coupons = allCoupons
    ? needle
      ? allCoupons.filter(
          (c) =>
            c.code.toLowerCase().includes(needle) ||
            c.title.toLowerCase().includes(needle) ||
            (c.description ?? "").toLowerCase().includes(needle),
        )
      : allCoupons
    : null;

  return (
    <div className="pricing-body">
      <DashCard
        title="Coupons"
        sub="Fare discounts customers apply at booking."
      >
        <div className="drivers-filters">
          <input
            aria-label="Search coupons"
            placeholder="Search coupon code or title"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {!coupons ? (
          <LoadState
            error={couponsQuery.error ?? usageQuery.error}
            retry={actions.refresh}
          />
        ) : coupons.length === 0 ? (
          <p className="dash-empty orders-empty">
            {q ? "No coupons match your search." : "No coupons yet."}
          </p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Discount & scope</th>
                  <th>Limits</th>
                  <th>Validity</th>
                  <th>Usage</th>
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
                  const scheduled =
                    c.valid_from != null &&
                    new Date(c.valid_from).getTime() > now;
                  return (
                    <tr key={c.id}>
                      <td>
                        <code className="customers-code marketing-code">
                          {c.code}
                        </code>
                        <small>{c.title}</small>
                      </td>
                      <td>
                        {couponBenefit(c)}
                        <small>
                          {c.vehicle_type_codes &&
                          c.vehicle_type_codes.length > 0
                            ? `Vehicles: ${c.vehicle_type_codes
                                .map(
                                  (code) =>
                                    vehicleTypes.find((vt) => vt.code === code)
                                      ?.display_name ?? code,
                                )
                                .join(", ")}`
                            : "All vehicles"}
                        </small>
                      </td>
                      <td className="orders-num">
                        {c.min_fare ? `Min ${rupees(c.min_fare)}` : "No min"}
                        <small>
                          {c.max_uses_per_customer != null
                            ? `${number(c.max_uses_per_customer)} / customer`
                            : "Unlimited / customer"}
                        </small>
                      </td>
                      <td className="orders-date">
                        {c.valid_from ? formatShortDate(c.valid_from) : "Now"} →{" "}
                        {c.valid_until
                          ? formatShortDate(c.valid_until)
                          : "No end"}
                      </td>
                      <td className="orders-num">
                        {u ? `${number(u.applied_count)} applied` : "—"}
                        {u && u.reversed_count > 0 && (
                          <small>{number(u.reversed_count)} reversed</small>
                        )}
                        {u?.discount_amount != null && (
                          <small>{rupees(u.discount_amount)} given</small>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            "order-pill " +
                            (expired
                              ? ""
                              : scheduled
                                ? "wait"
                                : c.is_active
                                  ? "good"
                                  : "")
                          }
                        >
                          {expired
                            ? "Expired"
                            : scheduled && c.is_active
                              ? "Scheduled"
                              : c.is_active
                                ? "Enabled"
                                : "Disabled"}
                        </span>
                      </td>
                      <td>
                        <div className="drivers-row-actions">
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => setDetailId(c.id)}
                          >
                            Details
                          </button>
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => extendCouponDialog(actions, c)}
                          >
                            Validity
                          </button>
                          <button
                            type="button"
                            className="dash-button"
                            onClick={() => toggleCoupon(actions, c)}
                          >
                            {c.is_active ? "Disable" : "Enable"}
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
      <CreateCoupon actions={actions} vehicleTypes={vehicleTypes} />
      {detailId && (
        <CouponDetailModal
          couponId={detailId}
          usage={used.get(detailId)}
          actions={actions}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
}

function CreateCoupon({
  actions,
  vehicleTypes,
}: {
  actions: Actions;
  vehicleTypes: VehicleTypeBrief[];
}) {
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<"PERCENT" | "FLAT">("PERCENT");
  const [value, setValue] = useState("");
  const [cap, setCap] = useState("");
  const [minFare, setMinFare] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [until, setUntil] = useState("");
  const [perCustomer, setPerCustomer] = useState("1");
  const [selectedVehicles, setSelectedVehicles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [today] = useState(() => new Date().toISOString().slice(0, 10));

  const toggleVehicleCode = (vehicleCode: string) => {
    setSelectedVehicles((prev) =>
      prev.includes(vehicleCode)
        ? prev.filter((c) => c !== vehicleCode)
        : [...prev, vehicleCode],
    );
  };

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
          : validFrom && until && until < validFrom
            ? "Valid till must be on or after valid from."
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
            const desc = description.trim() || title.trim();
            await post("/admin/coupons", {
              code: code.trim().toUpperCase(),
              title: title.trim(),
              description: desc,
              discount_type: type,
              discount_value: v.toFixed(2),
              ...(type === "PERCENT" && Number(cap) > 0
                ? { max_discount: Number(cap).toFixed(2) }
                : {}),
              ...(Number(minFare) > 0
                ? { min_fare: Number(minFare).toFixed(2) }
                : {}),
              ...(selectedVehicles.length > 0
                ? { vehicle_type_codes: selectedVehicles }
                : {}),
              ...(validFrom
                ? { valid_from: `${validFrom}T00:00:00+05:30` }
                : {}),
              ...(until ? { valid_until: `${until}T23:59:59+05:30` } : {}),
              ...(Number(perCustomer) >= 1
                ? { max_uses_per_customer: Math.floor(Number(perCustomer)) }
                : {}),
            });
            setCode("");
            setTitle("");
            setDescription("");
            setValue("");
            setCap("");
            setMinFare("");
            setValidFrom("");
            setUntil("");
            setSelectedVehicles([]);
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
        <label>
          <span>Description (optional — defaults to title)</span>
          <input
            value={description}
            maxLength={255}
            placeholder="Valid on orders above ₹199 for Bengaluru customers"
            onChange={(e) => setDescription(e.target.value)}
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
        <div className="zones-form-row">
          <label>
            <span>Valid from</span>
            <input
              type="date"
              value={validFrom}
              onChange={(e) => setValidFrom(e.target.value)}
            />
          </label>
          <label>
            <span>Valid till</span>
            <input
              type="date"
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
          </label>
        </div>
        {vehicleTypes.length > 0 && (
          <div>
            <span className="mb-1.5 block text-xs font-medium text-[var(--muted)]">
              Vehicle types (leave unselected for all vehicles)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {vehicleTypes.map((vt) => {
                const active = selectedVehicles.includes(vt.code);
                return (
                  <button
                    key={vt.code}
                    type="button"
                    aria-pressed={active}
                    className={
                      "rounded-full border px-2.5 py-1 text-xs font-medium transition " +
                      (active
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--line)] bg-[var(--surface-subtle)] text-[var(--ink)]")
                    }
                    onClick={() => toggleVehicleCode(vt.code)}
                  >
                    {vt.display_name} ({vt.code})
                  </button>
                );
              })}
            </div>
          </div>
        )}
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

function Campaigns({
  actions,
  asOf,
  canPricing,
}: {
  actions: Actions;
  asOf?: string;
  canPricing: boolean;
}) {
  const { activeMarket, markets } = useWorkspace();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [audience, setAudience] = useState("");
  const [status, setStatus] = useState("");
  const [format, setFormat] = useState("");
  const [marketFilter, setMarketFilter] = useState(activeMarket?.id ?? "");
  const [cursors, setCursors] = useState<string[]>([""]);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mountedAt] = useState(() => Date.now());

  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const cursor = cursors.at(-1) || "";
  const params = new URLSearchParams({ limit: "25" });
  for (const [k, v] of Object.entries({
    q,
    audience,
    status,
    format,
    market_id: marketFilter,
    cursor,
  })) {
    if (v) params.set(k, v);
  }

  const state = useApi<[Page<CampaignItem>]>([`/admin/campaigns?${params}`]);
  const assetsQuery = useApi<[Page<CreativeAsset>]>([
    "/admin/creative-assets?limit=200",
  ]);
  const couponsQuery = useApi<[CouponBrief[]]>(["/admin/coupons"], canPricing);

  const assets = useMemo(
    () => assetsQuery.data?.[0].items ?? [],
    [assetsQuery.data],
  );
  const coupons = couponsQuery.data?.[0] ?? [];
  const assetById = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets],
  );
  const marketNameById = useMemo(
    () => new Map(markets.map((m) => [m.id, `${m.name} (${m.code})`])),
    [markets],
  );

  const reset = () => setCursors([""]);
  const rows = state.data?.[0] ?? null;
  const now = asOf ? Date.parse(asOf) : mountedAt;

  return (
    <>
      <DashCard
        title="Campaigns & home banners"
        sub={
          rows
            ? `${number(rows.total_count)} campaigns matching filters.`
            : "Banners and promotions."
        }
        action={
          <button
            type="button"
            className="button primary drivers-small button-icon"
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={13} aria-hidden="true" /> Create campaign
          </button>
        }
      >
        <p className="mb-3 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--muted)]">
          <span className="order-pill good mr-2">Live</span>
          <strong>Customer · Home Banner</strong> campaigns with a creative
          image are served live via <code>GET /offers/banners</code>.{" "}
          <span className="order-pill wait mx-1.5">Coming soon</span>
          Driver campaigns and Testimonial / Popup / Incentive formats are
          stored in CMS and not yet rendered in the mobile apps.
        </p>

        <div className="drivers-filters">
          <input
            aria-label="Search campaigns"
            placeholder="Search campaign title"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              reset();
            }}
          />
          <select
            aria-label="Audience"
            value={audience}
            onChange={(e) => {
              setAudience(e.target.value);
              reset();
            }}
          >
            <option value="">All audiences</option>
            <option value="CUSTOMER">Customers</option>
            <option value="DRIVER">Drivers (Coming soon)</option>
          </select>
          <select
            aria-label="Format"
            value={format}
            onChange={(e) => {
              setFormat(e.target.value);
              reset();
            }}
          >
            <option value="">All formats</option>
            <option value="HOME_BANNER">Home banner</option>
            <option value="TESTIMONIAL">Testimonial (Coming soon)</option>
            <option value="POPUP">Popup (Coming soon)</option>
            <option value="INCENTIVE">Incentive (Coming soon)</option>
          </select>
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              reset();
            }}
          >
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="LIVE">Live</option>
            <option value="PAUSED">Paused</option>
          </select>
          {markets.length > 0 && (
            <select
              aria-label="Market"
              value={marketFilter}
              onChange={(e) => {
                setMarketFilter(e.target.value);
                reset();
              }}
            >
              <option value="">All markets</option>
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.code})
                  {m.id === activeMarket?.id ? " · active" : ""}
                </option>
              ))}
            </select>
          )}
        </div>

        {!rows ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : rows.items.length === 0 ? (
          <p className="dash-empty orders-empty">No campaigns match.</p>
        ) : (
          <>
            <div className="orders-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Format & audience</th>
                    <th>Schedule</th>
                    <th>Performance</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.items.map((r) => {
                    const live = r.status === "LIVE";
                    const displayStatus =
                      live && r.start_at && Date.parse(r.start_at) > now
                        ? "Scheduled"
                        : live && r.end_at && Date.parse(r.end_at) <= now
                          ? "Ended"
                          : label(r.status);
                    const asset = r.creative_asset_id
                      ? (assetById.get(r.creative_asset_id) ?? null)
                      : null;
                    const served = isLiveServedCampaign(r.audience, r.format);
                    const missingBannerAsset = served && !r.creative_asset_id;
                    return (
                      <tr key={r.id}>
                        <td>
                          <div className="flex items-start gap-2.5">
                            {asset ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={asset.url}
                                alt={asset.name}
                                className="h-11 w-16 shrink-0 rounded border border-[var(--line)] object-cover"
                              />
                            ) : (
                              <span className="flex h-11 w-16 shrink-0 items-center justify-center rounded border border-dashed border-[var(--line)] bg-[var(--surface-subtle)] text-[10px] text-[var(--muted)]">
                                No img
                              </span>
                            )}
                            <div className="min-w-0">
                              <strong>{r.title}</strong>
                              {r.description && <small>{r.description}</small>}
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--muted)]">
                                {r.coupon_code && (
                                  <code className="customers-code">
                                    {r.coupon_code}
                                  </code>
                                )}
                                {r.deep_link && (
                                  <span
                                    className="max-w-[180px] truncate"
                                    title={r.deep_link}
                                  >
                                    Link: {r.deep_link}
                                  </span>
                                )}
                                {missingBannerAsset && (
                                  <span className="text-amber-700 dark:text-amber-300">
                                    No creative image
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span>{label(r.format)}</span>
                          <small>
                            {r.audience === "DRIVER" ? "Drivers" : "Customers"}
                            {!served && (
                              <>
                                {" · "}
                                <span className="order-pill wait">
                                  Coming soon
                                </span>
                              </>
                            )}
                          </small>
                        </td>
                        <td className="orders-date">
                          {r.start_at && r.end_at
                            ? `${isoToIstDate(r.start_at)} → ${isoToIstDate(r.end_at)}`
                            : "Not scheduled"}
                        </td>
                        <td className="orders-num">
                          <span>{number(r.impressions)} views</span>
                          <small>
                            {number(r.clicks)} clicks (
                            {number(r.unique_clickers)} unique) ·{" "}
                            {number(r.conversions)} conv
                          </small>
                        </td>
                        <td>
                          <span
                            className={
                              "order-pill " +
                              (displayStatus === "Live"
                                ? "good"
                                : displayStatus === "Scheduled"
                                  ? "wait"
                                  : "")
                            }
                          >
                            {displayStatus}
                          </span>
                        </td>
                        <td>
                          <div className="drivers-row-actions">
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() => setDetailId(r.id)}
                            >
                              Details
                            </button>
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() => editCampaignDialog(actions, r)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="dash-button"
                              onClick={() =>
                                attempt(actions, async () => {
                                  await post(
                                    `/admin/campaigns/${r.id}/${live ? "pause" : "publish"}`,
                                    {
                                      reason: `${live ? "Paused" : "Published"} from Marketing`,
                                      version: r.version,
                                    },
                                  );
                                  actions.refresh();
                                  actions.notify(
                                    live
                                      ? "Campaign paused."
                                      : "Campaign published.",
                                  );
                                })
                              }
                            >
                              {live ? "Pause" : "Publish"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager
              count={rows.total_count}
              cursor={cursor}
              next={rows.next_cursor}
              onNext={(c) => setCursors([...cursors, c])}
              onPrevious={() => setCursors(cursors.slice(0, -1))}
            />
          </>
        )}
      </DashCard>

      {createOpen && (
        <CreateCampaignModal
          actions={actions}
          assets={assets}
          markets={markets}
          activeMarketId={activeMarket?.id ?? null}
          coupons={coupons}
          onClose={() => setCreateOpen(false)}
        />
      )}
      {detailId && (
        <CampaignDetailModal
          campaignId={detailId}
          assetById={assetById}
          marketNameById={marketNameById}
          actions={actions}
          onClose={() => setDetailId(null)}
        />
      )}
    </>
  );
}

function Creatives({ actions }: { actions: Actions }) {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [cursors, setCursors] = useState<string[]>([""]);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const cursor = cursors.at(-1) || "";
  const params = new URLSearchParams({ limit: "24" });
  if (q) params.set("q", q);
  if (cursor) params.set("cursor", cursor);

  const state = useApi<[Page<CreativeAsset>]>([
    "/admin/creative-assets?" + params,
  ]);
  const page = state.data?.[0] ?? null;

  const copyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      actions.notify("Asset ID copied.");
    } catch {
      actions.notify("Could not copy asset ID.");
    }
  };

  return (
    <DashCard
      title="Creative library"
      sub="Images used by home banners and campaigns. PNG, JPEG or WEBP up to 5 MB."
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
      <div className="drivers-filters">
        <input
          aria-label="Search creative assets"
          placeholder="Search asset name"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setCursors([""]);
          }}
        />
      </div>
      {!page ? (
        <LoadState error={state.error} retry={actions.refresh} />
      ) : page.items.length === 0 ? (
        <p className="dash-empty orders-empty">
          {q ? "No creative assets match." : "No assets yet."}
        </p>
      ) : (
        <>
          <ul className="marketing-assets">
            {page.items.map((r) => (
              <li key={r.id}>
                {r.url && r.content_type.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.url} alt={r.name} />
                ) : (
                  <span className="marketing-asset-empty">No preview</span>
                )}
                <strong title={r.name}>{r.name}</strong>
                <small>
                  {r.content_type.replace("image/", "").toUpperCase()} ·{" "}
                  {formatBytes(r.size_bytes)}
                </small>
                <small>{dateTime(r.created_at)}</small>
                <button
                  type="button"
                  className="dash-button mt-1 inline-flex items-center justify-center gap-1.5 text-[11px]"
                  title={`Copy full ID: ${r.id}`}
                  onClick={() => void copyId(r.id)}
                >
                  <Copy size={11} aria-hidden="true" />
                  <code>{r.id.slice(0, 8)}…</code>
                </button>
              </li>
            ))}
          </ul>
          <Pager
            count={page.total_count}
            cursor={cursor}
            next={page.next_cursor}
            onNext={(c) => setCursors([...cursors, c])}
            onPrevious={() => setCursors(cursors.slice(0, -1))}
          />
        </>
      )}
    </DashCard>
  );
}

type Referral = {
  id: string;
  code: string;
  status: string;
  market_id: string | null;
  referrer_type: string;
  referrer_number: string;
  referee_type: string;
  referee_number: string;
  trigger: string;
  trigger_trips: number | null;
  deadline_at: string | null;
  referrer_amount: string;
  referee_amount: string;
  currency?: string;
  onboarded_at: string | null;
  referrer_rewarded_at: string | null;
  referee_rewarded_at: string | null;
  expired_at: string | null;
  created_at: string;
};

const referralViews = ["", "SIGNED_UP", "ONBOARDED", "REWARDED", "EXPIRED"];

/** Who brought whom. Read-only: rewards are paid by the backend; amounts are set in Business rules. */
function Referrals({ actions }: { actions: Actions }) {
  const { activeMarket, markets } = useWorkspace();
  const [status, setStatus] = useState("");
  const [referrerType, setReferrerType] = useState("");
  const [refereeType, setRefereeType] = useState("");
  const [marketFilter, setMarketFilter] = useState("");
  const [cursors, setCursors] = useState([""]);
  const cursor = cursors[cursors.length - 1];
  const params = new URLSearchParams(
    Object.entries({
      status,
      referrer_type: referrerType,
      referee_type: refereeType,
      market_id: marketFilter,
      cursor,
      limit: "25",
    }).filter(([, v]) => v),
  ).toString();
  const state = useApi<[Page<Referral>]>([`/admin/referrals?${params}`]);
  const reset = () => setCursors([""]);

  return (
    <div className="pricing-body">
      <DashCard
        title="Referrals"
        sub="Customers and riders who invited someone. Reward amounts and rules are managed in Business rules (referrals.policy)."
        action={
          <Link href="/settings" className="dash-button live-refresh">
            <ExternalLink size={13} aria-hidden="true" /> Referral policy
            (Settings)
          </Link>
        }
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
                  reset();
                }}
              >
                {v ? label(v) : "All"}
              </button>
            ))}
          </div>
          <select
            aria-label="Referrer type"
            value={referrerType}
            onChange={(e) => {
              setReferrerType(e.target.value);
              reset();
            }}
          >
            <option value="">Any inviter</option>
            <option value="CUSTOMER">Customer inviter</option>
            <option value="DRIVER">Driver inviter</option>
          </select>
          <select
            aria-label="Referee type"
            value={refereeType}
            onChange={(e) => {
              setRefereeType(e.target.value);
              reset();
            }}
          >
            <option value="">Any joiner</option>
            <option value="CUSTOMER">Customer joiner</option>
            <option value="DRIVER">Driver joiner</option>
          </select>
          {markets.length > 0 && (
            <select
              aria-label="Market"
              value={marketFilter}
              onChange={(e) => {
                setMarketFilter(e.target.value);
                reset();
              }}
            >
              <option value="">All markets (incl. customer joiners)</option>
              {activeMarket && (
                <option value={activeMarket.id}>
                  Active market: {activeMarket.name} ({activeMarket.code})
                </option>
              )}
              {markets
                .filter((m) => m.id !== activeMarket?.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
            </select>
          )}
        </div>
        {!state.data ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : state.data[0].items.length === 0 ? (
          <p className="dash-empty orders-empty">No referrals match.</p>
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
                    <th>Milestones</th>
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
                      <td className="orders-date">
                        {r.onboarded_at && (
                          <small>Onboarded: {dateTime(r.onboarded_at)}</small>
                        )}
                        {r.referrer_rewarded_at && (
                          <small>
                            Inviter paid: {dateTime(r.referrer_rewarded_at)}
                          </small>
                        )}
                        {r.referee_rewarded_at && (
                          <small>
                            Friend paid: {dateTime(r.referee_rewarded_at)}
                          </small>
                        )}
                        {r.expired_at && (
                          <small>Expired: {dateTime(r.expired_at)}</small>
                        )}
                        {!r.onboarded_at &&
                          !r.referrer_rewarded_at &&
                          !r.referee_rewarded_at &&
                          !r.expired_at && <span className="muted">—</span>}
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
