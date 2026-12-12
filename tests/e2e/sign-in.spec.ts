import { test, expect } from "@playwright/test";
import { mockSignedOutSession, mockWorkspacePayload } from "./helpers";

test("validates work email and password before calling /api/auth/login", async ({
  page,
}) => {
  await mockSignedOutSession(page);
  let requests = 0;
  await page.route("**/api/auth/login", async (route) => {
    requests++;
    await route.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("#email-error")).toHaveText(
    "Enter your work email.",
  );
  await expect(page.locator("#password-error")).toHaveText(
    "Enter your password.",
  );
  expect(requests).toBe(0);
});

test("signs in with email and password, keeps tokens out of localStorage, and signs out", async ({
  page,
}) => {
  await mockSignedOutSession(page);
  let loggedOut = false;

  await page.route("**/api/auth/login", async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      email: "admin@ryno.in",
      password: "StrongPassword!123",
      device: { platform: "WEB" },
    });
    await route.fulfill({
      json: { access_token: "test-token", must_change_password: false },
    });
  });
  await page.route("**/api/auth/logout", async (route) => {
    loggedOut = true;
    await route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({
        json: mockWorkspacePayload({ name: "Test Admin" }),
      });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    return route.fulfill({
      status: 503,
      json: { message: "Unavailable in this test" },
    });
  });

  await page.goto("/");
  await page.getByLabel("Work email").fill("admin@ryno.in");
  await page.getByLabel("Password").fill("StrongPassword!123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("button", { name: "Open admin account" }),
  ).toBeVisible();

  // Tokens must stay strictly in memory / HttpOnly cookie — never in localStorage.
  expect(
    await page.evaluate(() => ({
      access: localStorage.getItem("ryno_admin_access_token"),
      refresh: localStorage.getItem("ryno_admin_refresh_token"),
    })),
  ).toEqual({ access: null, refresh: null });

  await page.evaluate(() => {
    const state = window as typeof window & { sessionFlashed?: boolean };
    state.sessionFlashed = false;
    new MutationObserver(() => {
      if (document.body.textContent?.includes("Checking your session…"))
        state.sessionFlashed = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("link", { name: "Orders", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Orders", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { sessionFlashed?: boolean }).sessionFlashed,
    ),
  ).toBe(false);

  const account = page.getByRole("button", { name: "Open admin account" });
  await account.click();
  await expect(page.getByRole("menu")).toContainText("Test Admin");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(account).toBeFocused();

  await account.click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(loggedOut).toBe(true);
  expect(
    await page.evaluate(() => localStorage.getItem("ryno_admin_access_token")),
  ).toBeNull();
});

test("enforces forced password change when login returns must_change_password", async ({
  page,
}) => {
  await mockSignedOutSession(page);
  let changePayload: unknown = null;

  await page.route("**/api/auth/login", async (route) => {
    await route.fulfill({
      json: { access_token: "temp-token", must_change_password: true },
    });
  });
  await page.route("**/api/auth/change-password", async (route) => {
    expect(route.request().headers()["authorization"]).toBe(
      "Bearer temp-token",
    );
    changePayload = route.request().postDataJSON();
    await route.fulfill({
      json: { access_token: "fresh-token", must_change_password: false },
    });
  });
  await page.route("**/api/v1/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspace"))
      return route.fulfill({ json: mockWorkspacePayload() });
    if (path.endsWith("/alerts")) return route.fulfill({ json: { items: [] } });
    return route.fulfill({
      status: 503,
      json: { message: "Unavailable in this test" },
    });
  });

  await page.goto("/");
  await page.getByLabel("Work email").fill("newadmin@ryno.in");
  await page.getByLabel("Password").fill("TempPass123!");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("heading", { name: "Set a new password" }),
  ).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill("short");
  await page.getByLabel("Confirm new password").fill("mismatch");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.locator("#new-error")).toHaveText(
    "Use at least 10 characters.",
  );
  await expect(page.locator("#confirm-error")).toHaveText(
    "The passwords don't match.",
  );

  await page
    .getByLabel("New password", { exact: true })
    .fill("BrandNewPassword!2026");
  await page.getByLabel("Confirm new password").fill("BrandNewPassword!2026");
  await page.getByRole("button", { name: "Save and continue" }).click();

  await expect(
    page.getByRole("button", { name: "Open admin account" }),
  ).toBeVisible();
  expect(changePayload).toEqual({
    current_password: "TempPass123!",
    new_password: "BrandNewPassword!2026",
  });
});

test("sign-in fits on a narrow screen", async ({ page }) => {
  await mockSignedOutSession(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Work email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("removes credentials from the URL and preserves other parameters", async ({
  page,
}) => {
  await mockSignedOutSession(page);
  await page.goto(
    "/?email=admin@ryno.in&password=secret123&view=dashboard#overview",
  );
  await expect(page).toHaveURL(/\?view=dashboard#overview$/);
  await expect(page.locator("form.login-card")).toHaveAttribute(
    "method",
    "post",
  );
});

test("does not render the sign-in form before checking the session", async ({
  request,
}) => {
  const response = await request.get("/");
  const html = await response.text();
  expect(html).toContain("Checking your session");
  expect(html).not.toContain('aria-labelledby="login-title"');
});
