import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * E2E tests run against the app in Demo Mode (no provider keys) with an
 * isolated embedded database, so they never touch real accounts or data.
 * Set PW_CHROME_PATH to use an already-installed Chrome instead of the
 * Playwright-managed browser (npx playwright install chromium).
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const MOCK_AI_PORT = PORT + 1;

const ACCESS_PORT = PORT + 2;

const appEnv = (port: number, dir: string) => ({
  DATA_MODE: "demo",
  // The AI is a local mock, so tests never make paid calls even when .env.local has a real key.
  ANTHROPIC_API_KEY: "e2e-mock-key",
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${MOCK_AI_PORT}`,
  AI_PROVIDER: "anthropic",
  ASSISTANT_DAILY_LIMIT: "30",
  ASSISTANT_GLOBAL_DAILY_LIMIT: "100000",
  AI_EXPLAIN_GLOBAL_DAILY_LIMIT: "100000",
  ALLOW_SIGNUP: "true",
  ALLOWED_EMAILS: "",
  OWNER_EMAILS: "",
  ADMIN_USER_IDS: "",
  // Test-only: production build with an embedded throwaway database and a fixed secret.
  ALLOW_EMBEDDED_DB: "true",
  DATABASE_URL: "",
  BETTER_AUTH_SECRET: "e2e-only-secret-not-for-production-0123456789",
  PGLITE_DIR: path.join(os.tmpdir(), dir),
  BETTER_AUTH_URL: `http://localhost:${port}`,
});

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    launchOptions: process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : undefined,
  },
  webServer: [
    {
      command: "node tests/e2e/mock-anthropic.mjs",
      url: `http://127.0.0.1:${MOCK_AI_PORT}`,
      reuseExistingServer: !process.env.CI,
      env: { MOCK_ANTHROPIC_PORT: String(MOCK_AI_PORT) },
    },
    {
      command: process.env.E2E_SKIP_BUILD ? `npx next start -p ${PORT}` : `npx next build && npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      timeout: 400_000,
      reuseExistingServer: !process.env.CI,
      // Tests create their own accounts and also browse signed out. Approval has its own server below.
      env: { ...appEnv(PORT, "stockscope-pglite-e2e"), REQUIRE_APPROVAL: "false" },
    },
    {
      // Same build with production's default access rules, and a database that already has an owner.
      command: `node tests/e2e/seed-access.mjs && npx next start -p ${ACCESS_PORT}`,
      url: `http://localhost:${ACCESS_PORT}/api/health`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      env: { ...appEnv(ACCESS_PORT, "stockscope-pglite-e2e-access"), REQUIRE_APPROVAL: "", // Pasted the way a person might: quotes, capitals and an invisible direction mark.
        OWNER_EMAILS: '"\u200eOwner@Example.test"', CRON_SECRET: "e2e-cron-secret" },
    },
  ],
});
