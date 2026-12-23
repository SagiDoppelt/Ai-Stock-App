/**
 * Opportunity engine.
 *
 * Scans three kinds of evidence and emits *research ideas*:
 *   1. Reports  – earnings surprises, revenue acceleration, margin expansion,
 *                 forward-growth-at-a-reasonable-price.
 *   2. Charts   – breakouts, confirmed double bottoms, MACD crossovers in an
 *                 uptrend, oversold pullbacks in an uptrend, volume surges,
 *                 breakdowns (as headwinds).
 *   3. Geopolitics / macro – news matched to documented themes, paired with
 *                 the observed price reaction of affected sectors.
 *
 * Every idea carries the evidence that triggered it, the rule used, the
 * data sources, and risks. Strength is a rules-based 0–100 number describing
 * how strongly the trigger fired — it is not a probability of profit and not
 * a buy/sell recommendation.
 */
import { ltr } from "@/lib/format";
import type {
  AnalystConsensus,
  Candle,
  EarningsEvent,
  FinancialStatements,
  KeyMetrics,
  NewsItem,
} from "@/lib/types/market";
import { macd, rsi, sma, last } from "@/lib/calc/indicators";
import { detectBreakout, detectDoubleBottom, detectSupportResistance } from "@/lib/calc/patterns";
import { growth, margin } from "@/lib/calc/fundamentals";
import { matchThemes } from "./geo-impact";
import { GEO_SCORE_RULE, geoScore } from "./geo-score";
import { scale } from "@/lib/calc/scoring";
import { detectSectors, sectorGroup, sectorLabel } from "@/lib/news/classify";

export type OpportunityKind = "earnings" | "fundamental" | "technical" | "geopolitical";
export type OpportunityDirection = "potential_tailwind" | "potential_headwind" | "mixed";

export interface Evidence {
  label: string;
  value: string;
  source?: string;
  url?: string | null;
}

export interface Opportunity {
  id: string;
  kind: OpportunityKind;
  direction: OpportunityDirection;
  title: string;
  symbol: string | null;
  sector: string | null;
  /** Rules-based trigger strength, 0–100 (not a probability). */
  strength: number;
  /** How the signal was triggered and scored. Internal: not shown in the UI or sent to the AI. */
  rule: string;
  evidence: Evidence[];
  risks: string[];
  relatedSymbols: string[];
  isDemo: boolean;
  detectedAt: string;
}

export interface SymbolDataset {
  symbol: string;
  name: string;
  sector: string | null;
  candles: Candle[];
  statements: FinancialStatements | null;
  quarterly: FinancialStatements | null;
  earnings: EarningsEvent[];
  metrics: KeyMetrics | null;
  consensus: AnalystConsensus | null;
  forwardRevenueCagr: number | null;
  isDemo: boolean;
  source: string;
}

const pct = (v: number | null | undefined, d = 1) => (v == null ? "לא זמין" : ltr(`${(v * 100).toFixed(d)}%`));
const num = (v: number | null | undefined, d = 2) => (v == null ? "לא זמין" : ltr(v.toFixed(d)));

