/**
 * Rules-based chart pattern detection. Every detector documents its exact
 * criteria and returns `detected: false` with the reason when the criteria
 * are not met. Nothing here predicts the future; it only describes what the
 * price series currently shows.
 */
import { ltr } from "@/lib/format";
import type { Candle } from "@/lib/types/market";
import { sma } from "./indicators";

export interface PatternResult {
  id: "uptrend" | "downtrend" | "channel_up" | "double_bottom" | "breakout" | "support_resistance";
  name: string;
  detected: boolean;
  /** Plain-language explanation of what was checked and found. */
  details: string;
  /** Documented criteria for the detector. */
  criteria: string;
  levels?: { support?: number[]; resistance?: number[]; breakoutLevel?: number };
}

/** Ordinary least-squares slope/intercept of y over x = 0..n-1. */
export function linearRegression(y: number[]): { slope: number; intercept: number; r2: number } {
  const n = y.length;
  if (n < 2) return { slope: 0, intercept: y[0] ?? 0, r2: 0 };
  const xMean = (n - 1) / 2;
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (y[i] - yMean);
    den += (i - xMean) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = yMean - slope * xMean;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slope * i;
    ssRes += (y[i] - pred) ** 2;
    ssTot += (y[i] - yMean) ** 2;
  }
  return { slope, intercept, r2: ssTot === 0 ? 0 : 1 - ssRes / ssTot };
}

/** Indices of local minima/maxima where the point is the extreme of a +/- `window` neighborhood. */
export function findPivots(values: number[], window = 5, kind: "low" | "high"): number[] {
  const idx: number[] = [];
  for (let i = window; i < values.length - window; i++) {
    let ok = true;
    for (let j = i - window; j <= i + window; j++) {
      if (j === i) continue;
      if (kind === "low" ? values[j] < values[i] : values[j] > values[i]) {
        ok = false;
        break;
      }
    }
    if (ok) idx.push(i);
  }
  return idx;
}

const TREND_CRITERIA =
  "60 ימי המסחר האחרונים: סגירה > SMA50 > SMA200 (מגמה עולה) או סגירה < SMA50 < SMA200 (מגמה יורדת), ושיפוע הרגרסיה של מחירי הסגירה ב-60 יום באותו כיוון עם R² ≥ 0.5.";

export function detectTrend(candles: Candle[]): PatternResult[] {
  const closes = candles.map((c) => c.close);
  if (closes.length < 200) {
    const reason = `נדרשים לפחות 200 ימי מסחר של היסטוריה. יש ${closes.length}.`;
    return [
      { id: "uptrend", name: "מגמה עולה", detected: false, details: reason, criteria: TREND_CRITERIA },
      { id: "downtrend", name: "מגמה יורדת", detected: false, details: reason, criteria: TREND_CRITERIA },
    ];
  }
  const s50 = sma(closes, 50).at(-1) as number;
  const s200 = sma(closes, 200).at(-1) as number;
  const close = closes.at(-1) as number;
  const reg = linearRegression(closes.slice(-60));
  const up = close > s50 && s50 > s200 && reg.slope > 0 && reg.r2 >= 0.5;
  const down = close < s50 && s50 < s200 && reg.slope < 0 && reg.r2 >= 0.5;
  const facts = `סגירה ${close.toFixed(2)}, SMA50 ${s50.toFixed(2)}, SMA200 ${s200.toFixed(2)}, שיפוע 60 יום ${ltr(reg.slope.toFixed(3))} ליום, R² ${reg.r2.toFixed(2)}.`;
  return [
    { id: "uptrend", name: "מגמה עולה", detected: up, details: facts, criteria: TREND_CRITERIA },
    { id: "downtrend", name: "מגמה יורדת", detected: down, details: facts, criteria: TREND_CRITERIA },
  ];
}

const CHANNEL_CRITERIA =
  "60 ימי המסחר האחרונים: קווי רגרסיה דרך נקודות השיא ונקודות השפל (פיבוטים של ±5 ימים, לפחות 2 מכל סוג) נוטים שניהם כלפי מעלה, מקבילים בערך (הפרש של עד 50% בשיפוע), והסגירה האחרונה נמצאת ביניהם.";

