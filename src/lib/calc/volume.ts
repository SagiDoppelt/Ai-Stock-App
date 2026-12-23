/**
 * Volume analysis. Daily OHLCV data cannot show actual order flow, so any
 * "buying/selling pressure" here is an *estimate* derived from price/volume
 * relationships, and is labelled as such in the UI.
 */
import type { Candle } from "@/lib/types/market";
import { linearRegression } from "./patterns";

export interface VolumeAnalysis {
  latestVolume: number | null;
  avgVolume20: number | null;
  avgVolume50: number | null;
  relativeVolume: number | null;
  /** Fractional change per session of the 20-session volume regression, relative to its mean. */
  volumeTrend: "rising" | "falling" | "flat" | "unavailable";
  /** Up-volume / down-volume over the last 20 sessions (estimate, not order flow). */
  upDownVolumeRatio: number | null;
  pressureEstimate: "accumulation (estimated)" | "distribution (estimated)" | "balanced (estimated)" | "unavailable";
  notes: string[];
}

export function analyzeVolume(candles: Candle[]): VolumeAnalysis {
  const notes = [
    "הלחץ הוא הערכה לפי כיוון המחיר היומי והנפח. זו לא מדידה של פקודות קנייה ומכירה בפועל.",
  ];
  if (candles.length < 21) {
    return {
      latestVolume: candles.at(-1)?.volume ?? null,
      avgVolume20: null,
      avgVolume50: null,
      relativeVolume: null,
      volumeTrend: "unavailable",
      upDownVolumeRatio: null,
      pressureEstimate: "unavailable",
      notes: ["נדרשים לפחות 21 ימי מסחר של נתוני נפח.", ...notes],
    };
  }
  const vols = candles.map((c) => c.volume);
  const latest = vols.at(-1)!;
  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const avg20 = avg(vols.slice(-21, -1));
  const avg50 = vols.length >= 51 ? avg(vols.slice(-51, -1)) : null;
  const reg = linearRegression(vols.slice(-20));
  const m = avg(vols.slice(-20));
  const rel = m > 0 ? reg.slope / m : 0;
  const volumeTrend = rel > 0.01 ? "rising" : rel < -0.01 ? "falling" : "flat";
  let up = 0;
  let down = 0;
  const last20 = candles.slice(-20);
  for (let i = 0; i < last20.length; i++) {
    const prevClose = i === 0 ? candles[candles.length - 21].close : last20[i - 1].close;
    if (last20[i].close > prevClose) up += last20[i].volume;
    else if (last20[i].close < prevClose) down += last20[i].volume;
  }
  const ratio = down > 0 ? up / down : up > 0 ? Infinity : null;
  const pressureEstimate =
    ratio == null
      ? "unavailable"
      : ratio > 1.3
        ? "accumulation (estimated)"
        : ratio < 0.77
          ? "distribution (estimated)"
          : "balanced (estimated)";
  return {
    latestVolume: latest,
    avgVolume20: avg20,
    avgVolume50: avg50,
    relativeVolume: avg20 > 0 ? latest / avg20 : null,
    volumeTrend,
    upDownVolumeRatio: ratio === Infinity ? null : ratio,
    pressureEstimate,
    notes,
  };
}
