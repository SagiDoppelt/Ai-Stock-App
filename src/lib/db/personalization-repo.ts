/**
 * Data access for personalization. Every user-owned query is scoped by the
 * acting userId, the same rule as repo.ts. Content items are shared (they are
 * public news, filings and market events), feedback and preferences are not.
 */
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "./client";
import * as s from "./schema";
import { NotFoundError } from "./repo";
import type { ContentItem } from "@/lib/content/model";
import { applyDeltas, feedbackDeltas, type PreferenceCounter, type Vote } from "@/lib/personalization/learning";
import type { RankedItem } from "@/lib/personalization/ranking";

// ---------------------------------------------------------------- explicit interests
export interface InterestRow {
  id: string;
  kind: "topic" | "custom";
  value: string;
}

export async function listInterests(db: Db, userId: string): Promise<InterestRow[]> {
  const rows = await db.select().from(s.userInterests).where(eq(s.userInterests.userId, userId)).orderBy(s.userInterests.createdAt);
  return rows.map((r) => ({ id: r.id, kind: r.kind, value: r.value }));
}

export async function addInterest(db: Db, userId: string, kind: "topic" | "custom", value: string): Promise<void> {
  await db.insert(s.userInterests).values({ id: randomUUID(), userId, kind, value }).onConflictDoNothing();
  if (kind === "topic") {
    // Following a topic clears an earlier "dismissed" choice for it.
    await db.delete(s.topicSuggestions).where(and(eq(s.topicSuggestions.userId, userId), eq(s.topicSuggestions.topicId, value)));
  }
}

export async function removeInterest(db: Db, userId: string, id: string): Promise<void> {
  const res = await db
    .delete(s.userInterests)
    .where(and(eq(s.userInterests.id, id), eq(s.userInterests.userId, userId)))
    .returning({ id: s.userInterests.id });
  if (!res.length) throw new NotFoundError("תחום העניין");
}

export async function getInterestDescription(db: Db, userId: string): Promise<string> {
  const [row] = await db.select({ d: s.userPreferences.interestDescription }).from(s.userPreferences).where(eq(s.userPreferences.userId, userId));
  return row?.d ?? "";
}

export async function setInterestDescription(db: Db, userId: string, text: string): Promise<void> {
  await db
    .insert(s.userPreferences)
    .values({ userId, interestDescription: text, updatedAt: new Date() })
    .onConflictDoUpdate({ target: s.userPreferences.userId, set: { interestDescription: text, updatedAt: new Date() } });
}

// ---------------------------------------------------------------- content
function toItem(r: typeof s.contentItems.$inferSelect): ContentItem {
  return {
    id: r.id,
    kind: r.kind,
    title: r.title,
    summary: r.summary,
    source: r.source,
    url: r.url,
    publishedAt: r.publishedAt.toISOString(),
    symbols: r.symbols,
    topics: r.topics,
    category: r.category,
    importance: r.importance,
    reliability: r.reliability,
    isDemo: r.isDemo,
    evidence: r.evidence,
    dedupeKey: r.dedupeKey,
  };
}

/** Stores items; an item whose dedupe key already exists is updated in place (topics and symbols merged). */
export async function upsertContent(db: Db, items: ContentItem[]): Promise<number> {
  let n = 0;
  for (const it of items) {
    await db
      .insert(s.contentItems)
      .values({ ...it, publishedAt: new Date(it.publishedAt), fetchedAt: new Date() })
      .onConflictDoUpdate({
        target: s.contentItems.dedupeKey,
        set: {
          summary: it.summary,
          importance: it.importance,
          evidence: it.evidence,
          // Same item fetched again: take the fresh classification. A duplicate from another source: merge.
          topics: sql`CASE WHEN ${s.contentItems.id} = ${it.id} THEN ${JSON.stringify(it.topics)}::jsonb ELSE (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb) FROM jsonb_array_elements(${s.contentItems.topics} || ${JSON.stringify(it.topics)}::jsonb) AS t(x)) END`,
          symbols: sql`CASE WHEN ${s.contentItems.id} = ${it.id} THEN ${JSON.stringify(it.symbols)}::jsonb ELSE (SELECT COALESCE(jsonb_agg(DISTINCT x), '[]'::jsonb) FROM jsonb_array_elements(${s.contentItems.symbols} || ${JSON.stringify(it.symbols)}::jsonb) AS t(x)) END`,
          fetchedAt: new Date(),
        },
      });
    n++;
  }
  return n;
}

