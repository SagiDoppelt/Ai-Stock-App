/**
 * Main user journey of the personal investment companion, end to end against
 * a production build with a real (embedded) database:
 * sign up -> add NVDA -> pick AI + Semiconductors -> personalised feed ->
 * one item relevant, one not -> reload -> feedback persisted -> ranking changed
 * -> an adjacent topic is suggested. Every step is checked against the backend.
 */
import { expect, test, type Page } from "@playwright/test";

interface FeedRow {
  item: { id: string; topics: string[]; symbols: string[]; title: string };
  components: { feedback: number };
  vote: string | null;
}
interface FeedJson {
  feed: FeedRow[];
  important: FeedRow[];
  suggestions: { topicId: string; reason: string }[];
}

async function getFeed(page: Page): Promise<FeedJson> {
  const res = await page.request.get("/api/feed");
  expect(res.ok()).toBeTruthy();
  return res.json();
}

test("personalised feed learns from feedback and suggests adjacent topics", async ({ page }) => {
  test.setTimeout(120_000);
  // 1. Sign up (a new user is signed in right away).
  const email = `journey-${Date.now()}@example.test`;
  await page.goto("/sign-in?next=/portfolio");
  await page.getByRole("button", { name: "אין לכם חשבון? צרו חשבון חדש" }).click();
  await page.locator('input[name="name"]').fill("Journey");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill("journey-password-123");
  await page.getByRole("button", { name: "יצירת חשבון", exact: true }).click();
  await expect(page).toHaveURL(/\/portfolio$/);

  // 2. Add NVDA to the portfolio (price entered by the user; no market price is invented).
  await page.getByRole("button", { name: "יצירה" }).click();
  await page.locator('input[name="symbol"]').fill("NVDA");
  await page.locator('input[name="quantity"]').fill("10");
  await page.locator('input[name="price"]').fill("120");
  await page.getByRole("button", { name: "הוספה", exact: true }).click();
  await expect(page.getByRole("cell", { name: "NVDA" }).first()).toBeVisible();
  const { portfolios } = await (await page.request.get("/api/portfolios")).json();
  const txs = await (await page.request.get(`/api/portfolios/${portfolios[0].id}/transactions`)).json();
  expect(JSON.stringify(txs)).toContain("NVDA");

  // 3. Select AI and Semiconductors as interests.
  await page.goto("/interests");
  const picker = page.getByTestId("topic-picker");
  for (const label of ["בינה מלאכותית", "מוליכים למחצה (שבבים)"]) {
    const done = page.waitForResponse((r) => r.url().endsWith("/api/interests") && r.request().method() === "POST" && r.ok());
    await picker.getByRole("button", { name: label }).click();
    await done;
  }
  const interests = await (await page.request.get("/api/interests")).json();
  expect(interests.interests.map((i: { value: string }) => i.value).sort()).toEqual(["ai", "semiconductors"]);

  // 4. Receive a personalised feed.
  await page.goto("/");
  await expect(page.getByTestId("feed")).toBeVisible();
  const before = await getFeed(page);
  expect(before.feed.length).toBeGreaterThan(3);
  const all = [...before.important, ...before.feed];
  // NVDA's topics (AI, semiconductors) make related items rank as personal.
  const relevant = before.feed.find((r) => r.item.topics.includes("semiconductors"))!;
  expect(relevant, "a semiconductor item").toBeTruthy();
  const overlaps = (r: FeedRow, topics: string[]) => r.item.topics.some((t) => topics.includes(t));
  const irrelevant = before.feed.find((r) => r.item.topics.length > 0 && !overlaps(r, relevant.item.topics))!;
  expect(irrelevant, "an item unrelated to the relevant one").toBeTruthy();
  const negTopic = irrelevant.item.topics[0];
  const sameTopicAsIrrelevant = all.find((r) => r.item.id !== irrelevant.item.id && r.item.topics.includes(negTopic) && !overlaps(r, relevant.item.topics));

  // 5 + 6. Mark one relevant and one irrelevant, through the UI.
  for (const [id, label] of [
    [relevant.item.id, "כן"],
    [irrelevant.item.id, "לא"],
  ] as const) {
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/feedback") && r.ok());
    await page.locator(`[data-content-id="${id}"]`).getByRole("button", { name: label, exact: true }).click();
    await saved;
  }
  await expect(page.locator(`[data-content-id="${irrelevant.item.id}"]`)).toHaveAttribute("data-vote", "no");

  // 7. Refresh the application.
  await page.reload();
  await expect(page.getByTestId("feed")).toBeVisible();

  // 8. Feedback remains saved (rendered from the database after reload).
  await expect(page.locator(`[data-content-id="${relevant.item.id}"]`)).toHaveAttribute("data-vote", "yes");
  await expect(page.locator(`[data-content-id="${irrelevant.item.id}"]`)).toHaveCount(0);

  // 9. The ranking reflects the new preferences.
  const after = await getFeed(page);
  const afterAll = [...after.important, ...after.feed];
  const relatedToRelevant = afterAll.find((r) => r.item.id !== relevant.item.id && r.item.topics.some((t) => relevant.item.topics.includes(t)));
  expect(relatedToRelevant!.components.feedback).toBeGreaterThan(0.5);
  if (sameTopicAsIrrelevant) {
    const again = afterAll.find((r) => r.item.id === sameTopicAsIrrelevant.item.id);
    if (again) expect(again.components.feedback).toBeLessThan(0.5);
  }
  expect(afterAll.some((r) => r.item.id === irrelevant.item.id)).toBe(false);
  await page.goto("/interests");
  await expect(page.getByTestId("learned-list").locator(`[data-key="${negTopic}"]`)).toBeVisible();

  // 10. The application suggests an adjacent topic, with the reason.
  expect(after.suggestions.length).toBeGreaterThan(0);
  expect(["data_centers", "semi_equipment", "cloud", "cybersecurity", "geopolitics"]).toContain(after.suggestions[0].topicId);
  await page.goto("/");
  const suggestion = page.getByTestId("topic-suggestions").locator("li[data-topic-id]").first();
  await expect(suggestion).toBeVisible();
  await expect(suggestion.getByRole("button", { name: "עקוב" })).toBeVisible();
});

test("feed and feedback APIs require sign-in", async ({ request }) => {
  expect((await request.get("/api/feed")).status()).toBe(401);
  expect((await request.post("/api/feedback", { data: { contentId: "x", vote: "yes" } })).status()).toBe(401);
  expect((await request.get("/api/interests")).status()).toBe(401);
});