// ---------------------------------------------------------------- reports
export function detectEarningsOpportunities(d: SymbolDataset, now: Date): Opportunity[] {
  const out: Opportunity[] = [];
  const base = { symbol: d.symbol, sector: d.sector, relatedSymbols: [d.symbol], isDemo: d.isDemo, detectedAt: now.toISOString() };

  // 1. Earnings surprise on the most recent reported quarter (within 45 days).
  const reported = d.earnings.filter((e) => e.epsActual != null && e.epsEstimate != null).sort((a, b) => (a.date < b.date ? 1 : -1));
  const latest = reported[0];
  if (latest) {
    const ageDays = (now.getTime() - new Date(latest.date).getTime()) / 86400000;
    const est = latest.epsEstimate as number;
    const act = latest.epsActual as number;
    const surprise = est !== 0 ? (act - est) / Math.abs(est) : null;
    if (surprise != null && ageDays <= 45 && Math.abs(surprise) >= 0.05) {
      const revSurprise =
        latest.revenueActual != null && latest.revenueEstimate ? (latest.revenueActual - latest.revenueEstimate) / latest.revenueEstimate : null;
      const positive = surprise > 0;
      out.push({
        ...base,
        id: `earn-surprise-${d.symbol}-${latest.date}`,
        kind: "earnings",
        direction: positive ? "potential_tailwind" : "potential_headwind",
        title: `${d.symbol} ${positive ? "עקפה" : "החטיאה"} את תחזית הרווח למניה ב-${pct(Math.abs(surprise))}`,
        strength: floorStrength(scale(Math.abs(surprise), 0.05, 0.3)),
        rule: "הרבעון האחרון (עד 45 יום) עם הפתעה של 5% לפחות ברווח למניה מול הקונצנזוס, לכל כיוון. עוצמה: 30 בסף של 5%, ועד 100 בהפתעה של 30%.",
        evidence: [
          { label: "תאריך הדוח", value: latest.date, source: d.source },
          { label: "רווח למניה בפועל מול תחזית", value: `${num(act)} מול ${num(est)}`, source: d.source },
          { label: "הפתעה בהכנסות", value: pct(revSurprise), source: d.source },
          { label: "תגובת המחיר מאז הדוח", value: pct(priceChangeSince(d.candles, latest.date)), source: d.source },
        ],
        risks: [
          positive
            ? "ייתכן שהעקיפה כבר מתומחרת. כדאי לבדוק את התחזית של החברה ואת תגובת המחיר."
            : "החטאה עלולה להוביל להורדת תחזיות בשבועות הבאים.",
          "רבעון אחד הוא מדגם קטן. כדאי לבדוק את המגמה לאורך כמה רבעונים.",
        ],
      });
    }
  }

  // 2. Revenue acceleration (quarterly YoY growth rising).
  const q = d.quarterly?.income ?? [];
  if (q.length >= 6) {
    const yoy = (i: number) => growth(q[i - 4]?.revenue ?? null, q[i]?.revenue ?? null);
    const g0 = yoy(q.length - 1);
    const g1 = yoy(q.length - 2);
    if (g0 != null && g1 != null && g0 - g1 >= 0.05 && g0 > 0) {
      out.push({
        ...base,
        id: `rev-accel-${d.symbol}-${q.at(-1)!.period}`,
        kind: "earnings",
        direction: "potential_tailwind",
        title: `צמיחת ההכנסות של ${d.symbol} מאיצה (${pct(g1)} ← ${pct(g0)} לעומת שנה קודמת)`,
        strength: floorStrength(scale(g0 - g1, 0.05, 0.2)),
        rule: "צמיחת ההכנסות השנתית ברבעון האחרון גבוהה ב-5 נקודות אחוז לפחות מהצמיחה ברבעון הקודם. עוצמה: 30 ב-5+ נקודות, 100 ב-20+ נקודות.",
        evidence: [
          { label: `צמיחה שנתית ${q.at(-2)!.period}`, value: pct(g1), source: d.source },
          { label: `צמיחה שנתית ${q.at(-1)!.period}`, value: pct(g0), source: d.source },
        ],
        risks: ["ההאצה יכולה לנבוע מאירועים חד-פעמיים או מרכישות. כדאי לבדוק את נתוני הסגמנטים."],
      });
    }
    // 3. Operating margin expansion over the last 4 quarters vs the prior 4.
    const m = (slice: typeof q) => {
      const rev = slice.reduce((a, x) => a + (x.revenue ?? 0), 0);
      const op = slice.reduce((a, x) => a + (x.operatingIncome ?? 0), 0);
      return margin(op, rev);
    };
    if (q.length >= 8) {
      const recent = m(q.slice(-4));
      const prior = m(q.slice(-8, -4));
      if (recent != null && prior != null && recent - prior >= 0.03) {
        out.push({
          ...base,
          id: `margin-${d.symbol}-${q.at(-1)!.period}`,
          kind: "earnings",
          direction: "potential_tailwind",
          title: `המרווח התפעולי של ${d.symbol} התרחב ב-${pct(recent - prior)} (4 רבעונים אחרונים)`,
          strength: floorStrength(scale(recent - prior, 0.03, 0.12)),
          rule: "המרווח התפעולי ב-4 הרבעונים האחרונים גבוה ב-3 נקודות אחוז לפחות מ-4 הרבעונים שלפניהם. עוצמה: 30 ב-3+ נקודות, 100 ב-12+ נקודות.",
          evidence: [
            { label: "מרווח תפעולי ב-4 הרבעונים הקודמים", value: pct(prior), source: d.source },
            { label: "מרווח תפעולי ב-4 הרבעונים האחרונים", value: pct(recent), source: d.source },
          ],
          risks: ["מרווחים יכולים להיות מחזוריים. כדאי לבדוק אם השיפור נובע מקיצוץ עלויות או מכוח תמחור."],
        });
      }
    }
  }

  // 4. Growth at a reasonable price (forward estimates).
  const fpe = d.metrics?.forwardPE ?? null;
  if (d.forwardRevenueCagr != null && d.forwardRevenueCagr >= 0.2 && fpe != null && fpe > 0 && fpe < 30) {
    out.push({
      ...base,
      id: `garp-${d.symbol}`,
      kind: "fundamental",
      direction: "potential_tailwind",
      title: `${d.symbol}: תחזית צמיחת הכנסות שנתית של ${pct(d.forwardRevenueCagr)} במכפיל רווח עתידי ${num(fpe, 1)}`,
      strength: floorStrength((scale(d.forwardRevenueCagr, 0.2, 0.4) + scale(fpe, 30, 10)) / 2),
      rule: "צמיחת הכנסות שנתית צפויה (לפי הערכות אנליסטים) של 20% לפחות, ומכפיל רווח עתידי בין 0 ל-30. עוצמה: 30 + ‏0.7 × ממוצע של ציון הצמיחה (20% → 0, 40% → 100) וציון המכפיל (30 → 0, 10 → 100).",
      evidence: [
        { label: "צמיחת הכנסות שנתית צפויה (הערכות אנליסטים)", value: pct(d.forwardRevenueCagr), source: d.source },
        { label: "מכפיל רווח עתידי", value: num(fpe, 1), source: d.source },
        { label: "חוב להון", value: num(d.metrics?.debtToEquity ?? null), source: d.source },
      ],
      risks: ["הערכות אנליסטים מתעדכנות לעיתים קרובות ויכולות לטעות.", "מכפיל נמוך יכול לשקף סיכונים שהשוק מתמחר."],
    });
  }
  return out;
}

