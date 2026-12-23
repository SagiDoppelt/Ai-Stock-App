/**
 * Authorization tests against a real (in-memory) Postgres via PGlite with the
 * production migrations applied. Verifies users cannot see or change each
 * other's data.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import * as schema from "@/lib/db/schema";
import * as repo from "@/lib/db/repo";
import type { Db } from "@/lib/db/client";

let db: Db;

beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle") });
  db = d as unknown as Db;
  await db.insert(schema.user).values([
    { id: "alice", name: "Alice", email: "a@test.local" },
    { id: "bob", name: "Bob", email: "b@test.local" },
  ]);
}, 30000);

describe("portfolio authorization", () => {
  it("isolates portfolios and transactions per user", async () => {
    const p = await repo.createPortfolio(db, "alice", "Main");
    await repo.addTransaction(db, "alice", p.id, { symbol: "aapl", type: "buy", quantity: 10, price: 100, fee: 1, date: "2024-01-02" });
    expect(await repo.listPortfolios(db, "bob")).toHaveLength(0);
    await expect(repo.listTransactions(db, "bob", p.id)).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(repo.addTransaction(db, "bob", p.id, { symbol: "AAPL", type: "buy", quantity: 1, price: 1, fee: 0, date: "2024-01-02" })).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(repo.deletePortfolio(db, "bob", p.id)).rejects.toBeInstanceOf(repo.NotFoundError);
    const txs = await repo.listTransactions(db, "alice", p.id);
    expect(txs).toHaveLength(1);
    expect(txs[0].symbol).toBe("AAPL");
    await expect(repo.deleteTransaction(db, "bob", p.id, txs[0].id)).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(repo.updateTransaction(db, "bob", p.id, txs[0].id, { symbol: "AAPL", type: "buy", quantity: 99, price: 1, fee: 0, date: "2024-01-02" })).rejects.toBeInstanceOf(repo.NotFoundError);
  });

  it("validates the ledger on add/update/delete", async () => {
    const p = await repo.createPortfolio(db, "alice", "Ledger");
    const buy = await repo.addTransaction(db, "alice", p.id, { symbol: "MSFT", type: "buy", quantity: 5, price: 10, fee: 0, date: "2024-01-02" });
    await repo.addTransaction(db, "alice", p.id, { symbol: "MSFT", type: "sell", quantity: 5, price: 12, fee: 0, date: "2024-02-02" });
    await expect(repo.addTransaction(db, "alice", p.id, { symbol: "MSFT", type: "sell", quantity: 1, price: 12, fee: 0, date: "2024-03-02" })).rejects.toBeInstanceOf(repo.PortfolioError);
    // Deleting the buy would leave an uncovered sell.
    await expect(repo.deleteTransaction(db, "alice", p.id, buy)).rejects.toBeInstanceOf(repo.PortfolioError);
    await repo.updateTransaction(db, "alice", p.id, buy, { symbol: "MSFT", type: "buy", quantity: 8, price: 10, fee: 0, date: "2024-01-02" });
    expect((await repo.listTransactions(db, "alice", p.id)).find((t) => t.id === buy)?.quantity).toBe(8);
  });

  it("cascades portfolio deletion to transactions", async () => {
    const p = await repo.createPortfolio(db, "alice", "Temp");
    await repo.addTransaction(db, "alice", p.id, { symbol: "NVDA", type: "buy", quantity: 1, price: 1, fee: 0, date: "2024-01-02" });
    await repo.deletePortfolio(db, "alice", p.id);
    const rows = await db.select().from(schema.transactions);
    expect(rows.some((r) => r.portfolioId === p.id)).toBe(false);
  });
});

describe("watchlist authorization", () => {
  it("creates a default list on first add and keeps lists private", async () => {
    const wid = await repo.addToWatchlist(db, "alice", "nvda");
    await repo.addToWatchlist(db, "alice", "NVDA"); // idempotent
    const lists = await repo.listWatchlists(db, "alice");
    expect(lists).toHaveLength(1);
    expect(lists[0].items.map((i) => i.symbol)).toEqual(["NVDA"]);
    expect(await repo.listWatchlists(db, "bob")).toHaveLength(0);
    await expect(repo.addToWatchlist(db, "bob", "TSLA", wid)).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(repo.removeFromWatchlist(db, "bob", wid, "NVDA")).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(repo.deleteWatchlist(db, "bob", wid)).rejects.toBeInstanceOf(repo.NotFoundError);
    await repo.removeFromWatchlist(db, "alice", wid, "NVDA");
    expect((await repo.listWatchlists(db, "alice"))[0].items).toHaveLength(0);
  });
});

describe("preferences", () => {
  it("returns defaults, then persists per user", async () => {
    expect(await repo.getPreferences(db, "bob")).toEqual(repo.DEFAULT_PREFERENCES);
    await repo.savePreferences(db, "bob", { ...repo.DEFAULT_PREFERENCES, theme: "light", interests: ["Energy"] });
    expect((await repo.getPreferences(db, "bob")).theme).toBe("light");
    expect((await repo.getPreferences(db, "alice")).theme).toBe("dark");
  });
});

describe("reports", () => {
  it("upserts one report per kind and market date", async () => {
    const base = { kind: "pre_market" as const, marketDate: "2026-12-18", title: "t", content: { a: 1 }, aiNarrative: null, aiModel: null, isDemo: true };
    await repo.saveReport(db, base);
    await repo.saveReport(db, { ...base, title: "t2" });
    const list = await repo.listReports(db);
    expect(list.filter((r) => r.marketDate === "2026-12-18")).toHaveLength(1);
    expect(list[0].title).toBe("t2");
    expect(await repo.reportExists(db, "pre_market", "2026-12-18")).toBe(true);
    expect(await repo.reportExists(db, "post_market", "2026-12-18")).toBe(false);
  });
});
