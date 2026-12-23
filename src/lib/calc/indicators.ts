/**
 * Deterministic technical indicators. All functions take arrays ordered
 * oldest -> newest and return arrays of the same length, with `null` where
 * there is not enough history to compute a value.
 */

export type Series = (number | null)[];

/** Simple moving average. */
export function sma(values: number[], period: number): Series {
  if (period <= 0) throw new Error("period must be > 0");
  const out: Series = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Exponential moving average, seeded with the SMA of the first `period` values. */
export function ema(values: number[], period: number): Series {
  if (period <= 0) throw new Error("period must be > 0");
  const out: Series = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/**
 * Relative Strength Index using Wilder's smoothing.
 * RSI = 100 - 100 / (1 + avgGain / avgLoss)
 */
export function rsi(closes: number[], period = 14): Series {
  const out: Series = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = rsiValue(avgGain, avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = rsiValue(avgGain, avgLoss);
  }
  return out;
}

function rsiValue(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export interface MacdResult {
  macd: Series;
  signal: Series;
  histogram: Series;
}

/** MACD (12, 26, 9 by default). macd = EMA(fast) - EMA(slow); signal = EMA(macd, signalPeriod). */
export function macd(closes: number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult {
  const fastE = ema(closes, fast);
  const slowE = ema(closes, slow);
  const macdLine: Series = closes.map((_, i) =>
    fastE[i] != null && slowE[i] != null ? (fastE[i] as number) - (slowE[i] as number) : null,
  );
  const firstIdx = macdLine.findIndex((v) => v != null);
  const signal: Series = new Array(closes.length).fill(null);
  if (firstIdx >= 0) {
    const compact = macdLine.slice(firstIdx) as number[];
    const sig = ema(compact, signalPeriod);
    sig.forEach((v, j) => (signal[firstIdx + j] = v));
  }
  const histogram: Series = macdLine.map((m, i) =>
    m != null && signal[i] != null ? m - (signal[i] as number) : null,
  );
  return { macd: macdLine, signal, histogram };
}

/**
 * Commodity Channel Index.
 * CCI = (TP - SMA(TP)) / (0.015 * meanDeviation), TP = (high + low + close) / 3
 */
export function cci(highs: number[], lows: number[], closes: number[], period = 20): Series {
  const n = closes.length;
  const out: Series = new Array(n).fill(null);
  const tp = closes.map((c, i) => (highs[i] + lows[i] + c) / 3);
  for (let i = period - 1; i < n; i++) {
    const window = tp.slice(i - period + 1, i + 1);
    const mean = window.reduce((a, b) => a + b, 0) / period;
    const meanDev = window.reduce((a, b) => a + Math.abs(b - mean), 0) / period;
    out[i] = meanDev === 0 ? 0 : (tp[i] - mean) / (0.015 * meanDev);
  }
  return out;
}

/** Last non-null value of a series, or null. */
export function last(series: Series): number | null {
  for (let i = series.length - 1; i >= 0; i--) if (series[i] != null) return series[i] as number;
  return null;
}

export interface IndicatorReading {
  name: string;
  value: number | null;
  /** Short, rules-based interpretation (not a recommendation). */
  interpretation: string;
  signal: "bullish" | "bearish" | "neutral" | "unavailable";
}

export function interpretRsi(value: number | null): IndicatorReading {
  if (value == null)
    return { name: "RSI (14)", value, interpretation: "אין מספיק היסטוריית מחירים.", signal: "unavailable" };
  if (value >= 70)
    return { name: "RSI (14)", value, interpretation: "מעל 70: אזור קניית יתר. המומנטום חזק אבל מתוח.", signal: "bearish" };
  if (value <= 30)
    return { name: "RSI (14)", value, interpretation: "מתחת ל-30: אזור מכירת יתר. ייתכן שלחץ המכירות מתמצה.", signal: "bullish" };
  return { name: "RSI (14)", value, interpretation: "בין 30 ל-70: אין קריאה קיצונית.", signal: "neutral" };
}

export function interpretMacd(m: MacdResult): IndicatorReading {
  const h = last(m.histogram);
  const prevH = (() => {
    let seen = false;
    for (let i = m.histogram.length - 1; i >= 0; i--) {
      if (m.histogram[i] == null) continue;
      if (seen) return m.histogram[i] as number;
      seen = true;
    }
    return null;
  })();
  if (h == null)
    return { name: "MACD (12,26,9)", value: null, interpretation: "אין מספיק היסטוריית מחירים.", signal: "unavailable" };
  if (prevH != null && prevH <= 0 && h > 0)
    return { name: "MACD (12,26,9)", value: h, interpretation: "ה-MACD חצה זה עתה מעל קו האות (חצייה חיובית).", signal: "bullish" };
  if (prevH != null && prevH >= 0 && h < 0)
    return { name: "MACD (12,26,9)", value: h, interpretation: "ה-MACD חצה זה עתה מתחת לקו האות (חצייה שלילית).", signal: "bearish" };
  return {
    name: "MACD (12,26,9)",
    value: h,
    interpretation: h > 0 ? "ה-MACD מעל קו האות: מומנטום חיובי." : "ה-MACD מתחת לקו האות: מומנטום שלילי.",
    signal: h > 0 ? "bullish" : "bearish",
  };
}

export function interpretCci(value: number | null): IndicatorReading {
  if (value == null)
    return { name: "CCI (20)", value, interpretation: "אין מספיק היסטוריית מחירים.", signal: "unavailable" };
  if (value > 100)
    return { name: "CCI (20)", value, interpretation: "מעל 100+: המחיר גבוה משמעותית מהממוצע האחרון (מגמה חזקה או מתיחת יתר).", signal: "bullish" };
  if (value < -100)
    return { name: "CCI (20)", value, interpretation: "מתחת ל-100-: המחיר נמוך משמעותית מהממוצע האחרון (מגמה חלשה או מכירת יתר).", signal: "bearish" };
  return { name: "CCI (20)", value, interpretation: "בין 100- ל-100+: המחיר קרוב לממוצע האחרון.", signal: "neutral" };
}
