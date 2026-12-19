"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, RefreshCw, Smartphone, X } from "lucide-react";
import {
  api,
  dateTime,
  RequestError,
  useApi,
  useWorkspace,
  type Actions,
} from "@/lib/cms/client";
import { LoadState } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";

export type AppVersionLocaleMessages = {
  force?: string | null;
  soft?: string | null;
};

export type AppVersionAdmin = {
  id: string;
  app: "customer" | "driver";
  platform: "android" | "ios";
  min_supported_version: string | null;
  min_supported_build: number | null;
  latest_version: string | null;
  latest_build: number | null;
  update_url: string | null;
  messages: Record<string, AppVersionLocaleMessages>;
  updated_at: string;
};

const SEMVER_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const INT_RE = /^\d+$/;
const MAX_BUILD = 2_147_483_647;

function semverTuple(version: string): [number, number, number] {
  const [a, b, c] = version.split(".").map(Number);
  return [a, b, c];
}

function compareSemverBuild(
  vA: string,
  bA: number | null,
  vB: string,
  bB: number | null,
): number {
  const tA = semverTuple(vA);
  const tB = semverTuple(vB);
  for (let i = 0; i < 3; i++) {
    if (tA[i] !== tB[i]) return tA[i] - tB[i];
  }
  return (bA ?? 0) - (bB ?? 0);
}

function appTitle(app: AppVersionAdmin["app"]): string {
  return app === "customer" ? "Customer app" : "Driver & Fleet app";
}

function platformTitle(platform: AppVersionAdmin["platform"]): string {
  return platform === "android" ? "Android" : "iOS";
}

function formatVersionBuild(
  version: string | null,
  build: number | null,
): string {
  if (!version) return "None";
  return build != null ? `${version} (build ${build})` : version;
}

function formatApiError(err: unknown): string {
  if (err instanceof RequestError) {
    const details = err.details;
    if (Array.isArray(details) && details.length > 0) {
      const msgs = details
        .map((d) =>
          d && typeof d === "object" && "msg" in d
            ? String((d as { msg: unknown }).msg)
            : String(d),
        )
        .filter(Boolean);
      if (msgs.length > 0) return `${err.message}: ${msgs.join("; ")}`;
    }
    return err.message;
  }
  return err instanceof Error ? err.message : "Could not update app version.";
}

