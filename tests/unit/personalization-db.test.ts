/**
 * Persistence and authorization for personalization, against in-memory
 * Postgres (PGlite) with the real migrations, including the legacy-interest copy.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import path from "node:path";
import * as schema from "@/lib/db/schema";
import * as repo from "@/lib/db/repo";
import * as prepo from "@/lib/db/personalization-repo";
import type { Db } from "@/lib/db/client";
import type { ContentItem } from "@/lib/content/model";
import { toLearnedWeights } from "@/lib/personalization/learning";

const migrationsFolder = path.resolve(import.meta.dirname, "../../drizzle");
let db: Db;

const content = (id: string, topics: string[], symbols: string[] = []): ContentItem => ({
  id,
  kind: "news",
  title: `Item ${id}`,
  summary: "s",
  source: "Reuters",
  url: `https://example.com/${id}`,
  publishedAt: new Date().toISOString(),
  symbols,
  topics,
  category: "company",
  importance: 0.5,
  reliability: "reported",
  isDemo: false,
  evidence: [],
  dedupeKey: `k:${id}`,
});

beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder });
  db = d as unknown as Db;
  await db.insert(schema.user).values([
    { id: "alice", name: "Alice", email: "a@test.local" },
    { id: "bob", name: "Bob", email: "b@test.local" },
  ]);
  await prepo.upsertContent(db, [content("c1", ["ai"], ["NVDA"]), content("c2", ["energy"]), content("c3", ["ai", "cloud"])]);
}, 30000);

describe("migration 0001 keeps existing data", () => {
  it("copies saved legacy interests into the new table without touching the old column", async () => {
    // Apply 0000 only, save old-style preferences, then apply 0001.
    const pg = new PGlite();
    const d = drizzle(pg, { schema });
    const all = readMigrationFiles({ migrationsFolder });
    for (const q of all[0].sql) if (q.trim()) await pg.exec(q);
    await pg.exec(`INSERT INTO "user" (id, name, email) VALUES ('old', 'Old', 'o@test.local')`);
    await pg.exec(`INSERT INTO portfolios (id, user_id, name) VALUES ('p1', 'old', 'Main')`);
    await pg.exec(`INSERT INTO user_preferences (user_id, interests) VALUES ('old', '["AI", "Semiconductors", "Space mining"]'::jsonb)`);
    for (const q of all[1].sql) if (q.trim()) await pg.exec(q);
    const rows = await prepo.listInterests(d as unknown as Db, "old");
    expect(rows.map((r) => [r.kind, r.value]).sort()).toEqual([
      ["custom", "Space mining"],
      ["topic", "ai"],
      ["topic", "semiconductors"],
    ]);
    const prefs = await repo.getPreferences(d as unknown as Db, "old");
    expect(prefs.interests).toEqual(["AI", "Semiconductors", "Space mining"]);
    expect(await repo.listPortfolios(d as unknown as Db, "old")).toHaveLength(1);
  });
});

describe("interests", () => {
  it("are stored per user and removable only by their owner", async () => {
    await prepo.addInterest(db, "alice", "topic", "ai");
    await prepo.addInterest(db, "alice", "topic", "ai"); // idempotent
    await prepo.addInterest(db, "alice", "custom", "אנרגיה ירוקה");
    const rows = await prepo.listInterests(db, "alice");
    expect(rows).toHaveLength(2);
    expect(await prepo.listInterests(db, "bob")).toHaveLength(0);
    await expect(prepo.removeInterest(db, "bob", rows[0].id)).rejects.toBeInstanceOf(repo.NotFoundError);
    await prepo.removeInterest(db, "alice", rows[1].id);
    expect(await prepo.listInterests(db, "alice")).toHaveLength(1);
  });

  it("stores the natural-language description separately", async () => {
    await prepo.setInterestDescription(db, "alice", "מעניינות אותי חברות שבבים");
    expect(await prepo.getInterestDescription(db, "alice")).toBe("מעניינות אותי חברות שבבים");
    expect(await prepo.getInterestDescription(db, "bob")).toBe("");
  });
});

describe("feedback persistence and learning", () => {
  it("saves votes, updates learned counters, and supports change and undo", async () => {
    await prepo.setFeedback(db, "alice", "c1", "yes");
    await prepo.setFeedback(db, "alice", "c2", "no");
    expect(await prepo.getFeedbackMap(db, "alice")).toEqual({ c1: "yes", c2: "no" });
    let w = toLearnedWeights(await prepo.listCounters(db, "alice"));
    expect(w.topic.ai).toBeGreaterThan(0);
    expect(w.symbol.NVDA).toBeGreaterThan(0);
    expect(w.topic.energy).toBeLessThan(0);

    // Change: c2 from no to yes.
    await prepo.setFeedback(db, "alice", "c2", "yes");
    w = toLearnedWeights(await prepo.listCounters(db, "alice"));
    expect(w.topic.energy).toBeGreaterThan(0);

    // Undo both: counters return to nothing.
    await prepo.setFeedback(db, "alice", "c2", null);
    await prepo.setFeedback(db, "alice", "c1", null);
    expect(await prepo.getFeedbackMap(db, "alice")).toEqual({});
    expect(await prepo.listCounters(db, "alice")).toEqual([]);
  });

  it("keeps each user's feedback private", async () => {
    await prepo.setFeedback(db, "bob", "c3", "no");
    expect(await prepo.getFeedbackMap(db, "alice")).toEqual({});
    expect((await prepo.listCounters(db, "alice")).length).toBe(0);
    expect(Object.keys(await prepo.getFeedbackMap(db, "bob"))).toEqual(["c3"]);
  });

  it("rejects feedback on unknown content", async () => {
    await expect(prepo.setFeedback(db, "alice", "missing", "yes")).rejects.toBeInstanceOf(repo.NotFoundError);
  });

  it("resets one learned key or all of them, keeping explicit interests", async () => {
    await prepo.setFeedback(db, "alice", "c3", "yes");
    await prepo.resetLearned(db, "alice", { keyType: "topic", key: "cloud" });
    let keys = (await prepo.listCounters(db, "alice")).map((c) => c.key);
    expect(keys).toContain("ai");
    expect(keys).not.toContain("cloud");
    await prepo.resetLearned(db, "alice");
    keys = (await prepo.listCounters(db, "alice")).map((c) => c.key);
    expect(keys).toEqual([]);
    expect((await prepo.listInterests(db, "alice")).length).toBeGreaterThan(0);
    // Bob's learned data is untouched by Alice's reset.
    expect((await prepo.listCounters(db, "bob")).length).toBeGreaterThan(0);
  });
});

describe("content storage", () => {
  it("de-duplicates on the dedupe key and merges topics", async () => {
    await prepo.upsertContent(db, [{ ...content("c1-copy", ["data_centers"]), dedupeKey: "k:c1" }]);
    const items = await prepo.listRecentContent(db, { days: 2, isDemo: false });
    const c1 = items.filter((i) => i.dedupeKey === "k:c1");
    expect(c1).toHaveLength(1);
    expect(c1[0].topics).toEqual(expect.arrayContaining(["ai", "data_centers"]));
  });

  it("records impressions with their explanation", async () => {
    const items = await prepo.listRecentContent(db, { days: 2, isDemo: false });
    const ranked = items.map((item) => ({ item, score: 0.5, components: { interests: 0, portfolio: 0, feedback: 0.5, importanceRecency: 0.5 }, reasons: ["סיבה"], slot: "personal" as const, vote: null }));
    await prepo.recordImpressions(db, "alice", ranked);
    await prepo.recordImpressions(db, "alice", ranked);
    const rows = await db.select().from(schema.feedImpressions);
    expect(rows.every((r) => r.userId === "alice" && r.shownCount === 2 && r.reasons[0] === "סיבה")).toBe(true);
  });
});

describe("topic suggestions", () => {
  it("following adds an explicit interest; dismissing hides it until cleared", async () => {
    await prepo.setTopicSuggestion(db, "alice", "data_centers", "followed", "קשור ל-AI");
    expect((await prepo.listInterests(db, "alice")).map((r) => r.value)).toContain("data_centers");
    await prepo.setTopicSuggestion(db, "alice", "cybersecurity", "dismissed", null);
    expect(await prepo.listDismissedTopics(db, "alice")).toEqual(["cybersecurity"]);
    expect(await prepo.listDismissedTopics(db, "bob")).toEqual([]);
    await prepo.clearDismissedTopics(db, "alice");
    expect(await prepo.listDismissedTopics(db, "alice")).toEqual([]);
  });
});

describe("holdings for personalization", () => {
  it("lists only symbols with an open position, per user", async () => {
    const p = await repo.createPortfolio(db, "alice", "Main");
    await repo.addTransaction(db, "alice", p.id, { symbol: "NVDA", type: "buy", quantity: 10, price: 100, fee: 0, date: "2025-01-02" });
    await repo.addTransaction(db, "alice", p.id, { symbol: "AMD", type: "buy", quantity: 5, price: 100, fee: 0, date: "2025-01-02" });
    await repo.addTransaction(db, "alice", p.id, { symbol: "AMD", type: "sell", quantity: 5, price: 120, fee: 0, date: "2025-02-02" });
    await repo.addTransaction(db, "alice", p.id, { symbol: "TSM", type: "buy", quantity: null, price: 100, fee: 0, date: "2025-01-02" });
    expect(await prepo.heldSymbols(db, "alice")).toEqual(["NVDA", "TSM"]);
    expect(await prepo.heldSymbols(db, "bob")).toEqual([]);
  });
});
