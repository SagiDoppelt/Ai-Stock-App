import { describe, expect, it } from "vitest";
import { cci, ema, last, macd, rsi, sma, interpretRsi } from "@/lib/calc/indicators";

describe("sma / ema", () => {
  it("computes a simple moving average", () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });
  it("seeds EMA with the SMA and applies k = 2/(n+1)", () => {
    const e = ema([1, 2, 3, 4, 5], 3);
    expect(e[2]).toBeCloseTo(2);
    expect(e[3]).toBeCloseTo(3); // 4*0.5 + 2*0.5
    expect(e[4]).toBeCloseTo(4);
  });
  it("rejects invalid periods", () => {
    expect(() => sma([1], 0)).toThrow();
  });
});

describe("rsi", () => {
  it("is 100 for a series that only rises and 0 for one that only falls", () => {
    const up = Array.from({ length: 30 }, (_, i) => 100 + i);
    expect(last(rsi(up))).toBe(100);
    const down = up.slice().reverse();
    expect(last(rsi(down))).toBeCloseTo(0);
  });
  it("matches a hand-computed Wilder RSI", () => {
    // period 2: deltas +1, -1 -> avgGain .5, avgLoss .5 -> RSI 50; then +2: gain (0.5*1+2)/2=1.25, loss 0.25 -> RS 5 -> 83.33
    const r = rsi([10, 11, 10, 12], 2);
    expect(r[2]).toBeCloseTo(50);
    expect(r[3]).toBeCloseTo(83.333, 2);
  });
  it("returns nulls with insufficient history", () => {
    expect(rsi([1, 2, 3], 14).every((v) => v === null)).toBe(true);
  });
  it("interprets thresholds", () => {
    expect(interpretRsi(75).signal).toBe("bearish");
    expect(interpretRsi(25).signal).toBe("bullish");
    expect(interpretRsi(null).signal).toBe("unavailable");
  });
});

describe("macd", () => {
  it("is zero for a flat series", () => {
    const m = macd(Array(60).fill(50));
    expect(last(m.macd)).toBeCloseTo(0);
    expect(last(m.signal)).toBeCloseTo(0);
    expect(last(m.histogram)).toBeCloseTo(0);
  });
  it("is positive in a steady uptrend", () => {
    const m = macd(Array.from({ length: 80 }, (_, i) => 100 + i));
    expect(last(m.macd)!).toBeGreaterThan(0);
  });
});

describe("cci", () => {
  it("is 0 for constant prices", () => {
    const n = 25;
    expect(last(cci(Array(n).fill(10), Array(n).fill(10), Array(n).fill(10)))).toBe(0);
  });
  it("matches a hand-computed value", () => {
    // TP = 1,2,3 (period 3): mean 2, meanDev 2/3, CCI = (3-2)/(0.015*0.6667) = 100
    expect(cci([1, 2, 3], [1, 2, 3], [1, 2, 3], 3)[2]).toBeCloseTo(100);
  });
});
