import type { Page } from "@playwright/test";

export const ALL_PERMISSIONS = [
  "kyc.review",
  "drivers.manage",
  "vehicles.manage",
  "orders.manage",
  "dispatch.manage",
  "payments.read",
  "payments.refund",
  "payments.manage",
  "pricing.manage",
  "support.manage",
  "audit.read",
  "payouts.manage",
  "alerts.manage",
  "workspace.read",
  "analytics.read",
  "customers.manage",
  "customers.review",
  "partners.manage",
  "reports.read",
  "data.import",
  "data.export",
  "marketing.manage",
  "safety.manage",
  "app_versions.manage",
  "staff.manage",
] as const;

export function mockWorkspacePayload(
  overrides: Partial<{
    name: string;
    email: string;
    roles: string[];
    permissions: readonly string[];
    server_time: string;
    markets: {
      id: string;
      code: string;
      name: string;
      state: string;
      timezone: string;
      currency: string;
      is_active: boolean;
    }[];
  }> = {},
) {
  const markets = overrides.markets ?? [
    {
      id: "mkt-blr",
      code: "BLR",
      name: "Bengaluru",
      state: "Karnataka",
      timezone: "Asia/Kolkata",
      currency: "INR",
      is_active: true,
    },
  ];
  return {
    user: {
      id: "admin-1",
      name: overrides.name ?? "Test Admin",
      email: overrides.email ?? "admin@ryno.in",
    },
    roles: overrides.roles ?? ["ADMIN_SUPER"],
    permissions: [...(overrides.permissions ?? ALL_PERMISSIONS)],
    markets,
    selected_market_id: markets[0]?.id ?? null,
    server_time: overrides.server_time ?? "2026-11-03T00:00:00Z",
  };
}

/**
 * Mocks the HttpOnly BFF session endpoints so Playwright tests stay signed in across page
 * loads and reloads without storing any tokens in `localStorage`.
 */
export async function mockSignedInSession(
  page: Page,
  token = "test-token",
): Promise<void> {
  await page.route("**/api/auth/refresh", async (route) => {
    await route.fulfill({ json: { access_token: token } });
  });
  await page.route("**/api/auth/logout", async (route) => {
    await route.fulfill({ status: 204, body: "" });
  });
}

/** Mocks `/api/auth/refresh` as unauthenticated so signed-out flows show LoginGate immediately. */
export async function mockSignedOutSession(page: Page): Promise<void> {
  await page.route("**/api/auth/refresh", async (route) => {
    await route.fulfill({
      status: 401,
      json: { code: "NO_SESSION", message: "No active session." },
    });
  });
}
