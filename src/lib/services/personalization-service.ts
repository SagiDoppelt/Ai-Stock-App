import "server-only";
/**
 * Personalization, Feedback and Topic Discovery services. All ranking runs
 * here on the server; the UI only displays the result.
 */
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { getProviders } from "@/lib/providers";
import { refreshContent } from "./content-service";
import { toLearnedWeights, type Vote } from "@/lib/personalization/learning";
import { DEFAULT_RANKING_CONFIG, rankFeed, type RankedFeed, type UserSignals } from "@/lib/personalization/ranking";
import { suggestCompanies, suggestTopics, type CompanySuggestion, type TopicSuggestion } from "@/lib/personalization/discovery";
import { TOPIC_BY_ID, topicLabel, topicsForSymbol } from "@/lib/personalization/topics";

export async function loadSignals(userId: string): Promise<UserSignals & { interestRows: prepo.InterestRow[] }> {
  const db = await getDb();
  const [interestRows, holdings, counters, feedback] = await Promise.all([
    prepo.listInterests(db, userId),
    prepo.heldSymbols(db, userId),
    prepo.listCounters(db, userId),
    prepo.getFeedbackMap(db, userId),
  ]);
  const p = getProviders();
  const sectors = await Promise.all(
    holdings.map((sym) => (topicsForSymbol(sym).length ? Promise.resolve(null) : p.market.getProfile(sym).then((pr) => pr?.sector ?? null).catch(() => null))),
  );
  const holdingTopics = [...new Set(holdings.flatMap((sym, i) => topicsForSymbol(sym, sectors[i])))];
  return {
    interestRows,
    interestTopics: interestRows.filter((r) => r.kind === "topic" && TOPIC_BY_ID[r.value]).map((r) => r.value),
    customInterests: interestRows.filter((r) => r.kind === "custom").map((r) => r.value),
    holdings,
    holdingTopics,
    learned: toLearnedWeights(counters),
    feedback,
  };
}

export interface FeedResult extends RankedFeed {
  suggestions: TopicSuggestion[];
  companies: CompanySuggestion[];
  hasInterests: boolean;
  holdings: string[];
  demo: boolean;
  refreshErrors: string[];
}

export async function getFeed(userId: string): Promise<FeedResult> {
  const db = await getDb();
  const signals = await loadSignals(userId);
  const refresh = await refreshContent(signals.holdings).catch((e) => {
    console.error("[feed] refresh failed", e);
    return null;
  });
  const demo = getProviders().mode === "demo";
  const items = await prepo.listRecentContent(db, { days: 30, isDemo: demo });
  const ranked = rankFeed(items, signals, DEFAULT_RANKING_CONFIG);
  await prepo.recordImpressions(db, userId, [...ranked.important, ...ranked.feed]);
  const dismissed = await prepo.listDismissedTopics(db, userId);
  return {
    ...ranked,
    suggestions: suggestTopics(signals, dismissed),
    companies: suggestCompanies(signals, { demo }),
    hasInterests: signals.interestRows.length > 0,
    holdings: signals.holdings,
    demo,
    refreshErrors: (refresh?.sources ?? []).filter((s) => s.error).map((s) => `${s.name}: ${s.error}`),
  };
}

/** Feedback Service: record / change / undo a vote. */
export async function submitFeedback(userId: string, contentId: string, vote: Vote | null) {
  return prepo.setFeedback(await getDb(), userId, contentId, vote);
}

export interface LearnedView {
  keyType: "topic" | "symbol";
  key: string;
  label: string;
  positive: number;
  negative: number;
  weight: number;
}

export async function getInterestsView(userId: string) {
  const db = await getDb();
  const signals = await loadSignals(userId);
  const counters = await prepo.listCounters(db, userId);
  const learned: LearnedView[] = counters
    .map((c) => ({
      ...c,
      label: c.keyType === "topic" ? topicLabel(c.key) : c.key,
      weight: c.keyType === "topic" ? (signals.learned.topic[c.key] ?? 0) : (signals.learned.symbol[c.key] ?? 0),
    }))
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const dismissed = await prepo.listDismissedTopics(db, userId);
  return {
    interests: signals.interestRows,
    description: await prepo.getInterestDescription(db, userId),
    learned,
    suggestions: suggestTopics(signals, dismissed, 6),
    dismissed,
    holdingTopics: signals.holdingTopics,
    votes: await prepo.listVotedItems(db, userId, 20),
  };
}

/** Recent news, filings and events about the user's holdings (for the portfolio page). */
export async function getHoldingUpdates(userId: string, limit = 12) {
  const db = await getDb();
  const holdings = await prepo.heldSymbols(db, userId);
  if (!holdings.length) return { holdings, items: [] as { item: Awaited<ReturnType<typeof prepo.listRecentContent>>[number]; vote: Vote | null }[] };
  await refreshContent(holdings).catch(() => null);
  const [items, votes] = await Promise.all([prepo.listRecentContent(db, { days: 30, isDemo: getProviders().mode === "demo" }), prepo.getFeedbackMap(db, userId)]);
  return {
    holdings,
    items: items
      .filter((i) => i.symbols.some((s) => holdings.includes(s)))
      .sort((a, b) => b.importance - a.importance || b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, limit)
      .map((item) => ({ item, vote: votes[item.id] ?? null })),
  };
}
