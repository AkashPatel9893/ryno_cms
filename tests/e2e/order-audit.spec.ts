import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

test("loads admin actions feed and filters by entity type", async ({
  page,
}) => {
  const orderId = "1539f074-1234-4567-89ab-123456789abc";
  const queries: string[] = [];
  await mockSignedInSession(page);
  await page.route("**/api/v1/admin/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/workspace"))
      return route.fulfill({
        json: mockWorkspacePayload({ name: "Admin" }),
      });
    if (url.pathname.endsWith("/alerts"))
      return route.fulfill({ json: { items: [] } });
    if (url.pathname.endsWith("/order-register/summary"))
      return route.fulfill({
        json: {
          total_count: 0,
          counts_by_group: {},
          cancellation_rate_percent: null,
        },
      });
    if (url.pathname.endsWith("/order-register"))
      return route.fulfill({
        json: { items: [], total_count: 0, next_cursor: null },
      });
    if (url.pathname.endsWith("/admin-actions/feed")) {
      queries.push(url.search);
      return route.fulfill({
        json: {
          items: [
            {
              id: "action-1",
              entity_type: "order",
              entity_id: orderId,
              admin_user_id: "admin-id",
              admin_name: "Admin",
              action_type: "ORDER_CANCELLED",
              reason: "Requested",
              before_state: { status: "CONFIRMED" },
              after_state: { status: "CANCELLED" },
              created_at: "2026-11-03T00:00:00Z",
            },
          ],
          next_cursor: null,
          total_count: 1,
          as_of: "2026-11-03T00:00:00Z",
        },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/orders");
  await page.getByRole("tab", { name: "Admin actions" }).click();
  await expect(
    page.getByRole("heading", { name: "Admin actions · All entities" }),
  ).toBeVisible();
  await expect(page.getByText("Requested")).toBeVisible();
  await page
    .getByRole("group", { name: "Entity type filter" })
    .getByRole("button", { name: "Orders" })
    .click();
  await expect
    .poll(() =>
      queries.some(
        (search) => new URLSearchParams(search).get("entity_type") === "order",
      ),
    )
    .toBe(true);
});
