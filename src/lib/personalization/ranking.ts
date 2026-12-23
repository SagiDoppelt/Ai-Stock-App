/**
 * Personalised feed ranking (pure, deterministic, configurable).
 *
 * score = w.interests * interestScore
 *       + w.portfolio * portfolioScore
 *       + w.feedback  * feedbackScore
 *       + w.importanceRecency * importanceRecencyScore
 *
 * Each component is in [0, 1]. The default weights (35/25/25/15) are initial
 * heuristics, not tuned values. Every ranked item carries the components and a
 * list of Hebrew reasons, so the UI can explain why it was shown.
 */
import type { ContentItem } from "@/lib/content/model";
import type { LearnedWeights, Vote } from "./learning";
import { TOPIC_BY_ID, topicLabel } from "./topics";

export interface RankingConfig {
  weights: { interests: number; portfolio: number; feedback: number; importanceRecency: number };
  /** Age (hours) at which the recency part halves. */
  recencyHalfLifeHours: number;
  /** Share of feed positions reserved for discovery content (0..1). */
  discoveryShare: number;
  maxItems: number;
  /** Items about a holding with at least this importance go to "important updates". */
  materialImportance: number;
  maxImportant: number;
}

export const DEFAULT_RANKING_CONFIG: RankingConfig = {
  weights: { interests: 0.35, portfolio: 0.25, feedback: 0.25, importanceRecency: 0.15 },
  recencyHalfLifeHours: 48,
  discoveryShare: 0.2,
  maxItems: 20,
  materialImportance: 0.7,
  maxImportant: 5,
};

export interface UserSignals {
  interestTopics: string[];
  /** Free-text interests the user typed (matched as keywords). */
  customInterests: string[];
  holdings: string[];
  /** Business topics of the holdings. */
  holdingTopics: string[];
  learned: LearnedWeights;
  feedback: Record<string, Vote>;
}

export type Slot = "holding_update" | "personal" | "discovery";

export interface ScoreComponents {
  interests: number;
  portfolio: number;
  feedback: number;
  importanceRecency: number;
}

export interface RankedItem {
  item: ContentItem;
  score: number;
  components: ScoreComponents;
  reasons: string[];
  slot: Slot;
  vote: Vote | null;
}

export interface RankedFeed {
  important: RankedItem[];
  feed: RankedItem[];
}

const labels = (ids: string[]) => ids.map(topicLabel).join(", ");

function interestScore(item: ContentItem, s: UserSignals, reasons: string[]): number {
  const matched = item.topics.filter((t) => s.interestTopics.includes(t));
  const text = `${item.title} ${item.summary}`.toLowerCase();
  const custom = s.customInterests.filter((c) => c.trim().length >= 2 && text.includes(c.trim().toLowerCase()));
  if (matched.length) reasons.push(`מתאים לתחומי העניין שלך: ${labels(matched)}`);
  if (custom.length) reasons.push(`מזכיר את "${custom[0]}" שהוספת לתחומי העניין`);
  const n = matched.length + custom.length;
  return n ? Math.min(1, 0.7 + 0.15 * (n - 1)) : 0;
}

function portfolioScore(item: ContentItem, s: UserSignals, reasons: string[]): number {
  const held = item.symbols.filter((x) => s.holdings.includes(x));
  if (held.length) {
    reasons.push(`קשור ל-${held.join(", ")} שבתיק שלך`);
    return 1;
  }
  const topics = item.topics.filter((t) => s.holdingTopics.includes(t));
  if (topics.length) {
    reasons.push(`קשור לתחום של מניות בתיק שלך (${labels(topics.slice(0, 2))})`);
    return 0.5;
  }
  return 0;
}

function feedbackScore(item: ContentItem, s: UserSignals, reasons: string[]): number {
  const parts: { w: number; weight: number; label: string }[] = [];
  for (const t of item.topics) if (s.learned.topic[t] !== undefined) parts.push({ w: s.learned.topic[t], weight: 1, label: topicLabel(t) });
  for (const x of item.symbols) if (s.learned.symbol[x] !== undefined) parts.push({ w: s.learned.symbol[x], weight: 1.5, label: x });
  if (!parts.length) return 0.5;
  const avg = parts.reduce((a, p) => a + p.w * p.weight, 0) / parts.reduce((a, p) => a + p.weight, 0);
  const pos = parts.filter((p) => p.w > 0.05).map((p) => p.label);
  const neg = parts.filter((p) => p.w < -0.05).map((p) => p.label);
  if (pos.length) reasons.push(`סימנת בעבר פריטים על ${pos.slice(0, 2).join(", ")} כרלוונטיים`);
  if (neg.length) reasons.push(`דורג נמוך יותר כי סימנת פריטים על ${neg.slice(0, 2).join(", ")} כלא רלוונטיים`);
  return Math.max(0, Math.min(1, 0.5 + 0.5 * avg));
}

