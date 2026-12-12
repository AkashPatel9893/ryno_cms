"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Menu, X } from "lucide-react";
import { m } from "motion/react";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AccessDenied,
  WorkspaceProvider,
  api,
  dateTime,
  ensureAdminToken,
  logoutAdmin,
  useApi,
  type Actions,
  type Dialog,
  type OpsAlertList,
  type WorkspaceContext,
} from "@/lib/cms/client";
import { PeriodControl } from "@/components/cms/period-control";
import { AccountMenu } from "@/components/cms/account-menu";
import { AlertsPopover } from "@/components/cms/alerts-popover";
import { BackendHealth } from "@/components/cms/backend-health";
import { CommandSearch } from "@/components/cms/command-search";
import { MarketSwitcher } from "@/components/cms/market-switcher";
import { Modal } from "@/components/cms/modal";
import { Sidebar } from "@/components/cms/sidebar";
import {
  descriptions,
  firstAllowedSlug,
  navItems,
  type Section,
} from "@/components/cms/navigation";
import { reportingPeriods } from "@/lib/cms/reporting-periods";
import { useAppDispatch, useAppSelector } from "@/lib/store/hooks";
import {
  initializeReportingPeriod,
  initializeSelectedMarket,
  readStoredMarketId,
  setMobileNavigationOpen,
  setReportingPeriod,
  setSelectedMarketId,
} from "@/lib/store/workspace-slice";
import { setSignedIn } from "@/lib/store/session-slice";
import { RecordDetail } from "@/components/cms/ui";
import { Spinner } from "@/components/ui/spinner";
import { useSupportLive } from "@/features/support/live";
import { PageSkeleton } from "@/components/cms/loading-state";
import { openChangePasswordDialog } from "@/features/auth/components/change-password-dialog";

/**
 * Each screen is its own chunk, loaded when it is opened, so the first page does not download
 * every screen (and the map library) up front.
 */
const loading = () => <ScreenLoading />;
const LoginGate = dynamic(
  () =>
    import("@/features/auth/components/login-gate").then((m) => m.LoginGate),
  { loading },
);
const DashboardScreen = dynamic(
  () =>
    import("@/features/dashboard/components/dashboard-screen").then(
      (m) => m.DashboardScreen,
    ),
  { loading },
);
const OrdersScreen = dynamic(
  () =>
    import("@/features/orders/components/orders-screen").then(
      (m) => m.OrdersScreen,
    ),
  { loading },
);
const AlertsScreen = dynamic(
  () =>
    import("@/features/alerts/components/alerts-screen").then(
      (m) => m.AlertsScreen,
    ),
  { loading },
);
const AuditScreen = dynamic(
  () =>
    import("@/features/audit/components/audit-screen").then(
      (m) => m.AuditScreen,
    ),
  { loading },
);
const CustomersScreen = dynamic(
  () =>
    import("@/features/customers/components/customers-screen").then(
      (m) => m.CustomersScreen,
    ),
  { loading },
);
const DriversScreen = dynamic(
  () =>
    import("@/features/partners/components/drivers-screen").then(
      (m) => m.DriversScreen,
    ),
  { loading },
);
const SafetyScreen = dynamic(
  () =>
    import("@/features/safety/components/safety-screen").then(
      (m) => m.SafetyScreen,
    ),
  { loading },
);
const LiveMapScreen = dynamic(
  () =>
    import("@/features/live-map/components/live-map-screen").then(
      (m) => m.LiveMapScreen,
    ),
  { loading },
);
const PricingScreen = dynamic(
  () =>
    import("@/features/pricing/components/pricing-screen").then(
      (m) => m.PricingScreen,
    ),
  { loading },
);
const ZonesScreen = dynamic(
  () =>
    import("@/features/zones/components/zones-screen").then(
      (m) => m.ZonesScreen,
    ),
  { loading },
);
const StaffScreen = dynamic(
  () =>
    import("@/features/staff/components/staff-screen").then(
      (m) => m.StaffScreen,
    ),
  { loading },
);
const PaymentsReportsScreen = dynamic(
  () =>
    import("@/features/payments/components/payments-reports-screen").then(
      (m) => m.PaymentsReportsScreen,
    ),
  { loading },
);
const DriverVerificationScreen = dynamic(
  () =>
    import("@/features/partners/components/driver-verification-screen").then(
      (m) => m.DriverVerificationScreen,
    ),
  { loading },
);
const AnalyticsScreen = dynamic(
  () =>
    import("@/features/analytics/components/analytics-screen").then(
      (m) => m.AnalyticsScreen,
    ),
  { loading },
);
const MarketingScreen = dynamic(
  () =>
    import("@/features/marketing/components/marketing-screen").then(
      (m) => m.MarketingScreen,
    ),
  { loading },
);
const DataScreen = dynamic(
  () =>
    import("@/features/data/components/data-screen").then((m) => m.DataScreen),
  { loading },
);
const SupportScreen = dynamic(
  () =>
    import("@/features/support/components/support-screen").then(
      (m) => m.SupportScreen,
    ),
  { loading },
);
const IncentivesScreen = dynamic(
  () =>
    import("@/features/incentives/components/incentives-screen").then(
      (m) => m.IncentivesScreen,
    ),
  { loading },
);
const SettingsScreen = dynamic(
  () =>
    import("@/features/settings/components/settings-screen").then(
      (m) => m.SettingsScreen,
    ),
  { loading },
);

