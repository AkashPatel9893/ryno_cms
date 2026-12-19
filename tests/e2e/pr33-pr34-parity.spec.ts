import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

test("command search exact ORD-* lookup and ops alerts deep links resolve correctly", async ({
  page,
}) => {
  await mockSignedInSession(page);
  await page.route("**/api/v1/admin/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({ json: mockWorkspacePayload() });
    if (path.endsWith("/alerts"))
      return route.fulfill({
        json: {
          items: [
            {
              id: "alert-driver",
              alert_type: "KYC_REVIEW_STALE",
              severity: "WARNING",
              status: "OPEN",
              title: "Driver KYC pending over 48h",
              details: { driver_number: "DRV-42" },
              related_entity_type: "driver",
              related_entity_id: "drv-42",
              occurrence_count: 1,
              created_at: "2026-12-18T10:00:00Z",
              last_seen_at: "2026-12-18T10:00:00Z",
              acknowledged_by: null,
              acknowledged_at: null,
              resolved_by: null,
              resolved_at: null,
              resolution_note: null,
            },
            {
              id: "alert-order",
              alert_type: "WALLET_HOLD_NOT_CAPTURED",
              severity: "CRITICAL",
              status: "OPEN",
              title: "Wallet hold not captured on delivered order",
              details: { order_number: "ORD-999" },
              related_entity_type: "order",
              related_entity_id: "ord-999",
              occurrence_count: 2,
              created_at: "2026-12-18T11:00:00Z",
              last_seen_at: "2026-12-18T11:05:00Z",
              acknowledged_by: null,
              acknowledged_at: null,
              resolved_by: null,
              resolved_at: null,
              resolution_note: null,
            },
          ],
          next_cursor: null,
        },
      });
    if (path.endsWith("/alerts/alert-driver"))
      return route.fulfill({
        json: {
          id: "alert-driver",
          alert_type: "KYC_REVIEW_STALE",
          severity: "WARNING",
          status: "OPEN",
          title: "Driver KYC pending over 48h",
          details: { driver_number: "DRV-42" },
          related_entity_type: "driver",
          related_entity_id: "drv-42",
          occurrence_count: 1,
          created_at: "2026-12-18T10:00:00Z",
          last_seen_at: "2026-12-18T10:00:00Z",
          acknowledged_by: null,
          acknowledged_at: null,
          resolved_by: null,
          resolved_at: null,
          resolution_note: null,
        },
      });
    if (path.endsWith("/alerts/alert-order"))
      return route.fulfill({
        json: {
          id: "alert-order",
          alert_type: "WALLET_HOLD_NOT_CAPTURED",
          severity: "CRITICAL",
          status: "OPEN",
          title: "Wallet hold not captured on delivered order",
          details: { order_number: "ORD-999" },
          related_entity_type: "order",
          related_entity_id: "ord-999",
          occurrence_count: 2,
          created_at: "2026-12-18T11:00:00Z",
          last_seen_at: "2026-12-18T11:05:00Z",
          acknowledged_by: null,
          acknowledged_at: null,
          resolved_by: null,
          resolved_at: null,
          resolution_note: null,
        },
      });
    if (path.endsWith("/orders/by-number/ORD-2026-777"))
      return route.fulfill({
        json: { id: "ord-777", order_number: "ORD-2026-777" },
      });
    if (path.endsWith("/orders/ord-777"))
      return route.fulfill({
        json: {
          order: {
            id: "ord-777",
            order_number: "ORD-2026-777",
            status: "DELIVERED",
            payment_timing: "POST_DELIVERY",
            chosen_payment_method: "WALLET",
            quoted_amount: "250.00",
            final_amount: "250.00",
            created_at: "2026-12-18T08:00:00Z",
            stops: [],
            payment: { method: "NONE", status: "PAID", paid_via: null },
            payment_split: {
              total: "250.00",
              wallet_part: "250.00",
              cash_part: "0.00",
              hold_status: "CAPTURED",
              payment_split_mode: "wallet",
            },
            cancellation: null,
          },
          history: [],
          payments: [
            {
              id: "pay-w1",
              purpose: "ORDER_WALLET_PART",
              payment_method_type: "WALLET",
              status: "SUCCESS",
              amount: "250.00",
              refunded_amount: "0.00",
            },
          ],
          wallet_hold: {
            amount: "250.00",
            status: "CAPTURED",
            captured_amount: "250.00",
            released_amount: "0.00",
            release_reason: null,
            captured_at: "2026-12-18T08:45:00Z",
            released_at: null,
            created_at: "2026-12-18T08:00:00Z",
          },
        },
      });
    if (path.endsWith("/order-register/summary"))
      return route.fulfill({
        json: {
          total_count: 0,
          counts_by_group: {},
          cancellation_rate_percent: null,
        },
      });
    if (path.endsWith("/order-register"))
      return route.fulfill({
        json: {
          items: [],
          next_cursor: null,
          total_count: 0,
          as_of: "2026-12-18T00:00:00Z",
        },
      });
    if (path.endsWith("/drivers") || path.endsWith("/customers"))
      return route.fulfill({
        json: { items: [], next_cursor: null, total_count: 0 },
      });
    return route.fulfill({ json: [] });
  });
  await page.route("**/api/v1/payments/**", (route) =>
    route.fulfill({
      json: {
        id: "pay-w1",
        payment_reference: "PAY-W1",
        purpose: "ORDER_WALLET_PART",
        payment_method_type: "WALLET",
        provider: "wallet",
        amount: "250.00",
        refunded_amount: "0.00",
        currency: "INR",
        status: "SUCCESS",
        paid_at: "2026-12-18T08:45:00Z",
        refunds: [],
      },
    }),
  );

  // 1. Alerts deep links: driver -> /verification and order -> ?order_id=
  await page.goto("/alerts");
  await page.getByText("Driver KYC pending over 48h").click();
  const driverModal = page.getByRole("dialog", {
    name: "Driver KYC pending over 48h",
  });
  await expect(
    driverModal.getByRole("link", { name: "Open Driver KYC" }),
  ).toHaveAttribute("href", "/partners/drivers/drv-42/verification");
  await driverModal.getByRole("button", { name: "Close dialog" }).click();

  await page.getByText("Wallet hold not captured on delivered order").click();
  const orderModal = page.getByRole("dialog", {
    name: "Wallet hold not captured on delivered order",
  });
  await expect(
    orderModal.getByRole("link", { name: "Open Order" }),
  ).toHaveAttribute("href", "/orders?order_id=ord-999");
  await orderModal.getByRole("button", { name: "Close dialog" }).click();

  // 2. Command Search exact ORD-* lookup reads flat OrderRef and opens order directly
  await page.getByRole("button", { name: /Search orders/ }).click();
  const searchDialog = page.getByRole("dialog", { name: "Search" });
  await searchDialog
    .getByRole("textbox", { name: "Search" })
    .fill("ORD-2026-777");
  const exactOption = searchDialog.getByRole("option", {
    name: /ORD-2026-777/,
  });
  await expect(exactOption).toBeVisible();
  await exactOption.click();
  await expect(page).toHaveURL(/\/orders\?order_id=ord-777/);
  await expect(page.getByText("Paid · RYNO Wallet")).toBeVisible();
});

