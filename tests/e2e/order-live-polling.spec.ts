import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

test("order detail auto-polls awaiting payment to settled state, refreshes live trip, and stops when terminal", async ({
  page,
}) => {
  await mockSignedInSession(page);

  let payOrderDetailFetches = 0;
  let payTripFetches = 0;
  let settled = false;

  await page.route("**/api/v1/admin/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;

    if (path.endsWith("/workspace")) {
      return route.fulfill({ json: mockWorkspacePayload() });
    }
    if (path.endsWith("/alerts")) {
      return route.fulfill({ json: { items: [] } });
    }
    if (path.endsWith("/order-register/summary")) {
      return route.fulfill({
        json: {
          total_count: 3,
          counts_by_group: settled
            ? { ACTIVE: 1, DELIVERED: 2 }
            : { ACTIVE: 2, DELIVERED: 1 },
          cancellation_rate_percent: null,
        },
      });
    }
    if (path.endsWith("/order-register")) {
      return route.fulfill({
        json: {
          items: [
            {
              id: "ord-live-pay",
              order_number: "ORD-LIVE-PAY",
              market_id: "mkt-blr",
              status: settled ? "DELIVERED" : "AWAITING_PAYMENT",
              status_group: settled ? "DELIVERED" : "ACTIVE",
              created_at: "2026-12-18T10:00:00Z",
              completed_at: settled ? "2026-12-18T10:30:00Z" : null,
              customer: {
                id: "cust-1",
                customer_number: "C-1",
                display_name: "Meera Nair",
                customer_type: "INDIVIDUAL",
                phone_masked: "+91******1111",
                phone_full: "+919900001111",
              },
              route: {
                pickup_label: "Koramangala",
                drop_label: "Indiranagar",
                stop_count: 2,
              },
              vehicle_type: { id: "vt-1", code: "MINI", name: "Mini Truck" },
              fare: {
                quoted_amount: "320.00",
                final_amount: "320.00",
                currency: "INR",
              },
              payment: {
                payment_id: "pay-live-1",
                method: "UPI",
                timing: "POST_DELIVERY",
                status: settled ? "PAID" : "PENDING",
                gateway_status: settled ? "SUCCESS" : "PENDING",
                paid_at: settled ? "2026-12-18T10:30:00Z" : null,
                refunded_amount: "0.00",
              },
              assigned_driver_id: "drv-1",
              assigned_driver_name: "Kiran Gowda",
            },
            {
              id: "ord-live-trip",
              order_number: "ORD-LIVE-TRIP",
              market_id: "mkt-blr",
              status: "PICKED_UP",
              status_group: "ACTIVE",
              created_at: "2026-12-18T09:45:00Z",
              completed_at: null,
              customer: {
                id: "cust-2",
                customer_number: "C-2",
                display_name: "Vikram Joshi",
                customer_type: "BUSINESS",
                phone_masked: "+91******2222",
                phone_full: "+919900002222",
              },
              route: {
                pickup_label: "Whitefield",
                drop_label: "Marathahalli",
                stop_count: 2,
              },
              vehicle_type: { id: "vt-1", code: "MINI", name: "Mini Truck" },
              fare: {
                quoted_amount: "480.00",
                final_amount: null,
                currency: "INR",
              },
              payment: {
                payment_id: null,
                method: "NONE",
                timing: "POST_DELIVERY",
                status: "PENDING",
                gateway_status: null,
                paid_at: null,
                refunded_amount: "0.00",
              },
              assigned_driver_id: "drv-2",
              assigned_driver_name: "Suresh Rao",
            },
            {
              id: "ord-done",
              order_number: "ORD-DONE",
              market_id: "mkt-blr",
              status: "DELIVERED",
              status_group: "DELIVERED",
              created_at: "2026-12-18T08:00:00Z",
              completed_at: "2026-12-18T08:45:00Z",
              customer: {
                id: "cust-3",
                customer_number: "C-3",
                display_name: "Ananya Sen",
                customer_type: "INDIVIDUAL",
                phone_masked: "+91******3333",
                phone_full: "+919900003333",
              },
              route: {
                pickup_label: "HSR",
                drop_label: "BTM",
                stop_count: 2,
              },
              vehicle_type: { id: "vt-1", code: "MINI", name: "Mini Truck" },
              fare: {
                quoted_amount: "200.00",
                final_amount: "200.00",
                currency: "INR",
              },
              payment: {
                payment_id: "pay-done-1",
                method: "UPI",
                timing: "POST_DELIVERY",
                status: "PAID",
                gateway_status: "SUCCESS",
                paid_at: "2026-12-18T08:45:00Z",
                refunded_amount: "0.00",
              },
              assigned_driver_id: null,
            },
          ],
          next_cursor: null,
          total_count: 3,
          as_of: "2026-12-18T10:30:00Z",
        },
      });
    }

    if (path.endsWith("/orders/ord-live-pay")) {
      payOrderDetailFetches += 1;
      if (payOrderDetailFetches >= 2) {
        settled = true;
      }
      return route.fulfill({
        json: {
          order: {
            id: "ord-live-pay",
            order_number: "ORD-LIVE-PAY",
            status: settled ? "DELIVERED" : "AWAITING_PAYMENT",
            payment_timing: "POST_DELIVERY",
            chosen_payment_method: "UPI",
            quoted_amount: "320.00",
            final_amount: "320.00",
            assigned_driver_id: "drv-1",
            active_trip_id: settled ? null : "trip-live-pay",
            stops: [
              {
                id: "stop-1",
                sequence_number: 1,
                stop_type: "DROP",
                contact_name: "Meera Nair",
                contact_phone: "+919900001111",
                address_line_1: "100 Feet Rd, Indiranagar",
                status: settled ? "COMPLETED" : "CODE_VERIFIED",
              },
            ],
            payment: {
              method: "UPI",
              status: settled ? "PAID" : "PENDING",
              paid_via: settled ? "online" : null,
              paid_at: settled ? "2026-12-18T10:30:00Z" : null,
            },
            cancellation: null,
          },
          history: settled
            ? [
                {
                  from_status: "DRIVER_ARRIVED_AT_DROP",
                  to_status: "AWAITING_PAYMENT",
                  actor_type: "DRIVER",
                  reason: null,
                  created_at: "2026-12-18T10:25:00Z",
                },
                {
                  from_status: "AWAITING_PAYMENT",
                  to_status: "DELIVERED",
                  actor_type: "SYSTEM",
                  reason: "UPI payment settled",
                  created_at: "2026-12-18T10:30:00Z",
                },
              ]
            : [
                {
                  from_status: "DRIVER_ARRIVED_AT_DROP",
                  to_status: "AWAITING_PAYMENT",
                  actor_type: "DRIVER",
                  reason: null,
                  created_at: "2026-12-18T10:25:00Z",
                },
              ],
          trips: [
            {
              id: "trip-live-pay",
              trip_number: "TRP-101",
              order_id: "ord-live-pay",
              driver_id: "drv-1",
              status: settled ? "DELIVERED" : "AWAITING_PAYMENT",
              attempt_number: 1,
              created_at: "2026-12-18T10:05:00Z",
            },
          ],
          payments: [
            {
              id: "pay-live-1",
              purpose: "ORDER_POSTPAYMENT",
              payment_method_type: "UPI",
              status: settled ? "SUCCESS" : "PENDING",
              amount: "320.00",
              refunded_amount: "0.00",
            },
          ],
        },
      });
    }

    if (path.endsWith("/orders/ord-live-trip")) {
      return route.fulfill({
        json: {
          order: {
            id: "ord-live-trip",
            order_number: "ORD-LIVE-TRIP",
            status: "PICKED_UP",
            payment_timing: "POST_DELIVERY",
            chosen_payment_method: "CASH",
            quoted_amount: "480.00",
            final_amount: null,
            assigned_driver_id: "drv-2",
            active_trip_id: "trip-live-2",
            stops: [],
            payment: {
              method: null,
              status: "PENDING",
              paid_via: null,
              paid_at: null,
            },
            cancellation: null,
          },
          history: [],
          trips: [
            {
              id: "trip-live-2",
              trip_number: "TRP-102",
              order_id: "ord-live-trip",
              driver_id: "drv-2",
              status: "PICKED_UP",
              attempt_number: 1,
              created_at: "2026-12-18T09:50:00Z",
            },
          ],
          payments: [],
        },
      });
    }

    if (path.endsWith("/orders/ord-done")) {
      return route.fulfill({
        json: {
          order: {
            id: "ord-done",
            order_number: "ORD-DONE",
            status: "DELIVERED",
            payment_timing: "POST_DELIVERY",
            chosen_payment_method: "UPI",
            quoted_amount: "200.00",
            final_amount: "200.00",
            assigned_driver_id: null,
            active_trip_id: null,
            stops: [],
            payment: {
              method: "UPI",
              status: "PAID",
              paid_via: "online",
              paid_at: "2026-12-18T08:45:00Z",
            },
            cancellation: null,
          },
          history: [],
          trips: [],
          payments: [
            {
              id: "pay-done-1",
              purpose: "ORDER_POSTPAYMENT",
              payment_method_type: "UPI",
              status: "SUCCESS",
              amount: "200.00",
              refunded_amount: "0.00",
            },
          ],
        },
      });
    }

    return route.fulfill({ status: 404, json: {} });
  });

  await page.route("**/api/v1/trips/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/trip-live-pay")) {
      payTripFetches += 1;
      return route.fulfill({
        json: {
          id: "trip-live-pay",
          trip_number: "TRP-101",
          status: settled ? "DELIVERED" : "AWAITING_PAYMENT",
          current_stop_sequence: 1,
          picked_up_at: "2026-12-18T10:10:00Z",
          completed_at: settled ? "2026-12-18T10:30:00Z" : null,
          stops: [
            {
              order_stop_id: "stop-1",
              sequence_number: 1,
              stop_type: "DROP",
              status: settled ? "COMPLETED" : "CODE_VERIFIED",
              arrived_at: "2026-12-18T10:24:00Z",
              completed_at: settled ? "2026-12-18T10:30:00Z" : null,
              waiting_seconds: 0,
              waiting_started_at: null,
              waiting_ended_at: null,
              free_waiting_until: null,
              waiting_rate_per_minute: null,
              free_waiting_minutes_total: null,
              free_waiting_minutes_used: null,
            },
          ],
        },
      });
    }
    return route.fulfill({
      json: {
        id: "trip-live-2",
        trip_number: "TRP-102",
        status: "PICKED_UP",
        current_stop_sequence: 1,
        picked_up_at: "2026-12-18T09:55:00Z",
        completed_at: null,
        stops: [],
      },
    });
  });

  await page.route("**/api/v1/payments/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const id = path.split("/").at(-1) ?? "pay-1";
    return route.fulfill({
      json: {
        id,
        payment_reference: `PAY-${id}`,
        purpose: "ORDER_POSTPAYMENT",
        payment_method_type: "UPI",
        provider: "easebuzz",
        amount: id === "pay-done-1" ? "200.00" : "320.00",
        refunded_amount: "0.00",
        currency: "INR",
        status: "SUCCESS",
        paid_at: "2026-12-18T10:30:00Z",
        refunds: [],
      },
    });
  });

  await page.goto("/orders");

  // 1. AWAITING_PAYMENT order starts with 5s live indicator and pending payment
  const livePill = page.getByText("Live · updating");
  await expect(livePill).toBeVisible();
  await expect(livePill).toHaveAttribute("title", "Auto-refreshing every 5s");
  await expect(page.getByText("Status: Awaiting Payment")).toBeVisible();
  await expect(page.getByText("Pending · UPI")).toBeVisible();
  await expect(page.getByText("Trip TRP-101 · Awaiting Payment")).toBeVisible();

  // 2. Without manual reload, the 5s auto-poll settles order + trip and stops polling
  await expect(page.getByText("Status: Delivered")).toBeVisible({
    timeout: 9_000,
  });
  await expect(page.getByText("Paid · UPI")).toBeVisible();
  await expect(page.getByText("Trip TRP-101 · Delivered")).toBeVisible();
  await expect(page.getByRole("button", { name: "Invoice PDF" })).toBeVisible();
  await expect(livePill).toBeHidden();
  expect(payOrderDetailFetches).toBeGreaterThanOrEqual(2);
  expect(payTripFetches).toBeGreaterThanOrEqual(2);

  // 3. Manual Refresh button still works seamlessly after auto-polling stops
  const fetchesBeforeRefresh = payOrderDetailFetches;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect
    .poll(() => payOrderDetailFetches)
    .toBeGreaterThan(fetchesBeforeRefresh);

  // 4. Active non-payment order shows 10s live indicator
  await page.getByText("ORD-LIVE-TRIP").click();
  await expect(livePill).toBeVisible();
  await expect(livePill).toHaveAttribute("title", "Auto-refreshing every 10s");

  // 5. Terminal delivered order with no pending payments hides live indicator
  await page.getByText("ORD-DONE").click();
  await expect(page.getByText("Status: Delivered")).toBeVisible();
  await expect(livePill).toBeHidden();
});