// ---------------------------------------------------------------- charts
export function detectTechnicalOpportunities(d: SymbolDataset, now: Date): Opportunity[] {
  const out: Opportunity[] = [];
  const c = d.candles;
  if (c.length < 60) return out;
  const base = { symbol: d.symbol, sector: d.sector, relatedSymbols: [d.symbol], isDemo: d.isDemo, detectedAt: now.toISOString() };
  const closes = c.map((x) => x.close);
  const close = closes.at(-1)!;
  const s50 = last(sma(closes, 50));
  const s200 = closes.length >= 200 ? last(sma(closes, 200)) : null;
  const r = last(rsi(closes));
  const m = macd(closes);
  const lastDate = c.at(-1)!.date;

  const bo = detectBreakout(c);
  if (bo.detected) {
    out.push({
      ...base,
      id: `breakout-${d.symbol}-${lastDate}`,
      kind: "technical",
      direction: "potential_tailwind",
      title: `${d.symbol} פרצה מעל שיא 50 הימים בנפח גבוה`,
      strength: 70,
      rule: bo.criteria,
      evidence: [{ label: "זיהוי", value: bo.details, source: d.source }],
      risks: ["פריצות נכשלות לעיתים קרובות והמחיר חוזר מתחת לרמת הפריצה.", "כדאי לחכות להמשכיות בימי המסחר הבאים."],
    });
  }
  const db = detectDoubleBottom(c);
  if (db.detected) {
    out.push({
      ...base,
      id: `dbl-bottom-${d.symbol}-${lastDate}`,
      kind: "technical",
      direction: "potential_tailwind",
      title: `${d.symbol} השלימה תבנית תחתית כפולה`,
      strength: 60,
      rule: db.criteria,
      evidence: [{ label: "זיהוי", value: db.details, source: d.source }],
      risks: ["חזרה מתחת לקו הצוואר מבטלת את התבנית."],
    });
  }
  // MACD bullish crossover within the last 3 sessions while above SMA200.
  const hist = m.histogram;
  const recentCross = [1, 2, 3].some((k) => {
    const a = hist[hist.length - k - 1];
    const b = hist[hist.length - k];
    return a != null && b != null && a <= 0 && b > 0;
  });
  if (recentCross && s200 != null && close > s200) {
    out.push({
      ...base,
      id: `macd-${d.symbol}-${lastDate}`,
      kind: "technical",
      direction: "potential_tailwind",
      title: `${d.symbol}: חציית MACD חיובית בתוך מגמה עולה ארוכת טווח`,
      strength: 45,
      rule: "ה-MACD‏ (12,26,9) חצה מעל קו האות ב-3 ימי המסחר האחרונים, והסגירה מעל הממוצע הנע של 200 יום.",
      evidence: [
        { label: "סגירה מול SMA200", value: `${num(close)} מול ${num(s200)}`, source: d.source },
        { label: "היסטוגרמת MACD", value: num(last(hist), 3), source: d.source },
      ],
      risks: ["MACD הוא מדד מאחר ונותן אותות שווא בשוק דשדוש."],
    });
  }
  // Oversold pullback within an uptrend.
  if (r != null && r <= 35 && s200 != null && close > s200) {
    out.push({
      ...base,
      id: `pullback-${d.symbol}-${lastDate}`,
      kind: "technical",
      direction: "potential_tailwind",
      title: `${d.symbol}: תיקון למכירת יתר (RSI ${num(r, 0)}) מעל ממוצע 200 הימים`,
      strength: floorStrength(scale(r, 35, 20)),
      rule: "RSI‏ (14) של 35 ומטה, כשהסגירה עדיין מעל הממוצע הנע של 200 יום. עוצמה: 30 ב-RSI‏ 35, ‏100 ב-RSI‏ 20.",
      evidence: [
        { label: "RSI (14)", value: num(r, 1), source: d.source },
        { label: "סגירה מול SMA200", value: `${num(close)} מול ${num(s200)}`, source: d.source },
      ],
      risks: ["מכירת יתר יכולה להעמיק. שבירה של ממוצע 200 הימים מחלישה את התרחיש."],
    });
  }
  // Volume surge on an up day.
  const vols = c.slice(-21, -1).map((x) => x.volume);
  const avgVol = vols.reduce((a, b) => a + b, 0) / vols.length;
  const today = c.at(-1)!;
  const prevClose = c.at(-2)!.close;
  const relVol = avgVol > 0 ? today.volume / avgVol : 0;
  if (relVol >= 2.5 && today.close > prevClose && !bo.detected) {
    out.push({
      ...base,
      id: `volume-${d.symbol}-${lastDate}`,
      kind: "technical",
      direction: "potential_tailwind",
      title: `${d.symbol} עלתה בנפח של פי ${num(relVol, 1)} מהרגיל`,
      strength: floorStrength(scale(relVol, 2.5, 5)),
      rule: "נפח המסחר היום לפחות פי 2.5 מהממוצע של 20 יום, ביום עלייה. עוצמה: 30 בפי 2.5, ‏100 בפי 5.",
      evidence: [
        { label: "נפח יחסי", value: `פי ${num(relVol, 2)}`, source: d.source },
        { label: "שינוי יומי", value: pct((today.close - prevClose) / prevClose), source: d.source },
      ],
      risks: ["זינוק בנפח יכול לנבוע מחדשה חד-פעמית או מאיזון מדדים."],
    });
  }
  // Breakdown below support (headwind).
  const sr = detectSupportResistance(c);
  const support = sr.levels?.support?.at(-1);
  if (support != null && close < support * 0.98 && s50 != null && close < s50) {
    out.push({
      ...base,
      id: `breakdown-${d.symbol}-${lastDate}`,
      kind: "technical",
      direction: "potential_headwind",
      title: `${d.symbol} שברה את התמיכה סביב ${num(support)}`,
      strength: 50,
      rule: "הסגירה נמוכה ביותר מ-2% מרמת התמיכה הקרובה שזוהתה, ומתחת לממוצע הנע של 50 יום.",
      evidence: [{ label: "רמות תמיכה", value: sr.details, source: d.source }],
      risks: ["שבירות שווא יכולות להתהפך מהר."],
    });
  }
  return out;
}

