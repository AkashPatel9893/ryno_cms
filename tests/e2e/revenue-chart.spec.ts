import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

test("renders revenue points and makes their values accessible", async ({
  page,
}) => {
  await mockSignedInSession(page);
  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({
        json: mockWorkspacePayload({ name: "Test Admin" }),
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
    if (path.endsWith("/dashboard"))
      return route.fulfill({
        json: {
          currency: "INR",
          data: {
            gross_fare_revenue: "1735.37",
            today_date: "2026-11-03",
            today_gross_fare_revenue: "1735.37",
            bookings_count: 1,
            today_bookings_count: 1,
            bookings_by_customer_type: { INDIVIDUAL: 1, BUSINESS: 0 },
            counts_by_group: { DELIVERED: 1 },
            today_counts_by_group: { DELIVERED: 1 },
            rides_by_customer_type_and_group: [],
            open_web_enquiries_count: 0,
            revenue_series: [
              {
                date: "2026-11-01",
                amount: "0",
                bookings_count: 0,
                comparison_amount: "0",
              },
              {
                date: "2026-11-03",
                amount: "1735.37",
                bookings_count: 1,
                comparison_amount: "500.00",
              },
            ],
          },
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto("/");
  const chart = page.getByRole("group", {
    name: "Delivered revenue per day vs prior period",
  });
  await expect(chart).toBeVisible();
  const lastBar = chart.locator("button.dash-column").last();
  await expect(lastBar).toBeVisible();
  await lastBar.hover();
  await expect(page.locator(".dash-chart-readout")).toContainText("₹1,735.37");
  await expect(lastBar).toHaveAttribute("aria-label", /₹1,735\.37/);
});
