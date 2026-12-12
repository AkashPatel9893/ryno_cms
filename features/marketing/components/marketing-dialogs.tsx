"use client";
import { useState } from "react";
import {
  api,
  dateTime,
  label,
  number,
  post,
  useApi,
  type Actions,
  type WorkspaceMarket,
} from "@/lib/cms/client";
import { Modal } from "@/components/cms/modal";
import { JsonDiffView } from "@/components/cms/json-diff";
import { LoadState } from "@/components/cms/ui";

export type CreativeAsset = {
  id: string;
  name: string;
  content_type: string;
  size_bytes: number;
  url: string;
  created_at: string;
};

export type CampaignAudience = "CUSTOMER" | "DRIVER";
export type CampaignFormat =
  "HOME_BANNER" | "TESTIMONIAL" | "POPUP" | "INCENTIVE";
export type CampaignStatus = "DRAFT" | "LIVE" | "PAUSED";

export type CampaignItem = {
  id: string;
  title: string;
  description: string | null;
  audience: CampaignAudience;
  format: CampaignFormat;
  placement: string;
  market_id: string;
  status: CampaignStatus;
  start_at: string | null;
  end_at: string | null;
  creative_asset_id: string | null;
  coupon_code: string | null;
  deep_link: string | null;
  impressions: number;
  clicks: number;
  unique_clickers: number;
  conversions: number;
  version: number;
  created_at: string;
  updated_at: string;
};

export type CampaignAction = {
  action_type: string;
  admin_user_id: string;
  reason: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export type CampaignDetail = CampaignItem & {
  history: CampaignAction[];
};

export type CouponBrief = {
  id: string;
  code: string;
  title: string;
  is_active: boolean;
};

export type CampaignDialogOptions = {
  assets?: CreativeAsset[];
  markets?: WorkspaceMarket[];
  activeMarketId?: string | null;
  coupons?: CouponBrief[];
};

const ALL_FORMATS: CampaignFormat[] = [
  "HOME_BANNER",
  "TESTIMONIAL",
  "POPUP",
  "INCENTIVE",
];
const COUPON_RE = /^[A-Za-z0-9_-]{3,32}$/;

/** Convert an ISO timestamp to an IST YYYY-MM-DD value for `<input type="date">`. */
export function isoToIstDate(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    d,
  );
}

export function isLiveServedCampaign(
  audience: string,
  format: string,
): boolean {
  return audience === "CUSTOMER" && format === "HOME_BANNER";
}

export function uploadCreativeAsset(actions: Actions) {
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/png,image/jpeg,image/webp";
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      actions.notify("Choose an image file up to 5 MB.");
      return;
    }
    const form = new FormData();
    form.set("file", file);
    form.set("name", file.name.replace(/\.[^/.]+$/, ""));
    try {
      await api("/admin/creative-assets", {
        method: "POST",
        body: form,
      });
      actions.refresh();
      actions.notify("Creative asset uploaded.");
    } catch (err) {
      actions.notify(
        err instanceof Error ? err.message : "Failed to upload asset.",
      );
    }
  };
  fileInput.click();
}

/**
 * Fallback/programmatic campaign creation dialog with creative asset, coupon, deep link,
 * market selection, and `CUSTOMER` + `INCENTIVE` validation.
 */
