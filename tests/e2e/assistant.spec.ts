/** In-app assistant against a production build, with the model replaced by mock-anthropic.mjs. */
import { expect, test, type Page } from "@playwright/test";

async function heldSymbols(page: Page): Promise<string[]> {
  const { portfolios } = await (await page.request.get("/api/portfolios")).json();
  if (!portfolios.length) return [];
  const { transactions } = await (await page.request.get(`/api/portfolios/${portfolios[0].id}/transactions`)).json();
  return transactions.map((t: { symbol: string }) => t.symbol);
}

test("the assistant requires sign-in", async ({ page }) => {
  expect((await page.request.get("/api/assistant")).status()).toBe(401);
  expect((await page.request.post("/api/assistant", { data: { message: "hi" } })).status()).toBe(401);
  await page.goto("/");
  await page.getByRole("button", { name: "שאל את העוזר" }).click();
  await expect(page.getByText("כדי לשאול את העוזר צריך להתחבר.")).toBeVisible();
});

test("the assistant answers, and changes data only after confirmation", async ({ page }) => {
  await page.goto("/sign-in?next=/portfolio");
  await page.getByRole("button", { name: "אין לכם חשבון? צרו חשבון חדש" }).click();
  await page.locator('input[name="name"]').fill("Helper");
  await page.locator('input[name="email"]').fill(`assistant-${Date.now()}@example.test`);
  await page.locator('input[name="password"]').fill("assistant-password-123");
  await page.getByRole("button", { name: "יצירת חשבון", exact: true }).click();
  // The sign-in address also ends with "/portfolio" (?next=), so match the path itself.
  await expect(page).toHaveURL((u) => u.pathname === "/portfolio");

  await page.getByRole("button", { name: "שאל את העוזר" }).click();
  const panel = page.getByRole("dialog", { name: "העוזר שלי" });
  await expect(panel.getByTestId("assistant-remaining")).toHaveText("נשארו היום 30 מתוך 30 הודעות");
  const ask = async (q: string) => {
    await panel.getByLabel("שאלה לעוזר").fill(q);
    await panel.getByRole("button", { name: "שליחה" }).click();
  };

  // A question: answered without a card.
  await ask("מה מצב התיק שלי?");
  await expect(panel.locator('[data-role="assistant"]')).toHaveCount(1);
  await expect(panel.locator('[data-role="assistant"]')).toContainText("תשובת בדיקה");
  await expect(panel.getByTestId("assistant-action")).toHaveCount(0);
  await expect(panel.getByTestId("assistant-remaining")).toHaveText("נשארו היום 29 מתוך 30 הודעות");

  // Add: nothing changes until the user confirms.
  await ask("הוסף X-CHIP ב-120");
  const cards = panel.getByTestId("assistant-action");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("120$");
  expect(await heldSymbols(page)).toEqual([]);
  await cards.first().getByRole("button", { name: "אישור" }).click();
  await expect(cards.first()).toContainText("בוצע");
  expect(await heldSymbols(page)).toEqual(["X-CHIP"]);
  // The page behind the panel updates by itself.
  await expect(page.locator("main").getByRole("cell", { name: "X-CHIP" }).first()).toBeVisible();

  // Delete, then cancel: the holding stays.
  await ask("תמחק X-CHIP");
  await expect(cards).toHaveCount(2);
  await cards.nth(1).getByRole("button", { name: "ביטול" }).click();
  await expect(cards.nth(1)).toContainText("בוטל");
  expect(await heldSymbols(page)).toEqual(["X-CHIP"]);

  // AI explanations elsewhere are one bottom line with a few facts.
  await page.goto("/stocks/X-CHIP");
  await page.getByRole("button", { name: /יצירת סיכום מחקר/ }).click();
  const insight = page.getByTestId("ai-insight");
  await expect(insight).toContainText("שורה תחתונה לבדיקה.");
  await expect(insight).toContainText("חיובי");
  await expect(insight.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "שאל את העוזר" }).click();

  // The conversation is saved and opens in full size.
  await panel.getByRole("link", { name: "מסך מלא" }).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.getByTestId("assistant-action")).toHaveCount(2);
  await page.screenshot({ path: "test-results/assistant.png" });
});