// ---------------------------------------------------------------- geopolitics
export interface SectorReaction {
  sector: string;
  /** All tracked stocks in the sector. */
  symbols: string[];
  /** The ones with prices, which the average is based on. */
  priced: string[];
  avgChangeSince: number | null;
  /** Average change of the tracked stocks outside the sector. */
  marketChangeSince: number | null;
}

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function sectorReactionSince(datasets: SymbolDataset[], sector: string, baseDate: string): SectorReaction {
  const inSector = (d: SymbolDataset) => sectorGroup(d.sector) === sector || (sector === "AI" && sectorGroup(d.sector) === "Semiconductors");
  const moves = datasets.map((d) => ({ symbol: d.symbol, member: inSector(d), change: tradedSince(d.candles, baseDate) ? priceChangeSince(d.candles, baseDate) : null }));
  const changes = (member: boolean) => moves.flatMap((m) => (m.member === member && m.change != null ? [m.change] : []));
  return {
    sector,
    symbols: moves.filter((m) => m.member).map((m) => m.symbol),
    priced: moves.filter((m) => m.member && m.change != null).map((m) => m.symbol),
    avgChangeSince: average(changes(true)),
    marketChangeSince: average(changes(false)),
  };
}

const tradedSince = (candles: Candle[], date: string) => (candles.at(-1)?.date ?? "") > date;