export function campaignDialog(
  actions: Actions,
  options: CampaignDialogOptions = {},
) {
  const assets = options.assets ?? [];
  const markets = options.markets ?? [];
  const coupons = (options.coupons ?? []).filter((c) => c.is_active);
  actions.dialog({
    title: "Create campaign",
    body: (
      <p className="muted">
        Only Customer Home Banners with a creative asset are served live in{" "}
        <code>GET /offers/banners</code>. Driver campaigns and other formats are
        stored in CMS (Coming soon in apps).
      </p>
    ),
    fields: [
      { name: "title", label: "Campaign title", required: true },
      {
        name: "audience",
        label: "Audience",
        options: [
          { value: "CUSTOMER", label: "Customers" },
          { value: "DRIVER", label: "Drivers (Coming soon)" },
        ],
        value: "CUSTOMER",
      },
      {
        name: "format",
        label: "Format",
        options: [
          { value: "HOME_BANNER", label: "Home banner (Live for Customers)" },
          { value: "TESTIMONIAL", label: "Testimonial (Coming soon)" },
          { value: "POPUP", label: "Popup (Coming soon)" },
          {
            value: "INCENTIVE",
            label: "Incentive (Drivers only · Coming soon)",
          },
        ],
        value: "HOME_BANNER",
      },
      ...(markets.length > 0
        ? [
            {
              name: "market_id",
              label: "Market",
              options: markets.map((m) => ({
                value: m.id,
                label: `${m.name} (${m.code})`,
              })),
              value: options.activeMarketId ?? markets[0]?.id ?? "",
            },
          ]
        : []),
      {
        name: "creative_asset_id",
        label: "Creative image (required for Home Banner to show in app)",
        options: [
          { value: "", label: "None (draft only)" },
          ...assets.map((a) => ({ value: a.id, label: a.name })),
        ],
        value: "",
      },
      ...(coupons.length > 0
        ? [
            {
              name: "coupon_code",
              label: "Linked coupon code (optional)",
              options: [
                { value: "", label: "No coupon" },
                ...coupons.map((c) => ({
                  value: c.code,
                  label: `${c.code} — ${c.title}`,
                })),
              ],
              value: "",
            },
          ]
        : [
            {
              name: "coupon_code",
              label: "Linked coupon code (optional)",
              placeholder: "e.g. WELCOME50",
            },
          ]),
      {
        name: "deep_link",
        label: "Deep link (optional)",
        placeholder: "e.g. ryno://offers or https://...",
      },
      { name: "description", label: "Description (optional)" },
      { name: "start_at", label: "Start date", type: "date", required: true },
      {
        name: "end_at",
        label: "End date (exclusive)",
        type: "date",
        required: true,
      },
    ],
    submitLabel: "Create draft",
    submit: async (form) => {
      const title = String(form.get("title") || "").trim();
      const audience = String(form.get("audience") || "CUSTOMER");
      const format = String(form.get("format") || "HOME_BANNER");
      const marketId = String(form.get("market_id") || "").trim();
      const creativeAssetId = String(
        form.get("creative_asset_id") || "",
      ).trim();
      const couponCode = String(form.get("coupon_code") || "")
        .trim()
        .toUpperCase();
      const deepLink = String(form.get("deep_link") || "").trim();
      const description = String(form.get("description") || "").trim();
      const startDate = String(form.get("start_at") || "").trim();
      const endDate = String(form.get("end_at") || "").trim();

      if (!title) throw new Error("Campaign title is required.");
      if (audience === "CUSTOMER" && format === "INCENTIVE") {
        throw new Error(
          "Incentive format is only allowed for the Driver audience.",
        );
      }
      if (couponCode && !COUPON_RE.test(couponCode)) {
        throw new Error("Coupon code must be 3–32 letters, numbers, - or _.");
      }
      if (startDate && endDate && endDate <= startDate) {
        throw new Error("End date must be after start date.");
      }

      await post("/admin/campaigns", {
        title,
        audience,
        format,
        ...(description ? { description } : {}),
        ...(marketId ? { market_id: marketId } : {}),
        ...(creativeAssetId ? { creative_asset_id: creativeAssetId } : {}),
        ...(couponCode ? { coupon_code: couponCode } : {}),
        ...(deepLink ? { deep_link: deepLink } : {}),
        ...(startDate ? { start_at: `${startDate}T00:00:00+05:30` } : {}),
        ...(endDate ? { end_at: `${endDate}T00:00:00+05:30` } : {}),
      });
      actions.refresh();
      actions.notify("Campaign draft created. Publish it when ready.");
    },
  });
}

/**
 * Interactive Create Campaign modal with live creative image preview, dynamic
 * audience/format gating (blocks `CUSTOMER` + `INCENTIVE`), market, coupon, and deep link.
 */