export default function Workspace({
  section = "Dashboard",
  verificationDriverId,
}: {
  section?: Section;
  verificationDriverId?: string;
}) {
  const router = useRouter();
  const currentNav = navItems.find((item) => item.section === section);
  const sectionLabel = currentNav?.label ?? section;
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const {
    mobileNavigationOpen: mobile,
    period,
    selectedMarketId,
  } = useAppSelector((state) => state.workspace);
  const { signedIn, checked: sessionChecked } = useAppSelector(
    (state) => state.session,
  );
  const [toast, setToast] = useState("");
  const [signInNotice, setSignInNotice] = useState("");
  const setMobile = (open: boolean) => dispatch(setMobileNavigationOpen(open));
  const [periods, setPeriods] = useState<ReturnType<typeof reportingPeriods>>(
    [],
  );

  // Read the clock after mount: the current date is not stable across prerender.
  useEffect(() => {
    const next = reportingPeriods();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPeriods(next);
    const monthToDate = next.find((item) => item.id === "month-to-date")!;
    dispatch(
      initializeReportingPeriod({ from: monthToDate.from, to: monthToDate.to }),
    );
    const storedMarket = readStoredMarketId();
    if (storedMarket) dispatch(initializeSelectedMarket(storedMarket));
    if (sessionChecked) return;
    let active = true;
    void ensureAdminToken()
      .then((token) => {
        if (active) dispatch(setSignedIn(Boolean(token)));
      })
      .catch(() => {
        if (active) dispatch(setSignedIn(false));
      });
    return () => {
      active = false;
    };
  }, [dispatch, sessionChecked]);

  const [dialog, setDialog] = useState<(Dialog & { id: number }) | null>(null);
  const context = useApi<[WorkspaceContext]>(["/admin/workspace"], signedIn);
  const workspaceData = context.data?.[0] ?? null;
  const permSet = new Set(workspaceData?.permissions ?? []);
  const can = (perm: string) =>
    permSet.has(perm as WorkspaceContext["permissions"][number]);
  const canAny = (...perms: WorkspaceContext["permissions"][number][]) =>
    perms.length === 0 || perms.some((p) => permSet.has(p));

  const canAlerts = Boolean(workspaceData) && can("alerts.manage");
  const canSupport = Boolean(workspaceData) && can("support.manage");

  // Hydrate default market once `/admin/workspace` resolves.
  useEffect(() => {
    if (!workspaceData?.markets?.length) return;
    const validSelected =
      selectedMarketId &&
      workspaceData.markets.some((m) => m.id === selectedMarketId);
    if (!validSelected) {
      const fallback =
        workspaceData.selected_market_id ??
        workspaceData.markets.find((m) => m.is_active)?.id ??
        workspaceData.markets[0].id;
      dispatch(setSelectedMarketId(fallback));
    }
  }, [workspaceData, selectedMarketId, dispatch]);

  // If user landed on `/` (Dashboard) without `analytics.read`, redirect to their first allowed screen.
  const sectionAllowed =
    !workspaceData ||
    !currentNav?.requiredPerms.length ||
    canAny(...currentNav.requiredPerms);

  useEffect(() => {
    if (
      signedIn &&
      workspaceData &&
      section === "Dashboard" &&
      !sectionAllowed
    ) {
      router.replace(firstAllowedSlug(canAny));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, workspaceData, section, sectionAllowed]);

  // Poll only OPEN operational alerts (60s) when the admin has `alerts.manage`.
  // Matches `nav-counts.ts` so TanStack Query deduplicates the request.
  const alerts = useApi<[OpsAlertList]>(
    ["/admin/alerts?status=OPEN&limit=50"],
    signedIn && canAlerts,
    60_000,
  );
  // Gate Support WebSockets strictly on `support.manage` so non-support roles never trigger 4401 storms.
  useSupportLive(signedIn && canSupport);

  const currentUser = workspaceData?.user ?? null;
  const activeMarket =
    workspaceData?.markets.find((m) => m.id === selectedMarketId) ??
    workspaceData?.markets.find(
      (m) => m.id === workspaceData.selected_market_id,
    ) ??
    workspaceData?.markets.find((m) => m.is_active) ??
    workspaceData?.markets[0] ??
    null;

  function notify(message: string) {
    setToast(message);
    setTimeout(() => setToast(""), 5000);
  }
  function openDialog(value: Dialog) {
    setDialog({ ...value, id: Date.now() });
  }
  const actions: Actions = {
    notify,
    dialog: openDialog,
    refresh: () => {
      void queryClient.invalidateQueries({ queryKey: ["cms"] });
    },
    inspect: (title, path) => {
      const id = Date.now();
      setDialog({
        id,
        title,
        body: (
          <p className="muted flex items-center gap-2" role="status">
            <Spinner /> Loading record…
          </p>
        ),
      });
      api(path)
        .then((record) =>
          setDialog((current) =>
            current?.id === id
              ? { ...current, body: <RecordDetail record={record} /> }
              : current,
          ),
        )
        .catch((error) =>
          setDialog((current) =>
            current?.id === id
              ? {
                  ...current,
                  body: (
                    <p className="inline-error" role="alert">
                      {error instanceof Error
                        ? error.message
                        : "Could not load record"}
                    </p>
                  ),
                }
              : current,
          ),
        );
    },
  };

  useEffect(() => {
    const handleUnauthorized = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: string } | null>).detail
        ?.reason;
      setSignInNotice(
        reason === "PASSWORD_CHANGE_REQUIRED"
          ? "Your password was reset. Sign in with the temporary password to set a new one."
          : "",
      );
      dispatch(setSignedIn(false));
      dispatch(setMobileNavigationOpen(false));
      setDialog(null);
    };
    window.addEventListener("ryno:admin_unauthorized", handleUnauthorized);
    return () =>
      window.removeEventListener("ryno:admin_unauthorized", handleUnauthorized);
  }, [dispatch]);

  const marketKey = activeMarket?.id ?? "all";
  const screen =
    !period || !signedIn ? null : !workspaceData && context.loading ? (
      <ScreenLoading />
    ) : !sectionAllowed ? (
      <AccessDenied
        sectionLabel={sectionLabel}
        requiredPerms={currentNav?.requiredPerms}
      />
    ) : section === "Dashboard" ? (
      <DashboardScreen key={"dash-" + marketKey} {...{ period, actions }} />
    ) : section === "Orders" ? (
      <OrdersScreen
        key={"orders-" + marketKey + period.from + period.to}
        {...{ period, actions }}
      />
    ) : section === "Alerts" ? (
      <AlertsScreen {...{ period, actions }} />
    ) : section === "Audit" ? (
      <AuditScreen
        key={"audit-" + period.from + period.to}
        {...{ period, actions }}
      />
    ) : section === "Marketing" ? (
      <MarketingScreen key={"mkt-" + marketKey} {...{ period, actions }} />
    ) : section === "Partners" && verificationDriverId ? (
      <DriverVerificationScreen
        driverId={verificationDriverId}
        actions={actions}
      />
    ) : section === "Partners" ? (
      <DriversScreen
        key={"drv-" + marketKey + period.from + period.to}
        {...{ period, actions }}
      />
    ) : section === "Customers" ? (
      <CustomersScreen
        key={"cust-" + marketKey + period.from + period.to}
        {...{ period, actions }}
      />
    ) : section === "Zones" ? (
      <ZonesScreen key={"zones-" + marketKey} {...{ period, actions }} />
    ) : section === "Analytics" ? (
      <AnalyticsScreen key={"an-" + marketKey} {...{ period, actions }} />
    ) : section === "Data" ? (
      <DataScreen key={"data-" + marketKey} {...{ period, actions }} />
    ) : section === "Payments" ? (
      <PaymentsReportsScreen
        key={"payments-" + marketKey + period.from + period.to}
        {...{ period, actions }}
      />
    ) : section === "Staff" ? (
      <StaffScreen {...{ period, actions }} />
    ) : section === "Pricing" ? (
      <PricingScreen key={"pricing-" + marketKey} {...{ period, actions }} />
    ) : section === "Live map" ? (
      <LiveMapScreen key={"map-" + marketKey} {...{ period, actions }} />
    ) : section === "Safety" ? (
      <SafetyScreen {...{ period, actions }} />
    ) : section === "Support" ? (
      <SupportScreen {...{ period, actions }} />
    ) : section === "Incentives" ? (
      <IncentivesScreen key={"inc-" + marketKey} {...{ period, actions }} />
    ) : section === "Settings" ? (
      <SettingsScreen key={"set-" + marketKey} {...{ period, actions }} />
    ) : null;

  if (!sessionChecked) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-[var(--canvas)] px-6"
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <Spinner className="h-6 w-6" />
          </span>
          <span className="text-sm font-medium text-[var(--muted)]">
            Checking your session…
          </span>
        </div>
      </div>
    );
  }
  if (!signedIn) {
    return (
      <LoginGate
        notice={signInNotice}
        onSignedIn={() => {
          setSignInNotice("");
          dispatch(setSignedIn(true));
          actions.refresh();
          setToast("Signed in successfully.");
          setTimeout(() => setToast(""), 5000);
        }}
      />
    );
  }

  const marketTz = activeMarket?.timezone || "Asia/Kolkata";
  const showPeriodControl =
    !verificationDriverId && (currentNav?.usesPeriod ?? true);

  return (
    <WorkspaceProvider
      data={workspaceData}
      loading={context.loading}
      error={context.error}
      selectedMarketId={selectedMarketId}
      setMarketId={(id) => dispatch(setSelectedMarketId(id))}
    >
      <div className="workspace">
        {mobile && (
          <button
            className="mobile-scrim"
            aria-label="Close navigation"
            onClick={() => setMobile(false)}
          />
        )}
        <Sidebar {...{ mobile, setMobile, section }} />
        <div className="main-shell">
          <header>
            <div className="breadcrumb">
              <button
                className="mobile-toggle"
                aria-label="Toggle navigation"
                aria-expanded={mobile}
                onClick={() => setMobile(!mobile)}
              >
                <Menu size={20} aria-hidden="true" />
              </button>
              <span>Workspace</span>
              <span>/</span>
              <strong>{sectionLabel}</strong>
            </div>
            <div className="header-right">
              <MarketSwitcher />
              <CommandSearch />
              <span className="updated">
                Server ·{" "}
                {workspaceData
                  ? dateTime(workspaceData.server_time, marketTz)
                  : "Connecting…"}
              </span>
              <BackendHealth />
              {canAlerts && (
                <AlertsPopover
                  alerts={alerts.data?.[0] ?? null}
                  loading={alerts.loading}
                  error={alerts.error}
                  onRefresh={actions.refresh}
                />
              )}
              <AccountMenu
                user={currentUser}
                roles={workspaceData?.roles}
                onChangePassword={() => openChangePasswordDialog(actions)}
                onSignOut={async (allSessions = false) => {
                  await logoutAdmin(allSessions);
                  dispatch(setSignedIn(false));
                  dispatch(setMobileNavigationOpen(false));
                  setDialog(null);
                  notify(
                    allSessions ? "Signed out of all devices." : "Signed out.",
                  );
                }}
              />
            </div>
          </header>
          <main>
            <div className="page-heading">
              <div>
                <h1>
                  {verificationDriverId ? "Rider verification" : sectionLabel}
                </h1>
                <p>
                  {verificationDriverId
                    ? "Review documents, Easebuzz KYC lookups and onboarding details."
                    : descriptions[section]}
                </p>
              </div>
              {showPeriodControl && (
                <PeriodControl
                  period={period}
                  periods={periods}
                  onChange={(value) => dispatch(setReportingPeriod(value))}
                />
              )}
            </div>
            {context.error && (
              <div className="notice" role="alert">
                Backend unavailable: {context.error}
                <button
                  className="text-button"
                  onClick={actions.refresh}
                  style={{ marginLeft: "12px" }}
                >
                  Retry
                </button>
              </div>
            )}
            <m.div
              key={section}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              {screen}
            </m.div>
            <footer>
              <span>
                {activeMarket
                  ? `${activeMarket.name} · ${activeMarket.currency}`
                  : "All markets · INR"}{" "}
                ·{" "}
                {workspaceData
                  ? `Live · ${dateTime(workspaceData.server_time, marketTz)}`
                  : "Connecting to backend…"}
              </span>
              <span>ryno / built for the last mile</span>
            </footer>
          </main>
        </div>
        {toast && (
          <div className="toast" role="status">
            <Check size={17} aria-hidden="true" />
            {toast}
            <button
              aria-label="Dismiss notification"
              onClick={() => setToast("")}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        {dialog && (
          <Modal
            key={dialog.id}
            value={dialog}
            onClose={() => setDialog(null)}
          />
        )}
      </div>
    </WorkspaceProvider>
  );
}

function ScreenLoading() {
  return <PageSkeleton />;
}
