"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { ShieldAlert } from "lucide-react";
import { displayNameOf } from "@/lib/cms/format";
import type {
  AuthUser,
  PermCode,
  WorkspaceContext as WorkspacePayload,
  WorkspaceMarket,
} from "@/lib/cms/types";

export type WorkspaceCtxValue = {
  user: AuthUser | null;
  displayName: string;
  roles: string[];
  permissions: ReadonlySet<PermCode>;
  /** True once `/admin/workspace` has resolved (or if signed out). */
  loaded: boolean;
  loading: boolean;
  error: string | null;
  markets: WorkspaceMarket[];
  activeMarket: WorkspaceMarket | null;
  selectedMarketId: string | null;
  setMarketId: (marketId: string | null) => void;
  serverTime: string | null;
  can: (perm: PermCode) => boolean;
  canAny: (...perms: PermCode[]) => boolean;
  canAll: (...perms: PermCode[]) => boolean;
};

const EMPTY_PERMS: ReadonlySet<PermCode> = new Set();

const WorkspaceReactContext = createContext<WorkspaceCtxValue>({
  user: null,
  displayName: "Admin account",
  roles: [],
  permissions: EMPTY_PERMS,
  loaded: false,
  loading: false,
  error: null,
  markets: [],
  activeMarket: null,
  selectedMarketId: null,
  setMarketId: () => {},
  serverTime: null,
  can: () => false,
  canAny: () => false,
  canAll: () => false,
});

export function WorkspaceProvider({
  data,
  loading,
  error,
  selectedMarketId,
  setMarketId,
  children,
}: {
  data: WorkspacePayload | null;
  loading: boolean;
  error: string | null;
  selectedMarketId: string | null;
  setMarketId: (marketId: string | null) => void;
  children: ReactNode;
}) {
  const permissions = useMemo<ReadonlySet<PermCode>>(
    () => new Set(data?.permissions ?? []),
    [data?.permissions],
  );
  const markets = useMemo<WorkspaceMarket[]>(
    () => data?.markets ?? [],
    [data?.markets],
  );
  const defaultMarketId = data?.selected_market_id ?? null;
  const activeMarket = useMemo<WorkspaceMarket | null>(() => {
    if (!markets.length) return null;
    if (selectedMarketId) {
      const exact = markets.find((m) => m.id === selectedMarketId);
      if (exact) return exact;
    }
    if (defaultMarketId) {
      const backendDefault = markets.find((m) => m.id === defaultMarketId);
      if (backendDefault) return backendDefault;
    }
    return markets.find((m) => m.is_active) ?? markets[0] ?? null;
  }, [markets, selectedMarketId, defaultMarketId]);

  const can = useCallback(
    (perm: PermCode) => permissions.has(perm),
    [permissions],
  );
  const canAny = useCallback(
    (...perms: PermCode[]) =>
      perms.length === 0 || perms.some((p) => permissions.has(p)),
    [permissions],
  );
  const canAll = useCallback(
    (...perms: PermCode[]) => perms.every((p) => permissions.has(p)),
    [permissions],
  );

  const value = useMemo<WorkspaceCtxValue>(
    () => ({
      user: data?.user ?? null,
      displayName: displayNameOf(data?.user),
      roles: data?.roles ?? [],
      permissions,
      loaded: Boolean(data),
      loading,
      error,
      markets,
      activeMarket,
      selectedMarketId: activeMarket?.id ?? selectedMarketId,
      setMarketId,
      serverTime: data?.server_time ?? null,
      can,
      canAny,
      canAll,
    }),
    [
      data,
      permissions,
      loading,
      error,
      markets,
      activeMarket,
      selectedMarketId,
      setMarketId,
      can,
      canAny,
      canAll,
    ],
  );

  return (
    <WorkspaceReactContext.Provider value={value}>
      {children}
    </WorkspaceReactContext.Provider>
  );
}

export function useWorkspace(): WorkspaceCtxValue {
  return useContext(WorkspaceReactContext);
}

export function AccessDenied({
  sectionLabel,
  requiredPerms,
}: {
  sectionLabel: string;
  requiredPerms?: PermCode[];
}) {
  return (
    <div className="panel" role="alert">
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--muted)]">
          <ShieldAlert size={20} aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-base font-semibold">
            You don’t have access to {sectionLabel}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Ask a super admin to update your role permissions if you need this
            screen.
          </p>
          {requiredPerms && requiredPerms.length > 0 && (
            <p className="mt-2 text-xs text-[var(--muted)]">
              Required permission: <code>{requiredPerms.join(" or ")}</code>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function PermissionGate({
  anyOf,
  allOf,
  fallback = null,
  children,
}: {
  anyOf?: PermCode[];
  allOf?: PermCode[];
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const { loaded, canAny, canAll } = useWorkspace();
  if (!loaded) return null;
  if (anyOf && !canAny(...anyOf)) return <>{fallback}</>;
  if (allOf && !canAll(...allOf)) return <>{fallback}</>;
  return <>{children}</>;
}