export function CreateCampaignModal({
  actions,
  assets,
  markets,
  activeMarketId,
  coupons,
  onClose,
}: {
  actions: Actions;
  assets: CreativeAsset[];
  markets: WorkspaceMarket[];
  activeMarketId: string | null;
  coupons: CouponBrief[];
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [audience, setAudience] = useState<CampaignAudience>("CUSTOMER");
  const [format, setFormat] = useState<CampaignFormat>("HOME_BANNER");
  const [marketId, setMarketId] = useState(
    activeMarketId ?? markets[0]?.id ?? "",
  );
  const [creativeAssetId, setCreativeAssetId] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [deepLink, setDeepLink] = useState("");
  const [description, setDescription] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const activeCoupons = coupons.filter((c) => c.is_active);
  const selectedAsset = assets.find((a) => a.id === creativeAssetId) ?? null;
  const isBannerLive = isLiveServedCampaign(audience, format);

  const handleAudienceChange = (nextAudience: CampaignAudience) => {
    setAudience(nextAudience);
    if (nextAudience === "CUSTOMER" && format === "INCENTIVE") {
      setFormat("HOME_BANNER");
    }
  };

  const validationError = !title.trim()
    ? "Enter a campaign title."
    : audience === "CUSTOMER" && format === "INCENTIVE"
      ? "Incentive format is only allowed for the Driver audience."
      : couponCode.trim() && !COUPON_RE.test(couponCode.trim())
        ? "Coupon code must be 3–32 letters, numbers, - or _."
        : startAt && endAt && endAt <= startAt
          ? "End date must be after start date."
          : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validationError) {
      setError(validationError);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await post("/admin/campaigns", {
        title: title.trim(),
        audience,
        format,
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(marketId ? { market_id: marketId } : {}),
        ...(creativeAssetId ? { creative_asset_id: creativeAssetId } : {}),
        ...(couponCode.trim()
          ? { coupon_code: couponCode.trim().toUpperCase() }
          : {}),
        ...(deepLink.trim() ? { deep_link: deepLink.trim() } : {}),
        ...(startAt ? { start_at: `${startAt}T00:00:00+05:30` } : {}),
        ...(endAt ? { end_at: `${endAt}T00:00:00+05:30` } : {}),
      });
      actions.refresh();
      actions.notify("Campaign draft created. Publish it when ready.");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create campaign.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      value={{
        title: "Create campaign",
        body: (
          <form className="stack" onSubmit={handleSubmit}>
            <p className="muted text-xs">
              Starts as a draft. Only <strong>Customer · Home banner</strong>{" "}
              campaigns with a creative image are served live in{" "}
              <code>GET /offers/banners</code>.
            </p>

            <label>
              Campaign title
              <input
                required
                maxLength={120}
                placeholder="Monsoon delivery offer"
                value={title}
                disabled={busy}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <div className="zones-form-row">
              <label>
                Audience
                <select
                  value={audience}
                  disabled={busy}
                  onChange={(e) =>
                    handleAudienceChange(e.target.value as CampaignAudience)
                  }
                >
                  <option value="CUSTOMER">Customers</option>
                  <option value="DRIVER">Drivers (Coming soon)</option>
                </select>
              </label>
              <label>
                Format
                <select
                  value={format}
                  disabled={busy}
                  onChange={(e) => setFormat(e.target.value as CampaignFormat)}
                >
                  {ALL_FORMATS.map((fmt) => {
                    const disallowed =
                      audience === "CUSTOMER" && fmt === "INCENTIVE";
                    return (
                      <option key={fmt} value={fmt} disabled={disallowed}>
                        {label(fmt)}
                        {fmt === "HOME_BANNER" && audience === "CUSTOMER"
                          ? " (Live)"
                          : disallowed
                            ? " (Drivers only)"
                            : " (Coming soon)"}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            {!isBannerLive && (
              <p className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--muted)]">
                <span className="order-pill wait mr-2">Coming soon</span>
                Stored in CMS for planning; only Customer Home Banners are
                currently rendered in the apps.
              </p>
            )}

            {markets.length > 0 && (
              <label>
                Market
                <select
                  value={marketId}
                  disabled={busy}
                  onChange={(e) => setMarketId(e.target.value)}
                >
                  {markets.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.code})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label>
              Creative image{" "}
              {isBannerLive && (
                <span className="text-xs font-normal text-[var(--muted)]">
                  (required for banner to appear in app)
                </span>
              )}
              <select
                value={creativeAssetId}
                disabled={busy}
                onChange={(e) => setCreativeAssetId(e.target.value)}
              >
                <option value="">
                  {assets.length === 0
                    ? "No uploaded assets — upload in Creative library first"
                    : "None (not shown in /offers/banners)"}
                </option>
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({Math.max(1, Math.round(a.size_bytes / 1024))} KB)
                  </option>
                ))}
              </select>
            </label>

            {selectedAsset && (
              <div className="flex items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedAsset.url}
                  alt={selectedAsset.name}
                  className="h-14 w-24 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold">
                    {selectedAsset.name}
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    {selectedAsset.content_type} ·{" "}
                    {(selectedAsset.size_bytes / 1024).toFixed(1)} KB
                  </div>
                </div>
              </div>
            )}

            {isBannerLive && !creativeAssetId && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Home Banners without a creative image stay hidden from{" "}
                <code>GET /offers/banners</code> even after publishing.
              </p>
            )}

            <div className="zones-form-row">
              <label>
                Linked coupon code (optional)
                <input
                  list="marketing-active-coupons"
                  maxLength={32}
                  placeholder="e.g. WELCOME50"
                  value={couponCode}
                  disabled={busy}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                />
                {activeCoupons.length > 0 && (
                  <datalist id="marketing-active-coupons">
                    {activeCoupons.map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.title}
                      </option>
                    ))}
                  </datalist>
                )}
              </label>
              <label>
                Deep link (optional)
                <input
                  maxLength={512}
                  placeholder="ryno://offers or https://..."
                  value={deepLink}
                  disabled={busy}
                  onChange={(e) => setDeepLink(e.target.value)}
                />
              </label>
            </div>

            <label>
              Description (optional)
              <input
                maxLength={500}
                placeholder="Short summary for internal reference"
                value={description}
                disabled={busy}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <div className="zones-form-row">
              <label>
                Start date (IST)
                <input
                  type="date"
                  value={startAt}
                  disabled={busy}
                  onChange={(e) => setStartAt(e.target.value)}
                />
              </label>
              <label>
                End date (exclusive, IST)
                <input
                  type="date"
                  value={endAt}
                  disabled={busy}
                  onChange={(e) => setEndAt(e.target.value)}
                />
              </label>
            </div>

            {error && (
              <p role="alert" className="inline-error">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="dash-button"
                disabled={busy}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="button primary"
                disabled={busy || Boolean(validationError)}
              >
                {busy ? "Creating…" : "Create draft"}
              </button>
            </div>
          </form>
        ),
      }}
    />
  );
}