export function detectChannelUp(candles: Candle[]): PatternResult {
  const recent = candles.slice(-60);
  const base = { id: "channel_up" as const, name: "ערוץ עולה", criteria: CHANNEL_CRITERIA };
  if (recent.length < 60) return { ...base, detected: false, details: "נדרשים לפחות 60 ימי מסחר." };
  const highs = recent.map((c) => c.high);
  const lows = recent.map((c) => c.low);
  const ph = findPivots(highs, 5, "high");
  const pl = findPivots(lows, 5, "low");
  if (ph.length < 2 || pl.length < 2)
    return { ...base, detected: false, details: `נמצאו ${ph.length} נקודות שיא ו-${pl.length} נקודות שפל. נדרשות 2 מכל סוג.` };
  const fit = (idx: number[], vals: number[]) => {
    const xm = idx.reduce((a, b) => a + b, 0) / idx.length;
    const ym = idx.reduce((a, i) => a + vals[i], 0) / idx.length;
    let num = 0;
    let den = 0;
    for (const i of idx) {
      num += (i - xm) * (vals[i] - ym);
      den += (i - xm) ** 2;
    }
    const slope = den === 0 ? 0 : num / den;
    return { slope, intercept: ym - slope * xm };
  };
  const top = fit(ph, highs);
  const bottom = fit(pl, lows);
  const lastI = recent.length - 1;
  const close = recent[lastI].close;
  const upper = top.intercept + top.slope * lastI;
  const lower = bottom.intercept + bottom.slope * lastI;
  const parallel =
    top.slope > 0 && bottom.slope > 0 && Math.abs(top.slope - bottom.slope) <= 0.5 * Math.max(top.slope, bottom.slope);
  const inside = close <= upper * 1.01 && close >= lower * 0.99;
  const detected = parallel && inside;
  return {
    ...base,
    detected,
    details: `שיפוע הקו העליון ${ltr(top.slope.toFixed(3))}, שיפוע הקו התחתון ${ltr(bottom.slope.toFixed(3))}. הערוץ כרגע ${lower.toFixed(2)}–${upper.toFixed(2)}, סגירה ${close.toFixed(2)}.`,
    levels: { support: [round2(lower)], resistance: [round2(upper)] },
  };
}

const DOUBLE_BOTTOM_CRITERIA =
  "ב-120 ימי המסחר האחרונים: שתי נקודות שפל (±5 ימים) במרחק של 15 ימים לפחות זו מזו, שהמחירים שלהן בטווח של 3% זה מזה, ושביניהן שיא שגבוה לפחות ב-8% מהשפל. התבנית מאושרת כשהסגירה האחרונה מעל השיא האמצעי (קו הצוואר).";

export function detectDoubleBottom(candles: Candle[]): PatternResult {
  const recent = candles.slice(-120);
  const base = { id: "double_bottom" as const, name: "תחתית כפולה (Double Bottom)", criteria: DOUBLE_BOTTOM_CRITERIA };
  if (recent.length < 40) return { ...base, detected: false, details: "נדרשים לפחות 40 ימי מסחר." };
  const lows = recent.map((c) => c.low);
  const highs = recent.map((c) => c.high);
  const pl = findPivots(lows, 5, "low");
  const close = recent.at(-1)!.close;
  let best: { a: number; b: number; neck: number } | null = null;
  for (let x = 0; x < pl.length; x++) {
    for (let y = x + 1; y < pl.length; y++) {
      const a = pl[x];
      const b = pl[y];
      if (b - a < 15) continue;
      const la = lows[a];
      const lb = lows[b];
      if (Math.abs(la - lb) / Math.min(la, lb) > 0.03) continue;
      const neck = Math.max(...highs.slice(a, b + 1));
      if (neck < Math.max(la, lb) * 1.08) continue;
      if (!best || b > best.b) best = { a, b, neck };
    }
  }
  if (!best) return { ...base, detected: false, details: "לא נמצא זוג נקודות שפל דומות עם שיא משמעותי ביניהן." };
  const confirmed = close > best.neck;
  return {
    ...base,
    detected: confirmed,
    details: confirmed
      ? `נקודות שפל ב-${lows[best.a].toFixed(2)} וב-${lows[best.b].toFixed(2)}. הסגירה ${close.toFixed(2)} מעל קו הצוואר ${best.neck.toFixed(2)}.`
      : `נמצאו שתי נקודות שפל דומות (${lows[best.a].toFixed(2)}, ${lows[best.b].toFixed(2)}), אבל הסגירה ${close.toFixed(2)} עוד לא פרצה את קו הצוואר ${best.neck.toFixed(2)}. התבנית לא מאושרת.`,
    levels: { support: [round2(Math.min(lows[best.a], lows[best.b]))], resistance: [round2(best.neck)] },
  };
}