function importanceRecencyScore(item: ContentItem, cfg: RankingConfig, now: Date, reasons: string[]): number {
  const ageH = Math.max(0, (now.getTime() - Date.parse(item.publishedAt)) / 3600000);
  const recency = Math.pow(0.5, ageH / cfg.recencyHalfLifeHours);
  if (item.importance >= cfg.materialImportance) reasons.push(item.kind === "filing" ? "דיווח רשמי ומהותי" : "אירוע מהותי");
  if (ageH <= 24) reasons.push("פורסם ב-24 השעות האחרונות");
  return 0.5 * item.importance + 0.5 * recency;
}

/** Topics adjacent to what the user follows or holds, with the reason for the link. */
export function adjacentTopics(s: UserSignals): Map<string, { from: string; reason: string }> {
  const base = [...new Set([...s.interestTopics, ...s.holdingTopics])];
  const out = new Map<string, { from: string; reason: string }>();
  for (const id of base) {
    for (const rel of TOPIC_BY_ID[id]?.related ?? []) {
      if (base.includes(rel.id) || out.has(rel.id)) continue;
      if ((s.learned.topic[rel.id] ?? 0) < -0.2) continue;
      out.set(rel.id, { from: id, reason: rel.reason });
    }
  }
  return out;
}

export function scoreItem(item: ContentItem, s: UserSignals, cfg: RankingConfig = DEFAULT_RANKING_CONFIG, now = new Date()) {
  const reasons: string[] = [];
  const components: ScoreComponents = {
    portfolio: portfolioScore(item, s, reasons),
    interests: interestScore(item, s, reasons),
    feedback: feedbackScore(item, s, reasons),
    importanceRecency: importanceRecencyScore(item, cfg, now, reasons),
  };
  const w = cfg.weights;
  const score =
    w.interests * components.interests + w.portfolio * components.portfolio + w.feedback * components.feedback + w.importanceRecency * components.importanceRecency;
  return { score, components, reasons };
}

export function rankFeed(items: ContentItem[], s: UserSignals, cfg: RankingConfig = DEFAULT_RANKING_CONFIG, now = new Date()): RankedFeed {
  const seen = new Set<string>();
  const adjacent = adjacentTopics(s);
  const scored: RankedItem[] = [];
  for (const item of items) {
    if (seen.has(item.id) || seen.has(item.dedupeKey)) continue;
    seen.add(item.id);
    seen.add(item.dedupeKey);
    const vote = s.feedback[item.id] ?? null;
    if (vote === "no" || vote === "skip") continue;
    const { score, components, reasons } = scoreItem(item, s, cfg, now);
    let slot: Slot = "personal";
    if (components.portfolio === 1 && item.symbols.some((x) => s.holdings.includes(x)) && item.importance >= cfg.materialImportance) {
      slot = "holding_update";
    } else if (components.interests === 0 && components.portfolio === 0) {
      const adj = item.topics.find((t) => adjacent.has(t));
      if (adj) {
        const link = adjacent.get(adj)!;
        slot = "discovery";
        reasons.unshift(`גילוי: ${topicLabel(adj)}, קרוב ל${topicLabel(link.from)}. ${link.reason}`);
      }
    }
    if (!reasons.length) reasons.push("חדשה כללית מהשוק, עדיין אין לנו מספיק מידע עליך כדי להתאים אותה");
    scored.push({ item, score, components, reasons, slot, vote });
  }
  const byScore = (a: RankedItem, b: RankedItem) => b.score - a.score || b.item.publishedAt.localeCompare(a.item.publishedAt);
  const important = scored.filter((r) => r.slot === "holding_update").sort(byScore).slice(0, cfg.maxImportant);
  const importantIds = new Set(important.map((r) => r.item.id));
  // Overflow holding updates stay in the main feed as personal items.
  const rest = scored.filter((r) => !importantIds.has(r.item.id)).map((r) => (r.slot === "holding_update" ? { ...r, slot: "personal" as Slot } : r));
  const personal = rest.filter((r) => r.slot !== "discovery").sort(byScore);
  const discovery = rest.filter((r) => r.slot === "discovery").sort(byScore);

  // Interleave: every k-th position goes to discovery content, when there is any.
  const feed: RankedItem[] = [];
  const every = cfg.discoveryShare > 0 ? Math.max(2, Math.round(1 / cfg.discoveryShare)) : Infinity;
  while (feed.length < cfg.maxItems && (personal.length || discovery.length)) {
    const wantDiscovery = (feed.length + 1) % every === 0;
    const next = (wantDiscovery && discovery.length ? discovery : personal.length ? personal : discovery).shift()!;
    feed.push(next);
  }
  return { important, feed };
}
