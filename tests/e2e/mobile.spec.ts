/** Phone layout and home-screen installation. */
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });

test("the main screens fit a phone", async ({ page }) => {
  test.setTimeout(180_000);
  const screens = ["/", "/portfolio", "/explore", "/interests", "/market", "/opportunities", "/news", "/discover", "/fundamentals", "/technical", "/reports", "/watchlist", "/settings", "/assistant", "/sign-in", "/stocks/X-CHIP"];
  const tooWide: string[] = [];
  for (const path of screens) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (extra > 1 || (await page.evaluate(() => window.innerWidth)) > 376) tooWide.push(`${path} (+${extra})`);
    await page.screenshot({ path: `test-results/mobile${path === "/" ? "-home" : path.replaceAll("/", "-")}.png` });
  }
  expect(tooWide).toEqual([]);
});

test("the site can be installed on the home screen", async ({ page }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await page.request.get(href!)).json();
  expect(manifest).toMatchObject({ lang: "he", dir: "rtl", display: "standalone", start_url: "/" });
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).headers()["content-type"]).toBe("image/png");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "StockScope");
});
