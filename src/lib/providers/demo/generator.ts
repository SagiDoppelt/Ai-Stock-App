/**
 * Deterministic synthetic data for Demo Mode. Seeded per symbol so pages are
 * stable across reloads on the same day. NOT market data.
 */
import type { Candle } from "@/lib/types/market";
import { tradingDayInfo, addDays } from "@/lib/market/calendar";
import type { DemoCompany, DemoShape } from "./universe";

/** Mulberry32 PRNG. */
export function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function gaussian(rand: () => number) {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Last `n` trading days up to and including `endDate` (or the last trading day before it). */
export function tradingDays(endDate: string, n: number): string[] {
  const days: string[] = [];
  let d = endDate;
  while (days.length < n) {
    if (tradingDayInfo(d).isTradingDay) days.push(d);
    d = addDays(d, -1);
  }
  return days.reverse();
}

/** Deterministic log-price target path for a shape, length n, starting at 0. */
function shapePath(shape: DemoShape, n: number): { path: number[]; quiet: (i: number) => boolean } {
  const path = new Array(n).fill(0);
  let quiet = (_i: number) => false;
  const ln = Math.log;
  switch (shape) {
    case "uptrend":
      for (let i = 0; i < n; i++) path[i] = 0.0011 * i;
      break;
    case "downtrend":
      for (let i = 0; i < n; i++) path[i] = -0.0011 * i;
      break;
    case "sideways":
      for (let i = 0; i < n; i++) path[i] = 0.04 * Math.sin(i / 23);
      break;
    case "rally": {
      for (let i = 0; i < n; i++) path[i] = i < n - 20 ? 0.0002 * i : 0.0002 * (n - 20) + ln(1.12) * ((i - (n - 20)) / 19);
      break;
    }
    case "selloff": {
      for (let i = 0; i < n; i++) path[i] = i < n - 20 ? 0.0003 * i : 0.0003 * (n - 20) - ln(1 / 0.86) * ((i - (n - 20)) / 19);
      break;
    }
    case "breakout": {
      const start = n - 60;
      for (let i = 0; i < n; i++) {
        if (i < start) path[i] = 0.0014 * i;
        else if (i < n - 1) path[i] = 0.0014 * start + 0.012 * Math.sin((i - start) / 4);
        else path[i] = 0.0014 * start + ln(1.07);
      }
      quiet = (i) => i >= start;
      break;
    }
    case "double_bottom": {
      // decline to first low at n-90, rally to neckline at n-60, retest low at n-30, rally above neckline.
      const pts: [number, number][] = [
        [0, 0],
        [n - 150, 0.05],
        [n - 90, -ln(1.25)],
        [n - 60, -ln(1.25) + ln(1.13)],
        [n - 30, -ln(1.25) + 0.005],
        [n - 1, -ln(1.25) + ln(1.17)],
      ];
      for (let i = 0; i < n; i++) {
        let k = 0;
        while (k < pts.length - 2 && i > pts[k + 1][0]) k++;
        const [x0, y0] = pts[k];
        const [x1, y1] = pts[k + 1];
        path[i] = y0 + ((y1 - y0) * (i - x0)) / Math.max(1, x1 - x0);
      }
      quiet = (i) => i >= n - 100;
      break;
    }
    case "pullback": {
      for (let i = 0; i < n; i++) path[i] = i < n - 12 ? 0.0016 * i : 0.0016 * (n - 12) - ln(1 / 0.9) * ((i - (n - 12)) / 11);
      quiet = (i) => i >= n - 14;
      break;
    }
    case "breakdown": {
      for (let i = 0; i < n; i++) path[i] = i < n - 8 ? 0.03 * Math.sin(i / 15) : 0.03 * Math.sin((n - 8) / 15) - ln(1 / 0.85) * ((i - (n - 8)) / 7);
      quiet = (i) => i >= n - 8;
      break;
    }
  }
  return { path, quiet };
}

export function generateCandles(c: Pick<DemoCompany, "symbol" | "startPrice" | "shape" | "sharesOutM">, endDate: string, sessions = 300): Candle[] {
  const days = tradingDays(endDate, sessions);
  const rand = prng(hashString(`${c.symbol}:${endDate}`));
  const { path, quiet } = shapePath(c.shape, sessions);
  const baseVol = c.sharesOutM * 1e6 * 0.004;
  const out: Candle[] = [];
  let ar = 0;
  let prevClose = c.startPrice;
  for (let i = 0; i < sessions; i++) {
    const sigma = quiet(i) ? 0.004 : 0.011;
    ar = 0.5 * ar + sigma * gaussian(rand);
    const close = c.startPrice * Math.exp(path[i] + ar);
    const open = i === 0 ? close : prevClose * (1 + 0.003 * gaussian(rand));
    const high = Math.max(open, close) * (1 + Math.abs(0.006 * gaussian(rand)));
    const low = Math.min(open, close) * (1 - Math.abs(0.006 * gaussian(rand)));
    let volume = baseVol * (1 + 0.25 * gaussian(rand));
    if (c.shape === "breakout" && i === sessions - 1) volume = baseVol * 2.6;
    out.push({
      date: days[i],
      open: round(open),
      high: round(high),
      low: round(low),
      close: round(close),
      volume: Math.max(1000, Math.round(volume)),
    });
    prevClose = close;
  }
  return out;
}

export function generateIndexSeries(symbol: string, start: number, drift: number, endDate: string, sessions = 60): Candle[] {
  const days = tradingDays(endDate, sessions);
  const rand = prng(hashString(`${symbol}:${endDate}`));
  let price = start;
  return days.map((date) => {
    price *= 1 + drift + 0.008 * gaussian(rand);
    const p = round(price);
    return { date, open: p, high: p, low: p, close: p, volume: 0 };
  });
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}