/** Last date whose close came before the article: the previous day, unless it was published after the 16:00 New York close. */
export function baselineDate(publishedAt: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(publishedAt))
      .map((p) => [p.type, p.value]),
  );
  const day = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  if (Number(parts.hour) < 16) day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export function detectGeopoliticalOpportunities(news: NewsItem[], datasets: SymbolDataset[], now: Date): Opportunity[] {
  const out: Opportunity[] = [];
  const byTheme = new Map<string, { theme: ReturnType<typeof matchThemes>[number]; items: NewsItem[] }>();
  for (const n of news) {
    if (n.category !== "geopolitics" && n.category !== "macro" && n.category !== "other" && n.category !== "company") continue;
    for (const t of matchThemes(`${n.headline} ${n.summary}`)) {
      const entry = byTheme.get(t.id) ?? { theme: t, items: [] };
      entry.items.push(n);
      byTheme.set(t.id, entry);
    }
  }
  for (const { theme, items } of byTheme.values()) {
    const sorted = [...items].sort((a, b) => (a.publishedAt < b.publishedAt ? -1 : 1));
    const first = sorted[0];
    const sinceDate = first.publishedAt.slice(0, 10);
    const weight = (list: NewsItem[]) => list.reduce((a, i) => a + (i.reliability === "unverified" ? 0.5 : 1), 0);
    const isDemo = items.some((i) => i.meta.isDemo);
    for (const impact of theme.impacts) {
      const reaction = sectorReactionSince(datasets, impact.sector, baselineDate(first.publishedAt));
      const { avgChangeSince: move, marketChangeSince: market } = reaction;
      const score = geoScore({
        newsWeight: weight(items),
        directWeight: weight(items.filter((i) => detectSectors(`${i.headline} ${i.summary}`).includes(impact.sector))),
        direction: impact.direction,
        relativeMove: move == null || market == null ? null : move - market,
      });
      out.push({
        id: `geo-${theme.id}-${impact.sector}`,
        kind: "geopolitical",
        direction: impact.direction,
        title: `${theme.name}: ${sectorLabel(impact.sector)} · ${directionLabel(impact.direction)}`,
        symbol: null,
        sector: impact.sector,
        strength: score.total,
        rule: `חדשות תאמו את הנושא "${theme.name}". ההשפעה על הסקטור היא נטייה היסטורית מתועדת (${impact.rationale}) ולא תחזית. ${GEO_SCORE_RULE}`,
        evidence: [
          ...sorted.slice(-3).map((n) => ({
            label: `${n.source} · ${n.publishedAt.slice(0, 10)} · ${n.reliability === "unverified" ? "לא מאומת" : "דווח"}`,
            value: n.headline,
            source: n.source,
            url: n.url,
          })),
          {
            label: `תגובת סקטור ${sectorLabel(impact.sector)} מאז ${sinceDate}`,
            value:
              move != null
                ? `ממוצע ${pct(move)} ב-${reaction.priced.join(", ")}${market != null ? `, לעומת ${pct(market)} בשאר המניות במעקב` : ""} (${CONFIRMATION_LABELS[score.confirmation]})`
                : !reaction.symbols.length
                  ? "אין מניות במעקב בסקטור הזה"
                  : "עוד אין נתוני מסחר מאז הכתבה הראשונה",
          },
        ],
        risks: theme.risks,
        relatedSymbols: reaction.symbols,
        isDemo,
        detectedAt: now.toISOString(),
      });
    }
  }
  return out;
}

