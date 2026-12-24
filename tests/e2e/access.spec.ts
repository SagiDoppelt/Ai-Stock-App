/** Production access rules: only accounts the owner approved can use the site. */
import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";

const BASE = `http://localhost:${Number(process.env.E2E_PORT ?? 3100) + 2}`;
test.use({ baseURL: BASE });
test.describe.configure({ mode: "serial" });

/** Every route in the app, read from disk so that a new page or API is covered without editing this file. */
function routes(file: string): string[] {
  const root = path.resolve("src/app");
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((f) => path.basename(f) === file)
    .map((f) => `/${path.dirname(f).replaceAll("\\", "/")}`.replace("/.", "/"))
    .map((r) => r.replace("[symbol]", "X-CHIP").replace(/\[[^\]]+\]/g, "x"));
}
const PAGES = routes("page.tsx").filter((r) => !["/", "/sign-in", "/access"].includes(r));
const APIS = routes("route.ts").filter((r) => !/^\/api\/(auth|cron|health)/.test(r));

async function signUp(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "אין לכם חשבון? צרו חשבון חדש" }).click();
  await expect(page.getByText("בעל האתר צריך לאשר את החשבון")).toBeVisible();
  await page.locator('input[name="name"]').fill("Tester");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill("e2e-password-123");
  await page.getByRole("button", { name: "יצירת חשבון", exact: true }).click();
}

async function ownerPage(browser: Browser) {
  const page = await (await browser.newContext({ baseURL: BASE })).newPage();
  await page.goto("/sign-in?next=/settings");
  await page.locator('input[name="email"]').fill("owner@example.test");
  await page.locator('input[name="password"]').fill("e2e-password-123");
  await page.getByRole("button", { name: "התחברות", exact: true }).click();
  await expect(page.getByText("ניהול משתמשים")).toBeVisible();
  return page;
}

async function expectBlocked(request: APIRequestContext, status: 401 | 403, pageTarget: string) {
  const wrong: string[] = [];
  for (const url of APIS)
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
      const res = await request.fetch(url, { method, data: method === "GET" ? undefined : {} });
      if (res.status() !== status) wrong.push(`${method} ${url}: ${res.status()}`);
    }
  for (const url of [...PAGES, "/stocks/X.png"])
    for (const headers of [{}, { RSC: "1" }] as Record<string, string>[]) {
      const res = await request.get(url, { headers, maxRedirects: 0 });
      const to = res.headers()["location"] ?? "";
      if (res.status() !== 307 || new URL(to, BASE).pathname !== pageTarget) wrong.push(`${url}: ${res.status()} ${to}`);
    }
  expect(wrong).toEqual([]);
}

test("signed-out visitors get only the welcome page and sign-in", async ({ page, request }) => {
  test.setTimeout(120_000);
  expect(PAGES.length).toBeGreaterThan(12);
  expect(APIS.length).toBeGreaterThan(20);
  await expectBlocked(request, 401, "/sign-in");
  await page.goto("/");
  await expect(page.getByRole("link", { name: "התחברות או הרשמה" })).toBeVisible();
  await page.goto("/market");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fmarket$/);
});

test("the health check says nothing about the setup", async ({ request }) => {
  expect(await (await request.get("/api/health")).json()).toEqual({ status: "ok" });
});

test("health, scheduled jobs and phone installation files stay reachable", async ({ request }) => {
  for (const url of ["/api/health", "/manifest.webmanifest", "/icons/icon-192.png", "/icon.png", "/apple-icon.png", "/api/auth/get-session"]) expect((await request.get(url, { maxRedirects: 0 })).status(), url).toBe(200);
  expect((await request.get("/api/cron/reports?kind=pre_market")).status()).toBe(401);
  // Past the secret: an invalid kind is a bad request, so no report is generated.
  expect((await request.get("/api/cron/reports?kind=none", { headers: { Authorization: "Bearer e2e-cron-secret" } })).status()).toBe(400);
});

test("an account waits, is approved, and loses access when revoked", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await signUp(page, "tester@example.test");
  await expect(page.getByRole("heading", { name: "החשבון נוצר וממתין לאישור" })).toBeVisible();
  await expect(page.getByRole("button", { name: "שאל את העוזר" })).toHaveCount(0);
  await page.screenshot({ path: "test-results/access-pending.png" });
  await expectBlocked(page.request, 403, "/access");
  expect((await page.request.get("/", { maxRedirects: 0 })).headers()["location"]).toContain("/access");

  const owner = await ownerPage(browser);
  await expect(owner.getByRole("link", { name: /הגדרות/ })).toContainText("1");
  // Also after opening the site directly, with the menu group closed.
  await owner.goto("/");
  await expect(owner.locator("aside summary").getByLabel("1 ממתינים לאישור")).toBeVisible();
  await owner.goto("/settings");
  await expect(owner.getByText("חיבורי נתונים")).toBeVisible();
  await expect(owner.getByTestId("accounts-pending")).toBeVisible();
  await owner.screenshot({ path: "test-results/access-admin.png" });
  await owner.getByTestId("accounts-pending").getByRole("button", { name: "אישור Tester" }).click();
  await expect(owner.getByTestId("accounts-approved")).toContainText("tester@example.test");

  await page.getByRole("button", { name: "בדיקה שוב" }).click();
  await expect(page.getByRole("heading", { name: /שלום Tester/ })).toBeVisible();
  expect((await page.request.get("/api/quotes?symbols=X-CHIP")).status()).toBe(200);

  // Approved, but not an admin.
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "שמירת העדפות" })).toBeVisible();
  await expect(page.locator("dd", { hasText: "tester@example.test" })).toBeVisible();
  // Not in the page source either, which includes data sent for client components.
  const source = await (await page.request.get("/settings")).text();
  for (const secret of ["ניהול משתמשים", "חיבורי נתונים", "CRON_SECRET", "Financial Modeling Prep", "claude-"]) expect(source, secret).not.toContain(secret);
  await expect(page.getByText(/ניהול משתמשים|חיבורי נתונים/)).toHaveCount(0);
  await expect(page.getByText("owner@example.test")).toHaveCount(0);
  expect((await page.request.get("/api/admin/users")).status()).toBe(403);
  expect((await page.request.patch("/api/admin/users/e2e-owner", { data: { status: "rejected" } })).status()).toBe(403);

  // An admin account cannot be locked out from the page.
  expect((await owner.request.patch("/api/admin/users/e2e-owner", { data: { status: "rejected" } })).status()).toBe(422);
  expect((await owner.request.patch("/api/admin/users/nobody", { data: { status: "approved" } })).status()).toBe(404);

  await owner.getByTestId("accounts-approved").getByRole("button", { name: "ביטול גישה Tester" }).click();
  await expect(owner.getByTestId("accounts-rejected")).toContainText("tester@example.test");
  await page.goto("/portfolio");
  await expect(page.getByRole("heading", { name: "אין לחשבון הזה גישה" })).toBeVisible();
  expect((await page.request.get("/api/portfolios")).status()).toBe(403);
});

test("a stranger cannot register with the owner's address", async ({ page }) => {
  await signUp(page, "Owner@example.test");
  await expect(page.getByText("כבר קיים חשבון עם האימייל הזה.")).toBeVisible();
  expect((await page.request.get("/api/admin/users")).status()).toBe(401);
});
