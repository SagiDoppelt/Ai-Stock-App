/**
 * Learning from feedback (pure functions).
 *
 * Every "relevant / not relevant" vote adds one positive or negative count to
 * each topic and company of the item. A learned weight is a smoothed ratio:
 *
 *     weight = (positive - negative) / (positive + negative + smoothing)
 *
 * With the default smoothing of 3, a single "not relevant" gives -0.25, not -1,
 * so one negative response never wipes out a topic. Changing or undoing a vote
 * subtracts the old contribution, so the counts always equal the current votes.
 */

export type Vote = "yes" | "no" | "skip";
export type PreferenceKeyType = "topic" | "symbol";

export interface PreferenceCounter {
  keyType: PreferenceKeyType;
  key: string;
  positive: number;
  negative: number;
}

export interface LearnedWeights {
  topic: Record<string, number>;
  symbol: Record<string, number>;
}

export const DEFAULT_SMOOTHING = 3;

export function learnedWeight(positive: number, negative: number, smoothing = DEFAULT_SMOOTHING): number {
  const p = Math.max(0, positive);
  const n = Math.max(0, negative);
  return (p - n) / (p + n + smoothing);
}

export function toLearnedWeights(counters: PreferenceCounter[], smoothing = DEFAULT_SMOOTHING): LearnedWeights {
  const out: LearnedWeights = { topic: {}, symbol: {} };
  for (const c of counters) {
    if (c.positive <= 0 && c.negative <= 0) continue;
    out[c.keyType][c.key] = learnedWeight(c.positive, c.negative, smoothing);
  }
  return out;
}

export interface CounterDelta {
  keyType: PreferenceKeyType;
  key: string;
  positive: number;
  negative: number;
}

function contribution(vote: Vote | null): { positive: number; negative: number } {
  if (vote === "yes") return { positive: 1, negative: 0 };
  if (vote === "no") return { positive: 0, negative: 1 };
  return { positive: 0, negative: 0 };
}

/**
 * The counter changes caused by moving from `previous` to `next` on an item
 * with the given topics and symbols. `next = null` undoes the vote.
 */
export function feedbackDeltas(previous: Vote | null, next: Vote | null, topics: string[], symbols: string[]): CounterDelta[] {
  const a = contribution(previous);
  const b = contribution(next);
  const dp = b.positive - a.positive;
  const dn = b.negative - a.negative;
  if (dp === 0 && dn === 0) return [];
  return [
    ...[...new Set(topics)].map((key) => ({ keyType: "topic" as const, key, positive: dp, negative: dn })),
    ...[...new Set(symbols)].map((key) => ({ keyType: "symbol" as const, key: key.toUpperCase(), positive: dp, negative: dn })),
  ];
}

/** Applies deltas to an in-memory counter list (used by tests and the repo layer). */
export function applyDeltas(counters: PreferenceCounter[], deltas: CounterDelta[]): PreferenceCounter[] {
  const map = new Map(counters.map((c) => [`${c.keyType}:${c.key}`, { ...c }]));
  for (const d of deltas) {
    const k = `${d.keyType}:${d.key}`;
    const c = map.get(k) ?? { keyType: d.keyType, key: d.key, positive: 0, negative: 0 };
    c.positive = Math.max(0, c.positive + d.positive);
    c.negative = Math.max(0, c.negative + d.negative);
    map.set(k, c);
  }
  return [...map.values()].filter((c) => c.positive > 0 || c.negative > 0);
}
