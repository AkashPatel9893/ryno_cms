import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 667 },
]) {
  test(`record dialog remains usable at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await mockSignedInSession(page);
    await page.route("**/api/v1/admin/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/workspace"))
        return route.fulfill({
          json: mockWorkspacePayload({ name: "Test Admin" }),
        });
      if (path.endsWith("/alerts") || path.endsWith("/web-enquiries"))
        return route.fulfill({
          json: { items: [], total_count: 0, next_cursor: null },
        });
      if (path.endsWith("/customers"))
        return route.fulfill({
          json: {
            total_count: 1,
            next_cursor: null,
            as_of: "2026-11-03T00:00:00Z",
            items: [
              {
                id: "cust-1",
                customer_number: "CUST-001",
                display_name: "Customer",
                customer_type: "INDIVIDUAL",
                status: "ACTIVE",
                phone_masked: "+91******0001",
                phone_full: "+919900000001",
                email: "customer@example.com",
                created_at: "2026-11-01T00:00:00Z",
                period_bookings_count: 1,
                period_delivered_count: 1,
                period_fare_revenue: "89.67",
              },
            ],
          },
        });
      if (path.endsWith("/customers/cust-1"))
        return route.fulfill({
          json: {
            id: "cust-1",
            customer_number: "CUST-001",
            display_name: "Customer",
            customer_type: "INDIVIDUAL",
            status: "ACTIVE",
            phone_masked: "+91******0001",
            phone_full: "+919900000001",
            email: "customer@example.com",
            created_at: "2026-11-01T00:00:00Z",
            period_bookings_count: 1,
            period_delivered_count: 1,
            period_fare_revenue: "89.67",
          },
        });
      if (path.endsWith("/order-register"))
        return route.fulfill({
          json: {
            total_count: 1,
            next_cursor: null,
            items: [
              {
                id: "test",
                order_number: "ORD-TEST",
                market_id: "mkt-blr",
                vehicle_type: { id: "vt-1", code: "BIKE", name: "Bike" },
                customer: {
                  id: "cust-1",
                  customer_number: "CUST-001",
                  display_name: "Customer",
                  phone_full: "+919900000001",
                  phone_masked: "+91******0001",
                  customer_type: "INDIVIDUAL",
                },
                route: { pickup_label: "A", drop_label: "B", stop_count: 2 },
                fare: {
                  quoted_amount: "89.67",
                  final_amount: "89.67",
                  currency: "INR",
                },
                status_group: "DELIVERED",
                status: "DELIVERED",
                payment: {
                  payment_id: "pay-1",
                  status: "PAID",
                  method: "CASH",
                  timing: "POST_DELIVERY",
                  gateway_status: "PAID",
                  paid_at: "2026-11-03T00:00:00Z",
                  refunded_amount: "0",
                },
                assigned_driver_id: null,
                created_at: "2026-11-03T00:00:00Z",
                completed_at: "2026-11-03T00:30:00Z",
              },
            ],
          },
        });
      if (path.endsWith("/orders/test"))
        return route.fulfill({
          json: {
            order: {
              phone: "+919900000001",
              phone_masked: "+91******0001",
              id: "1539f074-1234-4567-89ab-123456789abc",
              ...Object.fromEntries(
                Array.from({ length: 30 }, (_, i) => [
                  `field_${i}`,
                  `Value ${i}`,
                ]),
              ),
            },
          },
        });
      return route.fulfill({ status: 404, json: {} });
    });

    await page.goto("/customers");
    await page.getByRole("button", { name: /ORD-TEST/ }).click();
    const dialog = page.getByRole("dialog", { name: "ORD-TEST" });
    await expect(dialog.getByText("+919900000001")).toBeVisible();
    await expect(dialog.getByText("+91******0001")).toHaveCount(0);
    await expect(
      dialog.getByText("1539f074-1234-4567-89ab-123456789abc"),
    ).toBeVisible();
    await expect(dialog.getByText("Value 0", { exact: true })).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Close dialog" }),
    ).toBeVisible();
    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.width).toBeLessThanOrEqual(viewport.width);
    await dialog.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(dialog.getByText("Value 29", { exact: true })).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Close dialog" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
}