export async function listRecentContent(db: Db, opts: { days: number; isDemo: boolean; limit?: number }): Promise<ContentItem[]> {
  const since = new Date(Date.now() - opts.days * 86400000);
  const rows = await db
    .select()
    .from(s.contentItems)
    .where(and(gte(s.contentItems.publishedAt, since), eq(s.contentItems.isDemo, opts.isDemo)))
    .orderBy(desc(s.contentItems.publishedAt))
    .limit(opts.limit ?? 400);
  return rows.map(toItem);
}

export async function getContentItem(db: Db, id: string): Promise<ContentItem | null> {
  const [r] = await db.select().from(s.contentItems).where(eq(s.contentItems.id, id));
  return r ? toItem(r) : null;
}

export async function latestContentFetch(db: Db): Promise<Date | null> {
  const [r] = await db.select({ t: sql<string>`max(${s.contentItems.fetchedAt})` }).from(s.contentItems);
  return r?.t ? new Date(r.t) : null;
}

// ---------------------------------------------------------------- feedback & learned preferences
export async function getFeedbackMap(db: Db, userId: string): Promise<Record<string, Vote>> {
  const rows = await db.select({ c: s.contentFeedback.contentId, v: s.contentFeedback.vote }).from(s.contentFeedback).where(eq(s.contentFeedback.userId, userId));
  return Object.fromEntries(rows.map((r) => [r.c, r.v]));
}

export async function listCounters(db: Db, userId: string): Promise<PreferenceCounter[]> {
  const rows = await db.select().from(s.learnedPreferences).where(eq(s.learnedPreferences.userId, userId));
  return rows.map((r) => ({ keyType: r.keyType, key: r.key, positive: r.positive, negative: r.negative }));
}

/**
 * Records, changes or (vote = null) removes a user's feedback on an item and
 * updates the learned counters by exactly the difference. Runs in a transaction.
 */
export async function setFeedback(db: Db, userId: string, contentId: string, vote: Vote | null): Promise<{ previous: Vote | null; vote: Vote | null }> {
  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const [prev] = await t
      .select()
      .from(s.contentFeedback)
      .where(and(eq(s.contentFeedback.userId, userId), eq(s.contentFeedback.contentId, contentId)));
    let topics: string[];
    let symbols: string[];
    if (prev) {
      // Undo/change subtracts what the original vote added, even if the item changed since.
      topics = prev.topics;
      symbols = prev.symbols;
    } else {
      const item = await getContentItem(t, contentId);
      if (!item) throw new NotFoundError("הפריט");
      topics = item.topics;
      symbols = item.symbols;
    }
    const previous = (prev?.vote ?? null) as Vote | null;
    const deltas = feedbackDeltas(previous, vote, topics, symbols);
    if (deltas.length) {
      const keys = deltas.map((d) => d.key);
      const current = (await listCounters(t, userId)).filter((c) => keys.includes(c.key));
      const next = applyDeltas(current, deltas);
      for (const d of deltas) {
        const c = next.find((x) => x.keyType === d.keyType && x.key === d.key);
        if (!c) {
          await t
            .delete(s.learnedPreferences)
            .where(and(eq(s.learnedPreferences.userId, userId), eq(s.learnedPreferences.keyType, d.keyType), eq(s.learnedPreferences.key, d.key)));
          continue;
        }
        await t
          .insert(s.learnedPreferences)
          .values({ userId, keyType: c.keyType, key: c.key, positive: c.positive, negative: c.negative, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: [s.learnedPreferences.userId, s.learnedPreferences.keyType, s.learnedPreferences.key],
            set: { positive: c.positive, negative: c.negative, updatedAt: new Date() },
          });
      }
    }
    if (vote === null) {
      await t.delete(s.contentFeedback).where(and(eq(s.contentFeedback.userId, userId), eq(s.contentFeedback.contentId, contentId)));
    } else {
      await t
        .insert(s.contentFeedback)
        .values({ userId, contentId, vote, topics, symbols })
        .onConflictDoUpdate({ target: [s.contentFeedback.userId, s.contentFeedback.contentId], set: { vote, updatedAt: new Date() } });
    }
    return { previous, vote };
  });
}