const CONFIRMATION_LABELS = { confirming: "השוק מאשר", contradicting: "השוק סותר", inconclusive: "לא חד-משמעי" } as const;

export function directionLabel(d: OpportunityDirection): string {
  return d === "potential_tailwind" ? "רוח גבית אפשרית" : d === "potential_headwind" ? "רוח נגדית אפשרית" : "השפעה מעורבת";
}

/** Percent change from the last close on/before `date` to the latest close. */
export function priceChangeSince(candles: Candle[], date: string): number | null {
  if (!candles.length) return null;
  let base: Candle | undefined;
  for (const c of candles) {
    if (c.date <= date) base = c;
    else break;
  }
  if (!base) return null;
  const lastC = candles.at(-1)!;
  if (lastC.date === base.date) return 0;
  return (lastC.close - base.close) / base.close;
}

export interface OpportunityScan {
  opportunities: Opportunity[];
  scannedSymbols: number;
  scannedNews: number;
  generatedAt: string;
}

export function scanOpportunities(datasets: SymbolDataset[], news: NewsItem[], now = new Date()): OpportunityScan {
  const opportunities = [
    ...datasets.flatMap((d) => [...detectEarningsOpportunities(d, now), ...detectTechnicalOpportunities(d, now)]),
    ...detectGeopoliticalOpportunities(news, datasets, now),
  ].sort((a, b) => b.strength - a.strength);
  return { opportunities, scannedSymbols: datasets.length, scannedNews: news.length, generatedAt: now.toISOString() };
}

/** Triggered ideas start at 30; the remaining 70 points reflect how far past the threshold the trigger fired. */
function floorStrength(scaled: number): number {
  return Math.round(30 + 0.7 * scaled);
}
