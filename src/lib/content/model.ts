/**
 * Content pipeline (pure functions): normalise provider news, filings and
 * detected market events into one `ContentItem` shape, classify them into
 * topics and companies, score their importance, and remove duplicates.
 * Nothing here fetches data or invents it; inputs come from the providers.
 */
import { createHash } from "node:crypto";
import type { EarningsEvent, Filing, NewsItem, Quote } from "@/lib/types/market";
import { detectTopics, topicsForSymbol } from "@/lib/personalization/topics";

export type ContentKind = "news" | "filing" | "event";

export interface ContentEvidence {
  /** What was measured, in Hebrew, e.g. "שינוי יומי במחיר". */
  label: string;
  value: string;
  source: string;
  asOf: string | null;
}

export interface ContentItem {
  id: string;
  kind: ContentKind;
  title: string;
  summary: string;
  source: string;
  url: string | null;
  publishedAt: string;
  symbols: string[];
  topics: string[];
  category: string;
  /** 0..1, deterministic: how material the item is regardless of the user. */
  importance: number;
  reliability: string;
  isDemo: boolean;
  evidence: ContentEvidence[];
  /** Items with the same key are duplicates of each other. */
  dedupeKey: string;
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 24);

/** Lowercase words of a title, without punctuation or the demo prefix. */
export function titleTokens(title: string): string[] {
  return title
    .replace(/^תרחיש לדוגמה:\s*/, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

export function canonicalUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref$|src$|cmpid$)/i.test(k)) u.searchParams.delete(k);
    u.hash = "";
    return `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

export function dedupeKeyFor(title: string, url: string | null): string {
  const cu = canonicalUrl(url);
  return cu ? `u:${hash(cu)}` : `t:${hash(titleTokens(title).join(" "))}`;
}

/** Jaccard similarity of two titles' word sets. */
export function titleSimilarity(a: string, b: string): number {
  const A = new Set(titleTokens(a));
  const B = new Set(titleTokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

const RELIABILITY_RANK: Record<string, number> = { official_filing: 3, reported: 2, unverified: 1 };

/**
 * Removes duplicates: same canonical URL / title key, or near-identical titles
 * (similarity >= threshold) published within 3 days. Keeps the more reliable,
 * then the earlier item, and merges symbols and topics into it.
 */
export function dedupeContent(items: ContentItem[], threshold = 0.8): ContentItem[] {
  const sorted = [...items].sort(
    (a, b) => (RELIABILITY_RANK[b.reliability] ?? 0) - (RELIABILITY_RANK[a.reliability] ?? 0) || a.publishedAt.localeCompare(b.publishedAt),
  );
  const kept: ContentItem[] = [];
  for (const it of sorted) {
    const dup = kept.find(
      (k) =>
        k.dedupeKey === it.dedupeKey ||
        (k.kind === it.kind &&
          Math.abs(Date.parse(k.publishedAt) - Date.parse(it.publishedAt)) < 3 * 86400000 &&
          titleSimilarity(k.title, it.title) >= threshold),
    );
    if (dup) {
      dup.symbols = [...new Set([...dup.symbols, ...it.symbols])];
      dup.topics = [...new Set([...dup.topics, ...it.topics])];
      continue;
    }
    kept.push({ ...it, symbols: [...it.symbols], topics: [...it.topics] });
  }
  return kept;
}

const CATEGORY_IMPORTANCE: Record<string, number> = {
  earnings: 0.75,
  mergers_acquisitions: 0.75,
  index_changes: 0.6,
  geopolitics: 0.6,
  macro: 0.55,
  company: 0.45,
  other: 0.3,
};

/** Classifies topics from text plus the business topics of the related companies. */
export function classifyTopics(text: string, symbols: string[], sectors: string[] = []): string[] {
  const t = new Set(detectTopics(text));
  for (const s of symbols) for (const x of topicsForSymbol(s)) t.add(x);
  // Provider sectors are coarse; use them only when the text and companies gave nothing.
  if (!t.size) for (const sec of sectors) for (const x of topicsForSymbol("", sec)) t.add(x);
  return [...t];
}

export function fromNews(n: NewsItem): ContentItem {
  const text = `${n.headline} ${n.summary}`;
  const reliabilityBoost = n.reliability === "official_filing" ? 0.15 : n.reliability === "unverified" ? -0.15 : 0;
  return {
    id: `news:${hash(`${n.meta.source}:${n.id}`)}`,
    kind: "news",
    title: n.headline,
    summary: n.summary,
    source: n.source,
    url: n.url,
    publishedAt: n.publishedAt,
    symbols: [...new Set(n.relatedSymbols.map((s) => s.toUpperCase()))],
    topics: classifyTopics(text, n.relatedSymbols, n.sectors),
    category: n.category,
    importance: clamp01((CATEGORY_IMPORTANCE[n.category] ?? 0.3) + reliabilityBoost),
    reliability: n.reliability,
    isDemo: n.meta.isDemo,
    evidence: [],
    dedupeKey: dedupeKeyFor(n.headline, n.url),
  };
}

const FORM_INFO: Record<string, { label: string; importance: number }> = {
  "10-K": { label: "דוח שנתי (10-K)", importance: 0.9 },
  "10-Q": { label: "דוח רבעוני (10-Q)", importance: 0.85 },
  "8-K": { label: "דיווח מיידי על אירוע מהותי (8-K)", importance: 0.7 },
  "20-F": { label: "דוח שנתי של חברה זרה (20-F)", importance: 0.85 },
  "6-K": { label: "דיווח של חברה זרה (6-K)", importance: 0.6 },
};

export function fromFiling(symbol: string, f: Filing): ContentItem {
  const info = FORM_INFO[f.form] ?? { label: f.form, importance: 0.5 };
  const sym = symbol.toUpperCase();
  return {
    id: `filing:${hash(f.url)}`,
    kind: "filing",
    title: `${sym} פרסמה ${info.label}`,
    summary: f.description ? `תיאור הדיווח ב-SEC: ${f.description}. לחצו על הקישור למסמך המקורי.` : "דיווח רשמי שהוגש לרשות ניירות ערך האמריקאית (SEC). לחצו על הקישור למסמך המקורי.",
    source: "SEC EDGAR",
    url: f.url,
    publishedAt: new Date(`${f.filedAt}T12:00:00Z`).toISOString(),
    symbols: [sym],
    topics: topicsForSymbol(sym),
    category: f.form === "8-K" || f.form === "6-K" ? "company" : "earnings",
    importance: info.importance,
    reliability: "official_filing",
    isDemo: false,
    evidence: [{ label: "סוג הטופס", value: f.form, source: "SEC EDGAR", asOf: f.filedAt }],
    dedupeKey: dedupeKeyFor(f.form, f.url),
  };
}

/** Threshold (absolute daily % change) above which a price move becomes a feed event. */
export const PRICE_MOVE_THRESHOLD = 5;

export function priceMoveEvent(q: Quote, sector?: string | null): ContentItem | null {
  if (!Number.isFinite(q.changePercent) || Math.abs(q.changePercent) < PRICE_MOVE_THRESHOLD) return null;
  const day = (q.meta.asOf ?? new Date().toISOString()).slice(0, 10);
  const up = q.changePercent > 0;
  const pct = `${up ? "+" : ""}${q.changePercent.toFixed(2)}%`;
  return {
    id: `event:move:${q.symbol}:${day}`,
    kind: "event",
    title: `${q.symbol} ${up ? "עלתה" : "ירדה"} ${Math.abs(q.changePercent).toFixed(1)}% ביום המסחר האחרון`,
    summary: `תנועה חריגה: שינוי של \u2066${pct}\u2069 לעומת סגירה קודמת${q.previousClose != null ? ` של \u2066$${q.previousClose.toFixed(2)}\u2069` : ""}, למחיר \u2066$${q.price.toFixed(2)}\u2069. זה נתון מחיר בלבד, בלי הסבר לסיבה.`,
    source: q.meta.isDemo ? "נתוני דמו" : q.meta.source,
    url: null,
    publishedAt: q.meta.asOf ?? new Date().toISOString(),
    symbols: [q.symbol],
    topics: topicsForSymbol(q.symbol, sector),
    category: "company",
    importance: clamp01(0.6 + (Math.abs(q.changePercent) - PRICE_MOVE_THRESHOLD) / 25),
    reliability: "reported",
    isDemo: q.meta.isDemo,
    evidence: [
      { label: "שינוי יומי", value: pct, source: q.meta.source, asOf: q.meta.asOf },
      { label: "מחיר", value: `$${q.price.toFixed(2)}`, source: q.meta.source, asOf: q.meta.asOf },
    ],
    dedupeKey: `e:move:${q.symbol}:${day}`,
  };
}

/** An earnings report published in the last `withinDays` days (has an actual EPS). */
export function earningsEvent(e: EarningsEvent, opts: { isDemo: boolean; source: string; now?: Date; withinDays?: number }): ContentItem | null {
  if (e.epsActual == null) return null;
  const now = opts.now ?? new Date();
  const age = (now.getTime() - Date.parse(`${e.date}T21:00:00Z`)) / 86400000;
  if (age < -1 || age > (opts.withinDays ?? 7)) return null;
  const beat = e.epsEstimate != null ? (e.epsActual >= e.epsEstimate ? "מעל ל" : "מתחת ל") : null;
  return {
    id: `event:earnings:${e.symbol}:${e.date}`,
    kind: "event",
    title: `${e.symbol} פרסמה דוח רבעוני`,
    summary:
      `רווח למניה מדווח: \u2066${e.epsActual.toFixed(2)}\u2069` +
      (e.epsEstimate != null ? `, ${beat}תחזית הקונצנזוס (\u2066${e.epsEstimate.toFixed(2)}\u2069).` : ".") +
      (e.revenueActual != null ? ` הכנסות: \u2066$${(e.revenueActual / 1e9).toFixed(2)}B\u2069.` : ""),
    source: opts.isDemo ? "נתוני דמו" : opts.source,
    url: null,
    publishedAt: new Date(`${e.date}T21:00:00Z`).toISOString(),
    symbols: [e.symbol],
    topics: topicsForSymbol(e.symbol),
    category: "earnings",
    importance: 0.85,
    reliability: "reported",
    isDemo: opts.isDemo,
    evidence: [
      { label: "רווח למניה בפועל", value: e.epsActual.toFixed(2), source: opts.source, asOf: e.date },
      ...(e.epsEstimate != null ? [{ label: "תחזית קונצנזוס", value: e.epsEstimate.toFixed(2), source: opts.source, asOf: e.date }] : []),
    ],
    dedupeKey: `e:earn:${e.symbol}:${e.date}`,
  };
}

function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}
