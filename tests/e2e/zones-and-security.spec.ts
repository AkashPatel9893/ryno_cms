import { expect, test } from "@playwright/test";
import { mockSignedInSession, mockWorkspacePayload } from "./helpers";

test("applies strict VAPT security headers and blocks proxy traversal / disallowed paths / CSRF", async ({
  request,
}) => {
  const home = await request.get("/");
  expect(home.status()).toBe(200);
  const headers = home.headers();
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["strict-transport-security"]).toContain("max-age=63072000");
  expect(headers["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(headers["content-security-policy"]).toContain(
    "https://*.tile.openstreetmap.org",
  );

  // Traversal segments (literal `..` and double-encoded `%252e%252e`) rejected with 400 INVALID_PATH.
  const dotDotSegment = await request.get("/api/v1/admin/foo..bar");
  expect(dotDotSegment.status()).toBe(400);
  expect(await dotDotSegment.json()).toMatchObject({ code: "INVALID_PATH" });

  const doubleEncoded = await request.get("/api/v1/admin/%252e%252e/secret");
  expect(doubleEncoded.status()).toBe(400);
  expect(await doubleEncoded.json()).toMatchObject({ code: "INVALID_PATH" });

  // Single-encoded `/admin/%2e%2e/secret` is normalized and still blocked (400 or 403, never proxied).
  const normalizedTraversal = await request.get("/api/v1/admin/%2e%2e/secret");
  expect([400, 403]).toContain(normalizedTraversal.status());

  // Non-allowlisted first segment rejected with 403 PATH_NOT_ALLOWED.
  const disallowed = await request.get("/api/v1/internal/health");
  expect(disallowed.status()).toBe(403);
  expect(await disallowed.json()).toMatchObject({ code: "PATH_NOT_ALLOWED" });

  // Cross-origin CSRF blocked on BFF auth route.
  const csrf = await request.post("/api/auth/refresh", {
    headers: { Origin: "https://evil.example" },
  });
  expect(csrf.status()).toBe(403);
  expect(await csrf.json()).toMatchObject({ code: "CSRF_ORIGIN_MISMATCH" });

  // Missing HttpOnly refresh cookie returns 401 NO_SESSION.
  const unauth = await request.post("/api/auth/refresh");
  expect(unauth.status()).toBe(401);
  expect(await unauth.json()).toMatchObject({ code: "NO_SESSION" });
});

test("blocks javascript: URLs in claim photos while rendering safe https URLs", async ({
  page,
}) => {
  await mockSignedInSession(page);
  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({ json: mockWorkspacePayload() });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/safety/incidents"))
      return route.fulfill({
        json: { items: [], next_cursor: null, total_count: 0 },
      });
    if (path.endsWith("/claims"))
      return route.fulfill({
        json: {
          items: [
            {
              id: "claim-1",
              claim_number: "CLM-101",
              claim_type: "DAMAGED",
              status: "SUBMITTED",
              order_id: "ord-1",
              order_number: "ORD-101",
              customer_phone_masked: "+91******1234",
              claimed_amount: "500.00",
              decided_amount: null,
              created_at: "2026-11-03T00:00:00Z",
              decided_at: null,
            },
          ],
          next_cursor: null,
          total_count: 1,
        },
      });
    if (path.endsWith("/claims/claim-1"))
      return route.fulfill({
        json: {
          id: "claim-1",
          claim_number: "CLM-101",
          claim_type: "DAMAGED",
          status: "SUBMITTED",
          order_id: "ord-1",
          order_number: "ORD-101",
          customer_phone_masked: "+91******1234",
          claimed_amount: "500.00",
          decided_amount: null,
          created_at: "2026-11-03T00:00:00Z",
          decided_at: null,
          description: "Box crushed in transit",
          decision_reason: null,
          customer: { name: "Kiran", phone_masked: "+91******1234" },
          order: {
            order_number: "ORD-101",
            status: "DELIVERED",
            completed_at: "2026-11-03T00:00:00Z",
          },
          photos: [
            { upload_id: "bad-1", url: "javascript:alert(1)" },
            {
              upload_id: "bad-2",
              url: "data:text/html,<script>alert(1)</script>",
            },
            {
              upload_id: "good-1",
              url: "https://cdn.example.com/claim-photo.jpg",
            },
          ],
          version: 1,
          history: [],
        },
      });
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto("/safety");
  await page.getByRole("tab", { name: /Goods claims/ }).click();
  await expect(page.getByText("Box crushed in transit")).toBeVisible();
  const photoLinks = page.locator(".claim-photos a");
  await expect(photoLinks).toHaveCount(1);
  await expect(photoLinks.first()).toHaveAttribute(
    "href",
    "https://cdn.example.com/claim-photo.jpg",
  );
});