const BREAKOUT_CRITERIA =
  "הסגירה האחרונה מעל השיא הגבוה ביותר של 50 ימי המסחר הקודמים (לא כולל היום), והנפח היום לפחות פי 1.5 מהנפח הממוצע של 20 יום.";

export function detectBreakout(candles: Candle[]): PatternResult {
  const base = { id: "breakout" as const, name: "פריצה", criteria: BREAKOUT_CRITERIA };
  if (candles.length < 51) return { ...base, detected: false, details: "נדרשים לפחות 51 ימי מסחר." };
  const today = candles.at(-1)!;
  const prior = candles.slice(-51, -1);
  const level = Math.max(...prior.map((c) => c.high));
  const vols = candles.slice(-21, -1).map((c) => c.volume);
  const avgVol = vols.reduce((a, b) => a + b, 0) / vols.length;
  const relVol = avgVol > 0 ? today.volume / avgVol : 0;
  const detected = today.close > level && relVol >= 1.5;
  return {
    ...base,
    detected,
    details: `סגירה ${today.close.toFixed(2)} מול שיא 50 יום ${level.toFixed(2)}. נפח יחסי פי ${relVol.toFixed(2)}.`,
    levels: { breakoutLevel: round2(level) },
  };
}

const SR_CRITERIA =
  "נקודות שיא ושפל (±5 ימים) ב-120 ימי המסחר האחרונים מקובצות בטווח של 1.5%. רמה צריכה לפחות 2 נגיעות. תמיכה = רמות מתחת לסגירה האחרונה, התנגדות = רמות מעליה.";

export function detectSupportResistance(candles: Candle[]): PatternResult {
  const base = { id: "support_resistance" as const, name: "תמיכה / התנגדות", criteria: SR_CRITERIA };
  const recent = candles.slice(-120);
  if (recent.length < 30) return { ...base, detected: false, details: "נדרשים לפחות 30 ימי מסחר." };
  const pts = [
    ...findPivots(recent.map((c) => c.low), 5, "low").map((i) => recent[i].low),
    ...findPivots(recent.map((c) => c.high), 5, "high").map((i) => recent[i].high),
  ].sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const p of pts) {
    const lastCluster = clusters.at(-1);
    if (lastCluster && Math.abs(p - mean(lastCluster)) / mean(lastCluster) <= 0.015) lastCluster.push(p);
    else clusters.push([p]);
  }
  const levels = clusters.filter((c) => c.length >= 2).map((c) => round2(mean(c)));
  const close = recent.at(-1)!.close;
  const support = levels.filter((l) => l < close).slice(-3);
  const resistance = levels.filter((l) => l >= close).slice(0, 3);
  return {
    ...base,
    detected: levels.length > 0,
    details: levels.length
      ? `תמיכה: ${support.join(", ") || "אין מתחת למחיר"}. התנגדות: ${resistance.join(", ") || "אין מעל המחיר"}.`
      : "אף רמת מחיר לא נבדקה פעמיים לפחות.",
    levels: { support, resistance },
  };
}

export function detectAllPatterns(candles: Candle[]): PatternResult[] {
  return [
    ...detectTrend(candles),
    detectChannelUp(candles),
    detectDoubleBottom(candles),
    detectBreakout(candles),
    detectSupportResistance(candles),
  ];
}

function mean(a: number[]) {
  return a.reduce((x, y) => x + y, 0) / a.length;
}
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
