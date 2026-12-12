import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

test.beforeEach(async ({ page }) => {
  await mockSignedInSession(page);
});

test("marketing shows actual campaign data without invented previews or reward totals", async ({
  page,
}) => {
  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({
        json: mockWorkspacePayload({ name: "Admin" }),
      });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/marketing/summary"))
      return route.fulfill({
        json: {
          as_of: "2026-11-03T00:00:00Z",
          data: {
            live_campaigns: 0,
            impressions: 0,
            clicks: 0,
            conversions: 0,
            coupon_redemptions: 0,
          },
        },
      });
    if (path.endsWith("/coupons") || path.endsWith("/vehicle-types"))
      return route.fulfill({ json: [] });
    if (path.endsWith("/coupons/usage"))
      return route.fulfill({ json: { items: [] } });
    return route.fulfill({
      json: {
        items: [],
        total_count: 0,
        next_cursor: null,
        as_of: "2026-11-03T00:00:00Z",
      },
    });
  });
  await page.goto("/marketing");
  await page.getByRole("tab", { name: "Campaigns" }).click();
  await expect(
    page.getByRole("heading", { name: "Campaigns & home banners" }),
  ).toBeVisible();
  await expect(page.getByText("Big plans.")).toHaveCount(0);
  await expect(page.getByText("Rewards credited")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Rider incentives" })).toHaveCount(
    0,
  );
});

test("support status filters use the API and do not invent a hotline or totals", async ({
  page,
}) => {
  const paths: string[] = [];
  await page.route("**/api/v1/admin/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/workspace"))
      return route.fulfill({
        json: mockWorkspacePayload({ name: "Admin" }),
      });
    if (url.pathname.endsWith("/alerts"))
      return route.fulfill({ json: { items: [] } });
    if (url.pathname.endsWith("/support/inbox")) {
      paths.push(url.search);
      return route.fulfill({
        json: {
          items: [],
          next_cursor: null,
          total_count: 0,
          as_of: "2026-11-03T00:00:00Z",
          status_counts: {},
        },
      });
    }
    if (url.pathname.endsWith("/support/chats/queue"))
      return route.fulfill({ json: [] });
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/support");
  await expect(page.getByRole("tab", { name: "Ticket inbox" })).toBeVisible();
  await expect(page.getByText("Total support tickets")).toHaveCount(0);
  await expect(page.getByText("+91 1800 120 120")).toHaveCount(0);
  await page
    .getByRole("group", { name: "Status" })
    .getByRole("button", { name: /^Open\b/ })
    .click();
  await expect
    .poll(() => paths.some((path) => path.includes("status=OPEN")))
    .toBe(true);
});