test("supports interactive Leaflet polygon drawing for Add Zone and Edit Zone Boundary", async ({
  page,
}) => {
  await mockSignedInSession(page);
  let createdPayload: unknown = null;
  let updatedBoundaryPayload: unknown = null;

  await page.route("https://tile.openstreetmap.org/**", (route) =>
    route.fulfill({ status: 204, body: "" }),
  );
  await page.route("**/api/v1/admin/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({ json: mockWorkspacePayload() });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/live/drivers"))
      return route.fulfill({ json: { items: [], truncated: false } });
    if (
      path.endsWith("/markets/mkt-blr/zones") &&
      route.request().method() === "GET"
    )
      return route.fulfill({
        json: [
          {
            id: "zone-1",
            market_id: "mkt-blr",
            name: "Koramangala",
            zone_type: "SERVICEABLE",
            priority: 10,
            is_active: true,
            boundary: [
              [12.935, 77.61],
              [12.945, 77.635],
              [12.925, 77.635],
            ],
          },
        ],
      });
    if (
      path.endsWith("/markets/mkt-blr/zones") &&
      route.request().method() === "POST"
    ) {
      createdPayload = route.request().postDataJSON();
      return route.fulfill({ json: { id: "zone-2" } });
    }
    if (
      path.endsWith("/zones/zone-1/boundary") &&
      route.request().method() === "PUT"
    ) {
      updatedBoundaryPayload = route.request().postDataJSON();
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ status: 404, json: {} });
  });

  await page.goto("/zones");
  await expect(page.getByText("Koramangala")).toBeVisible();

  // Add Zone: click interactive Leaflet map 3 times, verify textarea & undo/clear sync.
  const addCard = page
    .getByRole("heading", { name: "Add zone" })
    .locator("xpath=ancestor::section[contains(@class, 'dash-card')]");
  const addMap = addCard.locator(".zone-polygon-map.leaflet-container");
  await expect(addMap).toBeVisible();
  await addMap.scrollIntoViewIfNeeded();

  await addMap.click({ position: { x: 80, y: 80 } });
  await addMap.click({ position: { x: 200, y: 90 } });
  await addMap.click({ position: { x: 150, y: 190 } });
  const addTextarea = addCard.locator("textarea");
  await expect
    .poll(async () => (await addTextarea.inputValue()).split("\n").length)
    .toBe(3);
  await expect(addCard.getByText("3 vertices · polygon closed")).toBeVisible();

  // Undo last point removes 3rd vertex; clicking map adds it back.
  await addCard.getByRole("button", { name: "Undo last point" }).click();
  await expect
    .poll(async () => (await addTextarea.inputValue()).split("\n").length)
    .toBe(2);
  await addMap.click({ position: { x: 150, y: 190 } });
  await expect
    .poll(async () => (await addTextarea.inputValue()).split("\n").length)
    .toBe(3);

  await addCard.getByLabel("Zone name").fill("Hebbal");
  await addCard.getByRole("button", { name: "Add zone" }).click();
  await expect.poll(() => createdPayload).not.toBeNull();
  expect(createdPayload).toMatchObject({
    name: "Hebbal",
    zone_type: "SERVICEABLE",
    priority: 0,
  });

  // Edit Zone Boundary modal: opens with existing 3 vertices, supports Clear + paste + Save shape.
  await page.getByRole("button", { name: "Shape", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "Change the shape of Koramangala",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.locator(".zone-polygon-map.leaflet-container"),
  ).toBeVisible();
  await expect(dialog.getByText("3 vertices · polygon closed")).toBeVisible();

  await dialog.getByRole("button", { name: "Clear shape" }).click();
  await expect(dialog.locator("textarea")).toHaveValue("");
  await dialog
    .locator("textarea")
    .fill("12.9300, 77.6100\n12.9500, 77.6400\n12.9200, 77.6400");
  await expect(dialog.getByText("3 vertices · polygon closed")).toBeVisible();
  await dialog
    .getByLabel("Reason (required, 3–500 characters)")
    .fill("Updated service boundary");
  await dialog.getByRole("button", { name: "Save shape" }).click();
  await expect(dialog).toBeHidden();
  expect(updatedBoundaryPayload).toEqual({
    boundary: [
      [12.93, 77.61],
      [12.95, 77.64],
      [12.92, 77.64],
    ],
    reason: "Updated service boundary",
  });
});
