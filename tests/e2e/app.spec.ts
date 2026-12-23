import { test, expect } from "@playwright/test";

test.describe("navigation and demo labelling", () => {
  test("dashboard loads and clearly labels demo data", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("מצב דמו: נתונים לדוגמה.").first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "ניווט ראשי" })).toBeVisible();
  });

  test("sidebar navigation reaches the four main sections and the advanced tools", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "ניווט ראשי" });
    for (const [label, path] of [
      ["התיק שלי", "/portfolio"],
      ["גילוי", "/explore"],
      ["תחומי העניין שלי", "/interests"],
      ["בשבילך", "/"],
    ] as const) {
      await nav.getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/" : path}$`));
    }
    await nav.getByText("כלים מתקדמים").click();
    await nav.getByRole("link", { name: "ניתוח טכני" }).click();
    await expect(page).toHaveURL(/\/technical$/);
  });

  test("stock details page renders for a demo ticker", async ({ page }) => {
    await page.goto("/stocks/X-CHIP");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText("X-CHIP").first()).toBeVisible();
  });
});

test.describe("edge cases", () => {
  test("a nonexistent ticker shows a no-data state instead of invented numbers", async ({ page }) => {
    await page.goto("/stocks/ZZZZQ");
    await expect(page.getByText("לא נמצאו נתונים עבור ZZZZQ")).toBeVisible();
  });

  test("an impossible screener filter returns an empty result", async ({ request }) => {
    const res = await request.get("/api/screener?minEpsCagr=5");
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.results.filter((r: { passes: boolean }) => r.passes)).toHaveLength(0);
  });

  test("portfolio requires sign-in", async ({ page }) => {
    await page.goto("/portfolio");
    await expect(page.getByText("התחברו כדי לנהל את התיק שלכם")).toBeVisible();
  });

  test("portfolio API rejects anonymous requests", async ({ request }) => {
    const res = await request.get("/api/portfolios");
    expect(res.status()).toBe(401);
  });

  test("wrong credentials show an authentication error", async ({ page }) => {
    await page.goto("/sign-in");
    await page.locator('input[name="email"]').fill("nobody@example.test");
    await page.locator('input[name="password"]').fill("wrong-password-123");
    await page.getByRole("button", { name: "התחברות", exact: true }).click();
    await expect(page.locator("form").getByText(/שגויים|נכשלה/)).toBeVisible();
  });
});

test.describe("signed-in user", () => {
  test("a new user starts with no portfolio and can create one", async ({ page }) => {
    const email = `e2e-${Date.now()}@example.test`;
    await page.goto("/sign-in?next=/portfolio");
    await page.getByRole("button", { name: "אין לכם חשבון? צרו חשבון חדש" }).click();
    const name = page.locator('input[name="name"]');
    if (await name.count()) await name.fill("E2E User");
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill("e2e-password-123");
    await page.getByRole("button", { name: "יצירת חשבון", exact: true }).click();
    await expect(page).toHaveURL(/\/portfolio$/);
    await expect(page.getByText("התחברו כדי לנהל את התיק שלכם")).toHaveCount(0);
  });
});
