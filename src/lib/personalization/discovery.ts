/**
 * Interest discovery (pure): "you might also be interested in..." topics and
 * companies worth researching, each with the reason for the suggestion.
 * Suggestions are never added to the user's explicit interests automatically.
 */
import type { UserSignals } from "./ranking";
import { TOPIC_BY_ID, companiesForTopic, topicLabel } from "./topics";

export interface TopicSuggestion {
  topicId: string;
  label: string;
  /** Hebrew explanation of the connection. */
  reason: string;
  /** Topics or holdings this suggestion came from. */
  basedOn: string[];
  score: number;
}

export interface CompanySuggestion {
  symbol: string;
  topicId: string;
  reason: string;
}

/**
 * Topics related to the user's interests, holdings and positively-rated topics,
 * excluding ones already followed or dismissed. Topics linked from several
 * sources, or learned positively, rank higher.
 */
export function suggestTopics(s: UserSignals, dismissed: string[], limit = 4): TopicSuggestion[] {
  const followed = new Set(s.interestTopics);
  const learnedPositive = Object.entries(s.learned.topic)
    .filter(([, w]) => w > 0.1)
    .map(([t]) => t);
  const sources: { id: string; kind: "interest" | "holding" | "learned" }[] = [
    ...s.interestTopics.map((id) => ({ id, kind: "interest" as const })),
    ...s.holdingTopics.filter((t) => !followed.has(t)).map((id) => ({ id, kind: "holding" as const })),
    ...learnedPositive.filter((t) => !followed.has(t)).map((id) => ({ id, kind: "learned" as const })),
  ];
  const acc = new Map<string, TopicSuggestion>();
  for (const src of sources) {
    for (const rel of TOPIC_BY_ID[src.id]?.related ?? []) {
      if (followed.has(rel.id) || dismissed.includes(rel.id)) continue;
      if ((s.learned.topic[rel.id] ?? 0) < -0.2) continue;
      const via =
        src.kind === "interest"
          ? `כי בחרת לעקוב אחרי ${topicLabel(src.id)}`
          : src.kind === "holding"
            ? `כי יש לך בתיק מניות מתחום ${topicLabel(src.id)}`
            : `כי סימנת כרלוונטיים פריטים על ${topicLabel(src.id)}`;
      const cur = acc.get(rel.id);
      if (cur) {
        cur.score += 1;
        if (!cur.basedOn.includes(src.id)) cur.basedOn.push(src.id);
      } else {
        acc.set(rel.id, { topicId: rel.id, label: topicLabel(rel.id), reason: `${via}. ${rel.reason}`, basedOn: [src.id], score: 1 + (s.learned.topic[rel.id] ?? 0) });
      }
    }
  }
  return [...acc.values()].sort((a, b) => b.score - a.score || a.topicId.localeCompare(b.topicId)).slice(0, limit);
}

/** Companies in the user's topics that they don't hold yet (from the reference map). */
export function suggestCompanies(s: UserSignals, opts: { demo: boolean; limit?: number }): CompanySuggestion[] {
  const topics = [...new Set([...s.interestTopics, ...s.holdingTopics])];
  const out: CompanySuggestion[] = [];
  const used = new Set(s.holdings);
  for (const t of topics) {
    for (const sym of companiesForTopic(t, { demo: opts.demo })) {
      if (used.has(sym) || (s.learned.symbol[sym] ?? 0) < -0.2) continue;
      used.add(sym);
      const why = s.interestTopics.includes(t) ? `פועלת בתחום ${topicLabel(t)} שבחרת לעקוב אחריו` : `פועלת בתחום ${topicLabel(t)}, כמו מניות שבתיק שלך`;
      out.push({ symbol: sym, topicId: t, reason: why });
      if (out.length >= (opts.limit ?? 6)) return out;
    }
  }
  return out;
}