function AppVersionEditorModal({
  rule,
  actions,
  onClose,
}: {
  rule: AppVersionAdmin;
  actions: Actions;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [minVersion, setMinVersion] = useState(
    rule.min_supported_version ?? "",
  );
  const [minBuild, setMinBuild] = useState(
    rule.min_supported_build != null ? String(rule.min_supported_build) : "",
  );
  const [latestVersion, setLatestVersion] = useState(rule.latest_version ?? "");
  const [latestBuild, setLatestBuild] = useState(
    rule.latest_build != null ? String(rule.latest_build) : "",
  );
  const [updateUrl, setUpdateUrl] = useState(rule.update_url ?? "");
  const [enForce, setEnForce] = useState(rule.messages?.en?.force ?? "");
  const [enSoft, setEnSoft] = useState(rule.messages?.en?.soft ?? "");
  const [hiForce, setHiForce] = useState(rule.messages?.hi?.force ?? "");
  const [hiSoft, setHiSoft] = useState(rule.messages?.hi?.soft ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");

    const minV = minVersion.trim() || null;
    const minBRaw = minBuild.trim();
    const latestV = latestVersion.trim() || null;
    const latestBRaw = latestBuild.trim();
    const url = updateUrl.trim() || null;
    const reasonText = reason.trim();

    if (minV && !SEMVER_RE.test(minV)) {
      setError("Minimum supported version must look like X.Y.Z (e.g. 1.4.2).");
      return;
    }
    if (latestV && !SEMVER_RE.test(latestV)) {
      setError("Latest version must look like X.Y.Z (e.g. 1.5.0).");
      return;
    }

    let minB: number | null = null;
    if (minBRaw) {
      if (!INT_RE.test(minBRaw) || Number(minBRaw) > MAX_BUILD) {
        setError("Minimum build must be a non-negative whole number.");
        return;
      }
      if (!minV) {
        setError(
          "Minimum supported build requires a minimum supported version.",
        );
        return;
      }
      minB = Number(minBRaw);
    }

    let latestB: number | null = null;
    if (latestBRaw) {
      if (!INT_RE.test(latestBRaw) || Number(latestBRaw) > MAX_BUILD) {
        setError("Latest build must be a non-negative whole number.");
        return;
      }
      if (!latestV) {
        setError("Latest build requires a latest version.");
        return;
      }
      latestB = Number(latestBRaw);
    }

    if (
      minV &&
      latestV &&
      compareSemverBuild(minV, minB, latestV, latestB) > 0
    ) {
      setError(
        "Minimum supported version cannot be higher than the latest version.",
      );
      return;
    }

    if (url && (!url.startsWith("https://") || url.length > 500)) {
      setError("Store URL must start with https:// (max 500 characters).");
      return;
    }

    if (reasonText.length < 3 || reasonText.length > 500) {
      setError("Reason must be between 3 and 500 characters.");
      return;
    }

    const messages: Record<string, { force?: string; soft?: string }> = {};
    const enObj: { force?: string; soft?: string } = {};
    if (enForce.trim()) enObj.force = enForce.trim();
    if (enSoft.trim()) enObj.soft = enSoft.trim();
    if (Object.keys(enObj).length > 0) messages.en = enObj;

    const hiObj: { force?: string; soft?: string } = {};
    if (hiForce.trim()) hiObj.force = hiForce.trim();
    if (hiSoft.trim()) hiObj.soft = hiSoft.trim();
    if (Object.keys(hiObj).length > 0) messages.hi = hiObj;

    setBusy(true);
    try {
      await api<AppVersionAdmin>(
        `/admin/app-versions/${encodeURIComponent(rule.app)}/${encodeURIComponent(rule.platform)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            min_supported_version: minV,
            min_supported_build: minB,
            latest_version: latestV,
            latest_build: latestB,
            update_url: url,
            messages,
            reason: reasonText,
          }),
        },
      );
      actions.refresh();
      actions.notify(
        `Updated ${appTitle(rule.app)} (${platformTitle(rule.platform)}) version rule.`,
      );
      onClose();
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={`Edit app version · ${appTitle(rule.app)} (${platformTitle(rule.platform)})`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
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
          Edit {appTitle(rule.app)} · {platformTitle(rule.platform)}
        </h2>
        <button
          type="button"
          className="close"
          aria-label="Close dialog"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <form className="stack" onSubmit={(e) => void handleSubmit(e)}>
        <p className="muted text-xs">
          Replaces the entire rule for this app and platform immediately and
          invalidates the live version-check cache. Leave versions blank to turn
          off update prompts.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium">
              Min supported version (FORCE below)
            </span>
            <input
              type="text"
              placeholder="e.g. 1.4.2"
              value={minVersion}
              disabled={busy}
              onChange={(e) => setMinVersion(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium">Min supported build (optional)</span>
            <input
              type="number"
              min="0"
              step="1"
              placeholder="e.g. 57"
              value={minBuild}
              disabled={busy}
              onChange={(e) => setMinBuild(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium">Latest version (SOFT below)</span>
            <input
              type="text"
              placeholder="e.g. 1.5.0"
              value={latestVersion}
              disabled={busy}
              onChange={(e) => setLatestVersion(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium">Latest build (optional)</span>
            <input
              type="number"
              min="0"
              step="1"
              placeholder="e.g. 64"
              value={latestBuild}
              disabled={busy}
              onChange={(e) => setLatestBuild(e.target.value)}
            />
          </label>
        </div>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium">Store update URL (https://)</span>
          <input
            type="url"
            maxLength={500}
            placeholder={
              rule.platform === "android"
                ? "https://play.google.com/store/apps/details?id=..."
                : "https://apps.apple.com/app/id..."
            }
            value={updateUrl}
            disabled={busy}
            onChange={(e) => setUpdateUrl(e.target.value)}
          />
        </label>

        <fieldset className="space-y-2 rounded-lg border border-[var(--line)] p-3">
          <legend className="px-1 text-xs font-semibold text-[var(--muted)]">
            English messages (en · fallback)
          </legend>
          <label className="flex flex-col gap-1 text-xs">
            <span>Force update message (max 300 chars)</span>
            <textarea
              rows={2}
              maxLength={300}
              placeholder="Please update the app to continue using Ryno."
              value={enForce}
              disabled={busy}
              onChange={(e) => setEnForce(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span>Soft update message (max 300 chars)</span>
            <textarea
              rows={2}
              maxLength={300}
              placeholder="A new version of Ryno is available."
              value={enSoft}
              disabled={busy}
              onChange={(e) => setEnSoft(e.target.value)}
            />
          </label>
        </fieldset>

        <fieldset className="space-y-2 rounded-lg border border-[var(--line)] p-3">
          <legend className="px-1 text-xs font-semibold text-[var(--muted)]">
            Hindi messages (hi · optional)
          </legend>
          <label className="flex flex-col gap-1 text-xs">
            <span>Force update message (Hindi, max 300 chars)</span>
            <textarea
              rows={2}
              maxLength={300}
              placeholder="कृपया जारी रखने के लिए ऐप अपडेट करें।"
              value={hiForce}
              disabled={busy}
              onChange={(e) => setHiForce(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span>Soft update message (Hindi, max 300 chars)</span>
            <textarea
              rows={2}
              maxLength={300}
              placeholder="ऐप का नया वर्ज़न उपलब्ध है।"
              value={hiSoft}
              disabled={busy}
              onChange={(e) => setHiSoft(e.target.value)}
            />
          </label>
        </fieldset>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium">
            Audit reason (required, 3–500 characters)
          </span>
          <input
            type="text"
            required
            maxLength={500}
            placeholder="e.g. Force update after critical payment release v1.5.0"
            value={reason}
            disabled={busy}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>

        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
          <button
            type="button"
            className="dash-button"
            disabled={busy}
            onClick={() => {
              setMinVersion("");
              setMinBuild("");
              setLatestVersion("");
              setLatestBuild("");
            }}
          >
            Clear versions
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="dash-button"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "Saving…" : "Save version rule"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

export function AppVersionsPanel({ actions }: { actions: Actions }) {
  const { activeMarket } = useWorkspace();
  const tz = activeMarket?.timezone || "Asia/Kolkata";
  const [editing, setEditing] = useState<AppVersionAdmin | null>(null);

  const state = useApi<[AppVersionAdmin[]]>(["/admin/app-versions"]);
  const rows = state.data?.[0] ?? null;

  return (
    <>
      <DashCard
        title="App version & force update rules"
        sub="Controls GET /api/v1/app/version-check at app launch. Builds below Min supported are blocked (FORCE); builds below Latest see a dismissible prompt (SOFT)."
        action={
          <button
            type="button"
            className="dash-button"
            onClick={actions.refresh}
          >
            <RefreshCw size={13} aria-hidden="true" /> Refresh
          </button>
        }
      >
        {!rows ? (
          <LoadState error={state.error} retry={actions.refresh} />
        ) : rows.length === 0 ? (
          <p className="dash-empty orders-empty">No app version rules found.</p>
        ) : (
          <div className="orders-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th>App &amp; platform</th>
                  <th>Min supported (FORCE)</th>
                  <th>Latest (SOFT)</th>
                  <th>Store URL</th>
                  <th>Messages</th>
                  <th>Updated</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const langs = Object.entries(r.messages ?? {}).filter(
                    ([, m]) => Boolean(m?.force || m?.soft),
                  );
                  return (
                    <tr key={r.id}>
                      <td>
                        <strong className="inline-flex items-center gap-1.5">
                          <Smartphone size={13} aria-hidden="true" />
                          {appTitle(r.app)}
                        </strong>
                        <small>{platformTitle(r.platform)}</small>
                      </td>
                      <td>
                        {r.min_supported_version ? (
                          <span className="order-pill bad">
                            {formatVersionBuild(
                              r.min_supported_version,
                              r.min_supported_build,
                            )}
                          </span>
                        ) : (
                          <span className="muted">No force update</span>
                        )}
                      </td>
                      <td>
                        {r.latest_version ? (
                          <span className="order-pill live">
                            {formatVersionBuild(
                              r.latest_version,
                              r.latest_build,
                            )}
                          </span>
                        ) : (
                          <span className="muted">Not set</span>
                        )}
                      </td>
                      <td>
                        {r.update_url && r.update_url.startsWith("https://") ? (
                          <a
                            href={r.update_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs underline decoration-dotted"
                          >
                            Store link{" "}
                            <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        {langs.length === 0 ? (
                          <span className="muted">Default / none</span>
                        ) : (
                          <div className="space-y-0.5 text-xs">
                            {langs.map(([code, m]) => (
                              <div key={code}>
                                <strong className="uppercase">{code}:</strong>{" "}
                                {[
                                  m.force ? `Force: ${m.force}` : null,
                                  m.soft ? `Soft: ${m.soft}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="orders-date">
                        {dateTime(r.updated_at, tz)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() => setEditing(r)}
                        >
                          Edit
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

      {editing && (
        <AppVersionEditorModal
          key={`${editing.app}:${editing.platform}:${editing.updated_at}`}
          rule={editing}
          actions={actions}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
