"use client";

import { useState } from "react";
import {
  AccessDenied,
  dateTime,
  label,
  useApi,
  useWorkspace,
} from "@/lib/cms/client";
import { LoadState, Tabs } from "@/components/cms/ui";
import { DashCard } from "@/components/cms/ops-ui";
import type { ScreenProps } from "@/components/cms/screen-utils";
import { AppVersionsPanel } from "./app-versions-panel";
import { CheckoutPaymentsPanel } from "./checkout-payments-panel";
import {
  displayRowsForSetting,
  openResetSettingDialog,
  SettingEditorModal,
  type SettingItem,
} from "./setting-editor-modal";

const sourceText: Record<SettingItem["source"], string> = {
  MARKET: "Set for this market",
  GLOBAL: "Set for all markets",
  DEFAULT: "Built-in default",
};

type SettingsTabKey = "rules" | "payments" | "app_versions";

export function SettingsScreen({ actions }: ScreenProps) {
  const { loaded, markets, activeMarket, can, canAny } = useWorkspace();
  const canRules = canAny("payouts.manage", "marketing.manage");
  const canPayments = can("payments.manage");
  const canAppVersions = can("app_versions.manage");
  const timeZone = activeMarket?.timezone || "Asia/Kolkata";

  const availableTabs: { key: SettingsTabKey; label: string }[] = [
    ...(canRules ? [{ key: "rules" as const, label: "Business rules" }] : []),
    ...(canPayments
      ? [{ key: "payments" as const, label: "Checkout payments" }]
      : []),
    ...(canAppVersions
      ? [{ key: "app_versions" as const, label: "App versions" }]
      : []),
  ];

  const [tab, setTab] = useState<number>(0);
  const [scope, setScope] = useState<string>(() => activeMarket?.id ?? "");
  const [editing, setEditing] = useState<SettingItem | null>(null);

  const selectedMarket = scope
    ? (markets.find((m) => m.id === scope) ?? null)
    : null;
  const scopeName = selectedMarket
    ? `${selectedMarket.name} (${selectedMarket.code})`
    : "All markets (Global)";

  const safeTabIndex = Math.min(tab, Math.max(0, availableTabs.length - 1));
  const activeTabKey: SettingsTabKey | null =
    availableTabs[safeTabIndex]?.key ?? null;

  const showRulesTab = activeTabKey === "rules";
  const showPaymentsTab = activeTabKey === "payments";
  const showAppVersionsTab = activeTabKey === "app_versions";

  const rulesState = useApi<[SettingItem[]]>(
    [
      `/admin/settings${scope ? `?market_id=${encodeURIComponent(scope)}` : ""}`,
    ],
    loaded && canRules && showRulesTab,
  );

  if (loaded && !canRules && !canPayments && !canAppVersions) {
    return (
      <AccessDenied
        sectionLabel="Business rules, checkout payments & app versions"
        requiredPerms={[
          "payouts.manage",
          "marketing.manage",
          "payments.manage",
          "app_versions.manage",
        ]}
      />
    );
  }

  // A reset only applies when this exact scope owns its own override row.
  const ownHere = (s: SettingItem) =>
    s.source === (scope ? "MARKET" : "GLOBAL");

  return (
    <div className="orders">
      {availableTabs.length > 1 && (
        <Tabs
          items={availableTabs.map((t) => t.label)}
          value={safeTabIndex}
          onChange={setTab}
        />
      )}

      {showRulesTab && (
        <DashCard
          title="Business rules"
          sub="A market's own value wins, then All markets (Global), then the built-in default. Only rules your role may change are listed."
          action={
            <select
              aria-label="Market scope"
              className="zones-select"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="">All markets (Global)</option>
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.code})
                  {m.id === activeMarket?.id ? " · active" : ""}
                </option>
              ))}
            </select>
          }
        >
          {!rulesState.data ? (
            <LoadState error={rulesState.error} retry={actions.refresh} />
          ) : rulesState.data[0].length === 0 ? (
            <p className="dash-empty orders-empty">
              Your role can&apos;t change any business rules at this scope.
            </p>
          ) : (
            <div className="settings-list">
              {rulesState.data[0].map((s) => (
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
                        onClick={() => setEditing(s)}
                      >
                        Change
                      </button>
                      {ownHere(s) && (
                        <button
                          type="button"
                          className="dash-button"
                          onClick={() =>
                            openResetSettingDialog(actions, s, scope, scopeName)
                          }
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <dl className="settings-values">
                    {displayRowsForSetting(s).map((row) => (
                      <div key={row.key}>
                        <dt>{row.label}</dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {s.updated_at && ownHere(s) && (
                    <small className="muted">
                      Last changed {dateTime(s.updated_at, timeZone)}
                      {s.version != null ? ` · v${s.version}` : ""}
                    </small>
                  )}
                </section>
              ))}
            </div>
          )}
        </DashCard>
      )}

      {showPaymentsTab && <CheckoutPaymentsPanel actions={actions} />}

      {showAppVersionsTab && <AppVersionsPanel actions={actions} />}

      {editing && (
        <SettingEditorModal
          key={`${editing.key}-${scope}-${editing.version ?? "none"}`}
          setting={editing}
          scope={scope}
          scopeName={scopeName}
          actions={actions}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
