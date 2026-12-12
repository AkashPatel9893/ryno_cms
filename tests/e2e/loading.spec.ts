import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

test("shows a loading indicator until screen data responds", async ({
  page,
}) => {
  await mockSignedInSession(page);
  let finishRequest!: () => void;
  const waitForResponse = new Promise<void>((resolve) => {
    finishRequest = resolve;
  });
  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({
        json: mockWorkspacePayload({
          name: "Test Admin",
          server_time: "2026-01-01T00:00:00Z",
        }),
      });
    if (
      path.endsWith("/alerts") ||
      path.endsWith("/web-enquiries") ||
      path.endsWith("/live/drivers") ||
      path.endsWith("/order-register") ||
      path.endsWith("/documents/expiring")
    )
      return route.fulfill({
        json: {
          items: [],
          count: 0,
          truncated: false,
          total_count: 0,
          next_cursor: null,
        },
      });
    if (
      path.endsWith("/onboarding/pending") ||
      path.endsWith("/verifications/pending") ||
      path.endsWith("/zones")
    )
      return route.fulfill({ json: [] });
    if (path.endsWith("/analytics/cancellations"))
      return route.fulfill({
        json: {
          data: { total: 0, cancellation_rate_percent: null, items: [] },
        },
      });
    if (path.endsWith("/analytics/zone-sla"))
      return route.fulfill({ json: { data: { items: [] } } });
    if (path.endsWith("/dashboard")) {
      await waitForResponse;
      return route.fulfill({
        status: 503,
        json: { message: "Data unavailable" },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/");
  await expect(
    page.getByRole("status", { name: "Loading" }).first(),
  ).toBeVisible();
  finishRequest();
  await expect(page.getByText(/Data unavailable/)).toBeVisible();
});