export function editCampaignDialog(actions: Actions, campaign: CampaignItem) {
  const initialStart = isoToIstDate(campaign.start_at);
  const initialEnd = isoToIstDate(campaign.end_at);
  const isDraft = campaign.status === "DRAFT";

  actions.dialog({
    title: `Edit campaign · ${campaign.title}`,
    body: (
      <p className="muted text-xs">
        Version {campaign.version} · {label(campaign.status)}.{" "}
        {isDraft
          ? "Leave description, deep link, or schedule blank to clear them."
          : "Published or paused campaigns must keep a valid schedule. Leave description or deep link blank to clear."}
      </p>
    ),
    fields: [
      {
        name: "title",
        label: "Campaign title",
        required: true,
        value: campaign.title,
      },
      {
        name: "description",
        label: "Description (empty clears)",
        value: campaign.description ?? "",
      },
      {
        name: "deep_link",
        label: "Deep link (empty clears)",
        placeholder: "ryno://offers or https://...",
        value: campaign.deep_link ?? "",
      },
      {
        name: "start_at",
        label: "Start date (IST)",
        type: "date",
        required: !isDraft,
        value: initialStart,
      },
      {
        name: "end_at",
        label: "End date (exclusive, IST)",
        type: "date",
        required: !isDraft,
        value: initialEnd,
      },
      {
        name: "reason",
        label: "Reason for change (min 3 chars)",
        required: true,
        value: "Campaign updated from Marketing",
      },
    ],
    submitLabel: "Save changes",
    submit: async (form) => {
      const title = String(form.get("title") || "").trim();
      const description = String(form.get("description") || "").trim();
      const deepLink = String(form.get("deep_link") || "").trim();
      const startDate = String(form.get("start_at") || "").trim();
      const endDate = String(form.get("end_at") || "").trim();
      const reason = String(form.get("reason") || "").trim();

      if (!title) throw new Error("Title cannot be empty.");
      if (reason.length < 3) {
        throw new Error("Enter a reason of at least 3 characters.");
      }
      if (!isDraft && (!startDate || !endDate)) {
        throw new Error(
          "A published or paused campaign must keep both start and end dates.",
        );
      }

      const payload: Record<string, unknown> = {
        reason,
        version: campaign.version,
      };
      let changed = false;

      if (title !== campaign.title) {
        payload.title = title;
        changed = true;
      }
      if (description !== (campaign.description ?? "")) {
        payload.description = description || null;
        changed = true;
      }
      if (deepLink !== (campaign.deep_link ?? "")) {
        payload.deep_link = deepLink || null;
        changed = true;
      }
      if (startDate !== initialStart) {
        payload.start_at = startDate ? `${startDate}T00:00:00+05:30` : null;
        changed = true;
      }
      if (endDate !== initialEnd) {
        payload.end_at = endDate ? `${endDate}T00:00:00+05:30` : null;
        changed = true;
      }

      const effStart =
        startDate || (payload.start_at === null ? "" : initialStart);
      const effEnd = endDate || (payload.end_at === null ? "" : initialEnd);
      if (effStart && effEnd && effEnd <= effStart) {
        throw new Error("End date must be after start date.");
      }
      if (!changed) {
        throw new Error("Change at least one field before saving.");
      }

      await api(`/admin/campaigns/${campaign.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      actions.refresh();
      actions.notify("Campaign updated.");
    },
  });
}

export function CampaignDetailModal({
  campaignId,
  assetById,
  marketNameById,
  actions,
  onClose,
}: {
  campaignId: string;
  assetById: ReadonlyMap<string, CreativeAsset>;
  marketNameById: ReadonlyMap<string, string>;
  actions: Actions;
  onClose: () => void;
}) {
  const state = useApi<[CampaignDetail]>([`/admin/campaigns/${campaignId}`]);
  const detail = state.data?.[0] ?? null;
  const asset = detail?.creative_asset_id
    ? (assetById.get(detail.creative_asset_id) ?? null)
    : null;

  return (
    <Modal
      onClose={onClose}
      value={{
        title: detail ? `Campaign · ${detail.title}` : "Campaign details",
        body: !detail ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : (
          <div className="stack">
            {asset && (
              <div className="overflow-hidden rounded-lg border border-[var(--line)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={asset.url}
                  alt={asset.name}
                  className="max-h-48 w-full object-cover"
                />
              </div>
            )}

            <dl className="order-facts">
              <dt>Status</dt>
              <dd>
                <span
                  className={
                    "order-pill " + (detail.status === "LIVE" ? "good" : "")
                  }
                >
                  {label(detail.status)}
                </span>{" "}
                <span className="muted text-xs">v{detail.version}</span>
              </dd>
              <dt>Audience & format</dt>
              <dd>
                {detail.audience === "DRIVER" ? "Drivers" : "Customers"} ·{" "}
                {label(detail.format)} ({detail.placement})
                {!isLiveServedCampaign(detail.audience, detail.format) && (
                  <span className="order-pill wait ml-2">Coming soon</span>
                )}
              </dd>
              <dt>Market</dt>
              <dd>
                {marketNameById.get(detail.market_id) ?? detail.market_id}
              </dd>
              <dt>Schedule</dt>
              <dd>
                {detail.start_at && detail.end_at
                  ? `${dateTime(detail.start_at)} → ${dateTime(detail.end_at)}`
                  : "Not scheduled"}
              </dd>
              <dt>Coupon</dt>
              <dd>
                {detail.coupon_code ? (
                  <code className="customers-code">{detail.coupon_code}</code>
                ) : (
                  "—"
                )}
              </dd>
              <dt>Deep link</dt>
              <dd className="break-all">{detail.deep_link || "—"}</dd>
              <dt>Creative asset</dt>
              <dd>
                {asset ? (
                  asset.name
                ) : detail.creative_asset_id ? (
                  <code className="text-xs">{detail.creative_asset_id}</code>
                ) : (
                  "None"
                )}
              </dd>
              {detail.description && (
                <>
                  <dt>Description</dt>
                  <dd>{detail.description}</dd>
                </>
              )}
            </dl>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--muted)]">
                  Impressions
                </div>
                <div className="text-base font-semibold">
                  {number(detail.impressions)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--muted)]">Clicks</div>
                <div className="text-base font-semibold">
                  {number(detail.clicks)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--muted)]">
                  Unique clickers
                </div>
                <div className="text-base font-semibold">
                  {number(detail.unique_clickers)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-2.5">
                <div className="text-[11px] text-[var(--muted)]">
                  Conversions
                </div>
                <div className="text-base font-semibold">
                  {number(detail.conversions)}
                </div>
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">
                Audit history ({detail.history.length})
              </h3>
              {detail.history.length === 0 ? (
                <p className="muted text-xs">No audit actions recorded yet.</p>
              ) : (
                <ol className="safety-log">
                  {detail.history.map((h, i) => (
                    <li key={`${h.created_at}-${i}`}>
                      <time>{dateTime(h.created_at)}</time>
                      <div className="min-w-0 flex-1 space-y-2">
                        <span className="internal">
                          {label(h.action_type)} · admin{" "}
                          {h.admin_user_id.slice(0, 8)}
                        </span>
                        {h.reason && <p>{h.reason}</p>}
                        {(h.before || h.after) && (
                          <JsonDiffView before={h.before} after={h.after} />
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ),
      }}
    />
  );
}
