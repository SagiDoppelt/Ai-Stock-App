import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { fetchJson } from "@/lib/providers/http";
import { budgetStatus, databaseStore, isRefused, memoryStore, nextReset, resetLabel, runAsScan, setBudgetStore, withFallback, type BudgetStore } from "@/lib/providers/request-budget";

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle") });
  db = d as unknown as Db;
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

function stub(status = 200, body: unknown = [{ ok: 1 }]) {
  const f = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", f);
  return f;
}
const fmp = (n: number | string) => fetchJson("fmp", `https://fmp.test/${n}?apikey=secret`);

describe("FMP daily budget", () => {
  it("stops calling at the limit and says when it resets", async () => {
    vi.stubEnv("FMP_DAILY_LIMIT", "2");
    const f = stub();
    await fmp(1);
    await fmp(2);
    await expect(fmp(3)).rejects.toMatchObject({ kind: "quota_exhausted", message: expect.stringContaining(resetLabel()) });
    expect(f).toHaveBeenCalledTimes(2);
    expect((await budgetStatus()).fmp).toMatchObject({ used: 2, limit: 2, remaining: 0 });
  });

  it("serves repeated and simultaneous requests from one call", async () => {
    const f = stub();
    await Promise.all([fmp(1), fmp(1)]);
    await fmp(1);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("keeps half of the quota for pages when a scan runs", async () => {
    vi.stubEnv("FMP_DAILY_LIMIT", "4");
    const f = stub();
    const results = await runAsScan(() => Promise.allSettled([1, 2, 3, 4].map(fmp)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    await fmp(5);
    await fmp(6);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it("remembers data the plan does not include, until the limit is raised", async () => {
    const f = stub(402, {});
    await expect(fmp(1)).rejects.toMatchObject({ kind: "plan_limit" });
    await expect(fmp(1)).rejects.toMatchObject({ kind: "plan_limit" });
    expect(f).toHaveBeenCalledTimes(1);
    vi.stubEnv("FMP_DAILY_LIMIT", "5000");
    await expect(fmp(1)).rejects.toMatchObject({ kind: "plan_limit" });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("remembers a refusal for the stock, not for one date range, and can be looked up without a call", async () => {
    const f = stub(402, {});
    const url = (s: string, from: string) => `https://fmp.test/history?symbol=${s}&from=${from}&to=2026-12-23&apikey=secret`;
    await expect(fetchJson("fmp", url("AVGO", "2025-10-01"))).rejects.toMatchObject({ kind: "plan_limit" });
    await expect(fetchJson("fmp", url("AVGO", "2025-10-02"))).rejects.toMatchObject({ kind: "plan_limit" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(await isRefused("fmp", "https://fmp.test/history?symbol=AVGO&apikey=secret")).toBe(true);
    expect(await isRefused("fmp", "https://fmp.test/history?symbol=AAPL&apikey=secret")).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("does not cache temporary errors", async () => {
    stub(500, {});
    await expect(fmp(1)).rejects.toMatchObject({ kind: "unavailable" });
    stub();
    await expect(fmp(1)).resolves.toEqual([{ ok: 1 }]);
  });

  it("resets at the next UTC midnight", () => {
    expect(nextReset(new Date("2026-12-31T23:10:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("Finnhub per-minute limit", () => {
  it("refuses calls over the limit and allows them a minute later", async () => {
    vi.useFakeTimers();
    vi.stubEnv("FINNHUB_PER_MINUTE", "2");
    const f = stub();
    const fh = (n: number) => fetchJson("finnhub", `https://fh.test/${n}`);
    await fh(1);
    await fh(2);
    await expect(fh(3)).rejects.toMatchObject({ kind: "rate_limited" });
    vi.advanceTimersByTime(60_000);
    await fh(3);
    expect(f).toHaveBeenCalledTimes(3);
  });
});

describe("storage", () => {
  it("counts atomically in the database and respects both limits", async () => {
    const s = databaseStore(async () => db);
    const ok = await Promise.all(Array.from({ length: 8 }, () => s.reserve("fmp", "2026-12-23", 5, null)));
    expect(ok.filter(Boolean)).toHaveLength(5);
    expect(await s.reserve("fmp", "2026-12-24", 5, 1)).toBe(true);
    expect(await s.reserve("fmp", "2026-12-24", 5, 1)).toBe(false);
    expect(await s.reserve("fmp", "2026-12-24", 5, null)).toBe(true);
    expect(await s.usage("fmp", "2026-12-24")).toEqual({ used: 2, scanUsed: 1 });
  });

  it("stores responses without the API key and ignores expired ones", async () => {
    setBudgetStore(databaseStore(async () => db));
    stub();
    await fmp("stored");
    const rows = await db.select().from(schema.cachedMarketData);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain("secret");
    const s = databaseStore(async () => db);
    await s.write("old", "fmp", { value: 1 }, new Date(Date.now() - 1000));
    expect(await s.read("old")).toBeNull();
  });

  it("keeps enforcing the limit in memory when the database fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("FMP_DAILY_LIMIT", "1");
    const broken = Object.fromEntries(["read", "write", "reserve", "usage"].map((k) => [k, async () => { throw new Error("down"); }])) as unknown as BudgetStore;
    setBudgetStore(withFallback(broken, memoryStore()));
    stub();
    await fmp(1);
    await expect(fmp(2)).rejects.toMatchObject({ kind: "quota_exhausted" });
  });
});