/** Forgets learned preferences: one key, or all of them. Explicit interests and votes are kept. */
export async function resetLearned(db: Db, userId: string, key?: { keyType: "topic" | "symbol"; key: string }): Promise<void> {
  const where = key
    ? and(eq(s.learnedPreferences.userId, userId), eq(s.learnedPreferences.keyType, key.keyType), eq(s.learnedPreferences.key, key.key))
    : eq(s.learnedPreferences.userId, userId);
  await db.delete(s.learnedPreferences).where(where);
}

/** Lists items the user voted on (for the "my feedback" history with undo). */
export async function listVotedItems(db: Db, userId: string, limit = 30) {
  const rows = await db
    .select({ vote: s.contentFeedback.vote, updatedAt: s.contentFeedback.updatedAt, item: s.contentItems })
    .from(s.contentFeedback)
    .innerJoin(s.contentItems, eq(s.contentItems.id, s.contentFeedback.contentId))
    .where(eq(s.contentFeedback.userId, userId))
    .orderBy(desc(s.contentFeedback.updatedAt))
    .limit(limit);
  return rows.map((r) => ({ vote: r.vote as Vote, updatedAt: r.updatedAt.toISOString(), item: toItem(r.item) }));
}

// ---------------------------------------------------------------- impressions
export async function recordImpressions(db: Db, userId: string, ranked: RankedItem[]): Promise<void> {
  for (const [i, r] of ranked.entries()) {
    await db
      .insert(s.feedImpressions)
      .values({ userId, contentId: r.item.id, position: i, slot: r.slot, score: r.score, reasons: r.reasons })
      .onConflictDoUpdate({
        target: [s.feedImpressions.userId, s.feedImpressions.contentId],
        set: { position: i, slot: r.slot, score: r.score, reasons: r.reasons, shownCount: sql`${s.feedImpressions.shownCount} + 1`, lastShownAt: new Date() },
      });
  }
}

// ---------------------------------------------------------------- topic suggestions
export async function listDismissedTopics(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ t: s.topicSuggestions.topicId })
    .from(s.topicSuggestions)
    .where(and(eq(s.topicSuggestions.userId, userId), eq(s.topicSuggestions.status, "dismissed")));
  return rows.map((r) => r.t);
}

export async function setTopicSuggestion(db: Db, userId: string, topicId: string, status: "followed" | "dismissed", reason: string | null) {
  await db
    .insert(s.topicSuggestions)
    .values({ userId, topicId, status, reason })
    .onConflictDoUpdate({ target: [s.topicSuggestions.userId, s.topicSuggestions.topicId], set: { status, reason, updatedAt: new Date() } });
  if (status === "followed") await db.insert(s.userInterests).values({ id: randomUUID(), userId, kind: "topic", value: topicId }).onConflictDoNothing();
}

export async function clearDismissedTopics(db: Db, userId: string) {
  await db.delete(s.topicSuggestions).where(and(eq(s.topicSuggestions.userId, userId), eq(s.topicSuggestions.status, "dismissed")));
}

/** All symbols held (shares left, or bought without a stated quantity) across the user's portfolios. */
export async function heldSymbols(db: Db, userId: string): Promise<string[]> {
  const ports = await db.select({ id: s.portfolios.id }).from(s.portfolios).where(eq(s.portfolios.userId, userId));
  if (!ports.length) return [];
  const txs = await db
    .select({ symbol: s.transactions.symbol, type: s.transactions.type, quantity: s.transactions.quantity })
    .from(s.transactions)
    .where(inArray(s.transactions.portfolioId, ports.map((p) => p.id)));
  const qty = new Map<string, number>();
  const held = new Set<string>();
  for (const t of txs) {
    if (t.quantity == null) held.add(t.symbol);
    else qty.set(t.symbol, (qty.get(t.symbol) ?? 0) + (t.type === "buy" ? t.quantity : -t.quantity));
  }
  for (const [sym, q] of qty) if (q > 1e-9) held.add(sym);
  return [...held].sort();
}

/** Every symbol held by any user (for the scheduled content refresh only; returns symbols, never who holds them). */
export async function allHeldSymbols(db: Db, limit = 50): Promise<string[]> {
  const rows = await db.selectDistinct({ symbol: s.transactions.symbol }).from(s.transactions).limit(limit);
  return rows.map((r) => r.symbol);
}