test("split order WALLET + UPI refund card prevents over-refund and WALLET + CASH avoids cash lock", async ({
  page,
}) => {
  await mockSignedInSession(page);
  const postedOrderRefunds: unknown[] = [];
  const postedPaymentRefunds: { url: string; body: unknown }[] = [];

  await page.route("**/api/v1/admin/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({
        json: mockWorkspacePayload({
          // payments.refund WITHOUT payments.read verifies payment_method_type prevents cash lock.
          permissions: ["orders.manage", "payments.refund", "workspace.read"],
        }),
      });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/order-register/summary"))
      return route.fulfill({
        json: {
          total_count: 2,
          counts_by_group: { DELIVERED: 2 },
          cancellation_rate_percent: null,
        },
      });
    if (path.endsWith("/order-register"))
      return route.fulfill({
        json: {
          items: [
            {
              id: "ord-split-upi",
              order_number: "ORD-SPLIT-1",
              market_id: "mkt-blr",
              status: "DELIVERED",
              status_group: "DELIVERED",
              created_at: "2026-12-18T09:00:00Z",
              completed_at: "2026-12-18T10:00:00Z",
              customer: {
                id: "cust-1",
                customer_number: "C-1",
                display_name: "Priya Sharma",
                customer_type: "BUSINESS",
                phone_masked: "+91******1111",
                phone_full: "+919999991111",
              },
              route: {
                pickup_label: "Indiranagar",
                drop_label: "Whitefield",
                stop_count: 2,
              },
              vehicle_type: { id: "vt-1", code: "MINI", name: "Mini Truck" },
              fare: {
                quoted_amount: "450.00",
                final_amount: "450.00",
                currency: "INR",
              },
              payment: {
                payment_id: "pay-upi",
                method: "UPI",
                timing: "POST_DELIVERY",
                status: "PAID",
                gateway_status: "SUCCESS",
                paid_at: "2026-12-18T10:00:00Z",
                refunded_amount: "0.00",
                wallet_part: "300.00",
                cash_part: "150.00",
                hold_status: "CAPTURED",
              },
              assigned_driver_id: null,
            },
            {
              id: "ord-split-cash",
              order_number: "ORD-SPLIT-2",
              market_id: "mkt-blr",
              status: "DELIVERED",
              status_group: "DELIVERED",
              created_at: "2026-12-18T09:30:00Z",
              completed_at: "2026-12-18T10:30:00Z",
              customer: {
                id: "cust-2",
                customer_number: "C-2",
                display_name: "Arjun Rao",
                customer_type: "INDIVIDUAL",
                phone_masked: "+91******2222",
                phone_full: "+919999992222",
              },
              route: {
                pickup_label: "HSR",
                drop_label: "BTM",
                stop_count: 2,
              },
              vehicle_type: { id: "vt-1", code: "MINI", name: "Mini Truck" },
              fare: {
                quoted_amount: "450.00",
                final_amount: "450.00",
                currency: "INR",
              },
              payment: {
                payment_id: "pay-cash",
                method: "CASH",
                timing: "POST_DELIVERY",
                status: "PAID",
                gateway_status: "SUCCESS",
                paid_at: "2026-12-18T10:30:00Z",
                refunded_amount: "0.00",
                wallet_part: "300.00",
                cash_part: "150.00",
                hold_status: "CAPTURED",
              },
              assigned_driver_id: null,
            },
          ],
          next_cursor: null,
          total_count: 2,
          as_of: "2026-12-18T11:00:00Z",
        },
      });
    if (path.endsWith("/orders/ord-split-upi"))
      return route.fulfill({
        json: {
          order: {
            id: "ord-split-upi",
            order_number: "ORD-SPLIT-1",
            status: "DELIVERED",
            payment_timing: "POST_DELIVERY",
            chosen_payment_method: "WALLET",
            billing_gstin: "29ABCDE1234F1Z5",
            my_rating: {
              rating: 5,
              comment: "Super smooth",
              rated_at: "2026-12-18T10:15:00Z",
            },
            payment_split: {
              total: "450.00",
              wallet_part: "300.00",
              cash_part: "150.00",
              hold_status: "CAPTURED",
              payment_split_mode: "split",
            },
            stops: [],
            payment: { method: "UPI", status: "PAID", paid_via: "easebuzz" },
            cancellation: null,
          },
          history: [],
          payments: [
            {
              id: "pay-wallet-1",
              purpose: "ORDER_WALLET_PART",
              payment_method_type: "WALLET",
              status: "SUCCESS",
              amount: "300.00",
              refunded_amount: "0.00",
            },
            {
              id: "pay-upi-1",
              purpose: "ORDER_POSTPAYMENT",
              payment_method_type: "UPI",
              status: "SUCCESS",
              amount: "150.00",
              refunded_amount: "0.00",
            },
          ],
          wallet_hold: {
            amount: "300.00",
            status: "CAPTURED",
            captured_amount: "300.00",
            released_amount: "0.00",
            release_reason: null,
            captured_at: "2026-12-18T10:00:00Z",
            released_at: null,
            created_at: "2026-12-18T09:00:00Z",
          },
        },
      });
    if (path.endsWith("/orders/ord-split-cash"))
      return route.fulfill({
        json: {
          order: {
            id: "ord-split-cash",
            order_number: "ORD-SPLIT-2",
            status: "DELIVERED",
            payment_timing: "POST_DELIVERY",
            chosen_payment_method: "WALLET",
            payment_split: {
              total: "450.00",
              wallet_part: "300.00",
              cash_part: "150.00",
              hold_status: "CAPTURED",
              payment_split_mode: "split",
            },
            stops: [],
            payment: { method: "CASH", status: "PAID", paid_via: "cash" },
            cancellation: null,
          },
          history: [],
          payments: [
            {
              id: "pay-wallet-2",
              purpose: "ORDER_WALLET_PART",
              payment_method_type: "WALLET",
              status: "SUCCESS",
              amount: "300.00",
              refunded_amount: "0.00",
            },
            {
              id: "pay-cash-2",
              purpose: "ORDER_POSTPAYMENT",
              payment_method_type: "CASH",
              status: "SUCCESS",
              amount: "150.00",
              refunded_amount: "0.00",
            },
          ],
          wallet_hold: {
            amount: "300.00",
            status: "CAPTURED",
            captured_amount: "300.00",
            released_amount: "0.00",
            release_reason: null,
            captured_at: "2026-12-18T10:30:00Z",
            released_at: null,
            created_at: "2026-12-18T09:30:00Z",
          },
        },
      });
    if (
      path.endsWith("/orders/ord-split-upi/refunds") &&
      route.request().method() === "POST"
    ) {
      postedOrderRefunds.push(route.request().postDataJSON());
      return route.fulfill({
        status: 201,
        json: {
          order_id: "ord-split-upi",
          approval_required: false,
          your_limit: null,
          refunds: [],
        },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  await page.route("**/api/v1/payments/*/refunds", async (route) => {
    postedPaymentRefunds.push({
      url: route.request().url(),
      body: route.request().postDataJSON(),
    });
    await route.fulfill({
      status: 201,
      json: {
        id: "ref-1",
        refund_reference: "RF-101",
        kind: "ADMIN",
        destination: "WALLET",
        amount: "300.00",
        currency: "INR",
        reason: "Goods damaged (ORD-SPLIT-1)",
        status: "PROCESSED",
        requested_at: "2026-12-18T11:00:00Z",
        processed_at: "2026-12-18T11:00:00Z",
        failure_reason: null,
      },
    });
  });

  await page.goto("/orders");
  await expect(page.getByText("Wallet + UPI").first()).toBeVisible();
  await expect(page.getByText("29ABCDE1234F1Z5")).toBeVisible();
  await expect(page.getByText("5 / 5 ★")).toBeVisible();
  await expect(page.getByText("Payment split & wallet hold")).toBeVisible();
  await expect(page.getByText("Payment legs")).toBeVisible();

  // Multi-leg WALLET (₹300) + UPI (₹150): default button reflects full ₹450 across BOTH legs
  await expect(
    page.getByRole("button", { name: "Issue ₹450 refund" }),
  ).toBeVisible();

  // Selecting only the Wallet leg updates the button to ₹300 and targets /payments/pay-wallet-1/refunds
  await page.getByLabel("Refund scope").selectOption("pay-wallet-1");
  await expect(
    page.getByRole("button", { name: "Issue ₹300 refund" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Issue ₹300 refund" }).click();
  await expect.poll(() => postedPaymentRefunds.length).toBe(1);
  expect(postedPaymentRefunds[0].url).toContain(
    "/api/v1/payments/pay-wallet-1/refunds",
  );
  expect(postedOrderRefunds).toHaveLength(0);

  // Switch to WALLET + CASH order: even without payments.read, WALLET leg is refundable (₹300)
  await page.getByText("ORD-SPLIT-2").click();
  await expect(
    page.getByRole("button", { name: "Issue ₹300 refund" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Cash collected by the driver is refunded offline/),
  ).toBeVisible();
});

test("driver verification confirms unchanged unconfirmed vehicle details and displays PR #33 fields", async ({
  page,
}) => {
  await mockSignedInSession(page);
  let vehiclePatch: unknown = null;

  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({ json: mockWorkspacePayload() });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/admin-actions")) return route.fulfill({ json: [] });
    if (path.endsWith("/verifications/pending"))
      return route.fulfill({ json: [] });
    if (path.endsWith("/drivers/drv-9/verification"))
      return route.fulfill({
        json: {
          driver_id: "drv-9",
          driver_number: "D-9",
          onboarding_status: "UNDER_REVIEW",
          account_status: "ACTIVE",
          documents: [],
          vehicle_documents: [
            {
              id: "vdoc-1",
              vehicle_id: "veh-unassigned",
              registration_number: "KA01ZZ9999",
              vehicle_type_code: "MINI_TRUCK_750",
              document_type: "RC",
              identifier_masked: "KA01****9999",
              expiry_date: null,
              verification_status: "PENDING",
              rejection_reason: null,
            },
          ],
          bank_accounts: [
            {
              id: "bank-1",
              holder_name: "Ravi Kumar",
              account_number_last4: "4321",
              ifsc: "HDFC0000123",
              bank_name: "HDFC Bank",
              verification_status: "REJECTED",
              is_primary: true,
              verified_at: null,
              rejection_reason: "NAME_MISMATCH",
            },
          ],
          vehicles: [
            {
              id: "veh-1",
              registration_number: "KA05EV1234",
              vehicle_type_code: "THREE_WHEELER_EV",
              make: "Mahindra",
              model: "Treo Zor",
              fuel_type: "ELECTRIC",
              color: "White",
              missing_details: [],
              unconfirmed_details: ["fuel_type"],
              status: "ACTIVE",
              assignment_status: "ACTIVE",
            },
          ],
          eligibility: { online_allowed: false, reasons: [] },
        },
      });
    if (path.endsWith("/drivers/drv-9"))
      return route.fulfill({
        json: {
          id: "drv-9",
          first_name: "Ravi",
          last_name: "Kumar",
          driver_number: "D-9",
          phone_masked: "***4321",
          account_status: "ACTIVE",
        },
      });
    if (
      path.endsWith("/vehicles/veh-1") &&
      route.request().method() === "PATCH"
    ) {
      vehiclePatch = route.request().postDataJSON();
      return route.fulfill({ json: { id: "veh-1", unconfirmed_details: [] } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/partners/drivers/drv-9/verification");
  await expect(page.getByText("KA01ZZ9999")).toBeVisible();
  await expect(page.getByText("Mini Truck 750")).toBeVisible();
  await expect(page.getByText("Name Mismatch")).toBeVisible();
  await expect(page.getByText("Unconfirmed: Fuel Type")).toBeVisible();
  await expect(page.getByText(/White/)).toBeVisible();

  await page.getByRole("button", { name: "Confirm details" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Vehicle details · KA05EV1234",
  });
  await expect(dialog).toBeVisible();
  // Submit WITHOUT changing ELECTRIC — must succeed and send fuel_type to promote to ADMIN!
  await dialog.getByRole("button", { name: "Confirm & save details" }).click();
  await expect(dialog).toBeHidden();
  expect(vehiclePatch).toMatchObject({ fuel_type: "ELECTRIC" });
});

test("fare card editor supports all commission formulas and billable_distance_km preview", async ({
  page,
}) => {
  await mockSignedInSession(page);
  let patchedCard: Record<string, unknown> | null = null;

  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({ json: mockWorkspacePayload() });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/markets"))
      return route.fulfill({
        json: [
          {
            id: "mkt-blr",
            code: "BLR",
            name: "Bengaluru",
            is_active: true,
            currency: "INR",
            timezone: "Asia/Kolkata",
          },
        ],
      });
    if (path.endsWith("/vehicle-types"))
      return route.fulfill({
        json: [
          {
            id: "vt-1",
            code: "MINI",
            display_name: "Mini Truck",
            max_payload_kg: 750,
            is_active: true,
            has_active_pricing: true,
          },
        ],
      });
    if (path.endsWith("/zones")) return route.fulfill({ json: [] });
    if (path.endsWith("/booking-notes/preview"))
      return route.fulfill({
        json: {
          booking_notes: [],
          restricted_items: [],
          values: {},
          pricing_plan_version: 2,
        },
      });
    if (path.endsWith("/tip-settings"))
      return route.fulfill({
        json: {
          enabled: true,
          amounts: [10, 20, 50],
          max_total: 100,
          updated_at: null,
        },
      });
    if (path.endsWith("/fare-rules") && route.request().method() === "GET")
      return route.fulfill({
        json: [
          {
            id: "plan-1",
            name: "BLR · Mini Truck",
            version: 2,
            status: "ACTIVE",
            is_live: true,
            zone_id: null,
            base_fare: "100.00",
            km_included_in_base: "2",
            per_km_after: "20.00",
            commission_type: "FIXED",
            platform_commission_percent: null,
            commission_fixed_amount: "40.00",
            commission_min_amount: null,
            commission_max_amount: null,
            commission_slabs: null,
            commission_formula_text:
              "₹40 per trip, never more than the commission base",
            effective_from: "2026-12-01T00:00:00Z",
            created_at: "2026-12-01T00:00:00Z",
          },
        ],
      });
    if (
      path.endsWith("/fare-rules/plan-1") &&
      route.request().method() === "PATCH"
    ) {
      patchedCard = route.request().postDataJSON();
      return route.fulfill({
        json: { id: "plan-2", version: 3, status: "DRAFT" },
      });
    }
    if (
      path.endsWith("/fare-rules/preview") &&
      route.request().method() === "POST"
    )
      return route.fulfill({
        json: {
          plan_id: "plan-1",
          version: 2,
          currency: "INR",
          commission_type: "FIXED",
          commission_formula_text:
            "₹40 per trip, never more than the commission base",
          at: "2026-12-18T10:00:00Z",
          results: [
            {
              distance_km: "2.1",
              billable_distance_km: "3",
              ride_minutes: "10",
              lines: [
                {
                  component_type: "BASE_FARE",
                  description: "Base fare",
                  amount: "100.00",
                },
                {
                  component_type: "DISTANCE_CHARGE",
                  description: "Distance 2-10 km (1 km)",
                  amount: "20.00",
                },
              ],
              subtotal: "120.00",
              discount_amount: "0.00",
              tax_amount: "0.00",
              customer_pays: "120.00",
              commission_percent: "33.33",
              commission_amount: "40.00",
              driver_earns: "80.00",
            },
          ],
        },
      });
    return route.fulfill({ json: [] });
  });

  await page.goto("/pricing");
  await expect(
    page.getByText(/₹40 per trip, never more than the commission base/).first(),
  ).toBeVisible();

  // Preview shows billable_distance_km and effective % for non-PERCENT card
  await page.getByRole("button", { name: "Show preview" }).click();
  await expect(page.getByText("Billed as 3 km")).toBeVisible();
  await expect(
    page.getByText(/after ₹40 commission \(33.33% effective\)/),
  ).toBeVisible();

  // Switch commission type to SLABS and save without sending platform_commission_percent
  await page.getByRole("button", { name: "Marginal slabs" }).click();
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect.poll(() => patchedCard).not.toBeNull();
  expect(patchedCard).toMatchObject({
    commission_type: "SLABS",
    commission_slabs: [
      { from_amount: "0", to_amount: "200", percent: "15" },
      { from_amount: "200", to_amount: null, percent: "20" },
    ],
  });
  expect(patchedCard).not.toHaveProperty("platform_commission_percent");
  expect(patchedCard).not.toHaveProperty("commission_fixed_amount");
});

test("booking blocks review queue and app versions force update manager work end-to-end", async ({
  page,
  request,
}) => {
  await mockSignedInSession(page);
  let unblockBody: unknown = null;
  let versionUpdateBody: unknown = null;

  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({ json: mockWorkspacePayload() });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/customers/booking-blocks"))
      return route.fulfill({
        json: {
          items: [
            {
              id: "rev-1",
              status: "PENDING_REVIEW",
              outcome: null,
              customer_id: "cust-blk-1",
              customer_number: "CUST-900",
              display_name: "Neha Verma",
              phone_masked: "+91******9000",
              blocked_at: "2026-12-18T09:00:00Z",
              booking_blocked: true,
              triggering_orders: [
                {
                  order_id: "ord-c1",
                  order_number: "ORD-C1",
                  cancelled_at: "2026-12-18T08:50:00Z",
                  reason_code: "CHANGED_MIND",
                  reason_text: "Booked by mistake",
                  stage_at_cancel: "DRIVER_ASSIGNED",
                },
              ],
              resolved_at: null,
              resolved_by_user_id: null,
              resolution_reason: null,
              created_at: "2026-12-18T09:00:00Z",
            },
          ],
          next_cursor: null,
          total_count: 1,
          as_of: "2026-12-18T10:00:00Z",
        },
      });
    if (
      path.endsWith("/customers/cust-blk-1/booking-block/unblock") &&
      route.request().method() === "POST"
    ) {
      unblockBody = route.request().postDataJSON();
      return route.fulfill({
        json: {
          customer_id: "cust-blk-1",
          booking_blocked: false,
          booking_blocked_at: null,
          booking_block_reason: null,
        },
      });
    }
    if (path.endsWith("/customers"))
      return route.fulfill({
        json: { items: [], next_cursor: null, total_count: 0, as_of: "" },
      });
    if (path.endsWith("/web-enquiries"))
      return route.fulfill({
        json: { items: [], next_cursor: null, total_count: 0, as_of: "" },
      });
    if (path.endsWith("/settings")) return route.fulfill({ json: [] });
    if (path.endsWith("/app-versions") && route.request().method() === "GET")
      return route.fulfill({
        json: [
          {
            id: "av-1",
            app: "driver",
            platform: "android",
            min_supported_version: "1.4.0",
            min_supported_build: 50,
            latest_version: "1.5.0",
            latest_build: 60,
            update_url:
              "https://play.google.com/store/apps/details?id=in.ryno.driver",
            messages: {
              en: { force: "Please update.", soft: "Update ready." },
            },
            updated_at: "2026-12-18T00:00:00Z",
          },
        ],
      });
    if (
      path.endsWith("/app-versions/driver/android") &&
      route.request().method() === "PUT"
    ) {
      versionUpdateBody = route.request().postDataJSON();
      return route.fulfill({
        json: {
          id: "av-1",
          app: "driver",
          platform: "android",
          min_supported_version: "1.5.0",
          min_supported_build: 60,
          latest_version: "1.6.0",
          latest_build: 70,
          update_url:
            "https://play.google.com/store/apps/details?id=in.ryno.driver",
          messages: { en: { force: "Please update.", soft: "Update ready." } },
          updated_at: "2026-12-18T12:00:00Z",
        },
      });
    }
    return route.fulfill({ json: [] });
  });

  // 1. Booking blocks queue
  await page.goto("/customers");
  await page.getByRole("tab", { name: /Booking blocks/ }).click();
  await expect(page.getByText("Neha Verma")).toBeVisible();
  await expect(page.getByRole("link", { name: "ORD-C1" })).toHaveAttribute(
    "href",
    "/orders?order_id=ord-c1",
  );
  await page.getByRole("button", { name: "Unblock", exact: true }).click();
  const unblockDialog = page.getByRole("dialog", {
    name: "Unblock bookings · Neha Verma",
  });
  await unblockDialog
    .getByLabel("Reason (3–1000 characters)")
    .fill("Verified accidental cancellations with customer");
  await unblockDialog.getByRole("button", { name: "Unblock customer" }).click();
  await expect(unblockDialog).toBeHidden();
  expect(unblockBody).toEqual({
    reason: "Verified accidental cancellations with customer",
  });

  // 2. App versions force update manager
  await page.goto("/settings");
  await page.getByRole("tab", { name: "App versions" }).click();
  await expect(page.getByText("1.4.0 (build 50)")).toBeVisible();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const versionDialog = page.getByRole("dialog", {
    name: /Edit app version/,
  });
  await versionDialog
    .getByLabel("Min supported version (FORCE below)")
    .fill("1.5.0");
  await versionDialog.getByLabel("Min supported build (optional)").fill("60");
  await versionDialog.getByLabel("Latest version (SOFT below)").fill("1.6.0");
  await versionDialog.getByLabel("Latest build (optional)").fill("70");
  await versionDialog
    .getByLabel("Audit reason (required, 3–500 characters)")
    .fill("Enforce PR #34 minimum driver build");
  await versionDialog
    .getByRole("button", { name: "Save version rule" })
    .click();
  await expect(versionDialog).toBeHidden();
  expect(versionUpdateBody).toMatchObject({
    min_supported_version: "1.5.0",
    min_supported_build: 60,
    latest_version: "1.6.0",
    latest_build: 70,
    reason: "Enforce PR #34 minimum driver build",
  });

  // 3. Signed file URLs proxy route is allowed (not rejected with 403 PATH_NOT_ALLOWED)
  const fileProxyResp = await request.get("/api/v1/files/dummy-token");
  const fileProxyJson = (await fileProxyResp.json().catch(() => ({}))) as {
    code?: string;
  };
  expect(fileProxyJson.code).not.toBe("PATH_NOT_ALLOWED");
});
