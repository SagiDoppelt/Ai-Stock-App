import { describe, expect, it } from "vitest";
import type { Candle } from "@/lib/types/market";
import { detectBreakout, detectDoubleBottom, detectTrend, linearRegression } from "@/lib/calc/patterns";
import { analyzeVolume } from "@/lib/calc/volume";
import { marketStatus, nextTradingDay, previousTradingDay, shouldGenerateReport, tradingDayInfo } from "@/lib/market/calendar";

const mk = (closes: number[], vol = 1000, lastVol = vol): Candle[] =>
  closes.map((c, i) => ({ date: `2024-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`, open: c, high: c * 1.005, low: c * 0.995, close: c, volume: i === closes.length - 1 ? lastVol : vol }));

describe("patterns", () => {
  it("fits a regression line", () => {
    const r = linearRegression([1, 2, 3, 4]);
    expect(r.slope).toBeCloseTo(1);
    expect(r.r2).toBeCloseTo(1);
  });
  it("detects a breakout only with price AND volume confirmation", () => {
    const base = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i) * 2);
    expect(detectBreakout(mk([...base, 110], 1000, 2000)).detected).toBe(true);
    expect(detectBreakout(mk([...base, 110], 1000, 1000)).detected).toBe(false); // no volume
    expect(detectBreakout(mk([...base, 101], 1000, 3000)).detected).toBe(false); // no new high
  });
  it("requires 200 sessions for trend classification", () => {
    expect(detectTrend(mk(Array(50).fill(10)))[0].detected).toBe(false);
    const up = Array.from({ length: 220 }, (_, i) => 100 + i);
    expect(detectTrend(mk(up))[0].detected).toBe(true);
    expect(detectTrend(mk(up))[1].detected).toBe(false);
  });
  it("does not report a double bottom that has not broken the neckline", () => {
    const path = [
      ...Array.from({ length: 30 }, (_, i) => 120 - i),
      ...Array.from({ length: 20 }, (_, i) => 90 + i * 0.6),
      ...Array.from({ length: 20 }, (_, i) => 102 - i * 0.6),
      ...Array.from({ length: 20 }, (_, i) => 90 + i * 0.3),
    ];
    const r = detectDoubleBottom(mk(path));
    expect(r.detected).toBe(false);
  });
  it("estimates volume pressure and labels it as an estimate", () => {
    const v = analyzeVolume(mk(Array.from({ length: 30 }, (_, i) => 100 + i)));
    expect(v.pressureEstimate).toContain("estimated");
    expect(v.notes[0]).toMatch(/הערכה/);
    expect(analyzeVolume(mk([1, 2, 3])).pressureEstimate).toBe("unavailable");
  });
});

describe("NYSE calendar", () => {
  it("knows holidays, weekends and early closes", () => {
    expect(tradingDayInfo("2026-12-25").isTradingDay).toBe(false);
    expect(tradingDayInfo("2026-11-26").holiday).toBe("חג ההודיה");
    expect(tradingDayInfo("2026-12-24").earlyClose).toBeTruthy();
    expect(tradingDayInfo("2026-12-24").closeMinutes).toBe(13 * 60);
    expect(tradingDayInfo("2026-12-19").isTradingDay).toBe(false); // Saturday
    expect(tradingDayInfo("2027-07-05").isTradingDay).toBe(false);
  });
  it("finds next/previous trading days across holidays", () => {
    expect(nextTradingDay("2026-12-24")).toBe("2026-12-28");
    expect(previousTradingDay("2026-12-28")).toBe("2026-12-24");
  });
  it("computes session phase in New York time across DST", () => {
    expect(marketStatus(new Date("2026-07-15T14:00:00Z")).phase).toBe("regular"); // 10:00 EDT
    expect(marketStatus(new Date("2026-12-15T14:00:00Z")).phase).toBe("pre_market"); // 09:00 EST
    expect(marketStatus(new Date("2026-12-15T15:00:00Z")).phase).toBe("regular"); // 10:00 EST
    expect(marketStatus(new Date("2026-12-24T18:30:00Z")).phase).toBe("after_hours"); // 13:30 EST on early close
    expect(marketStatus(new Date("2026-12-25T15:00:00Z")).phase).toBe("closed");
  });
  it("gates scheduled reports by ET window and trading day", () => {
    expect(shouldGenerateReport("pre_market", new Date("2026-12-15T13:15:00Z")).ok).toBe(true); // 08:15 EST
    expect(shouldGenerateReport("pre_market", new Date("2026-12-15T12:15:00Z")).ok).toBe(false); // 07:15 EST
    expect(shouldGenerateReport("pre_market", new Date("2026-07-15T12:15:00Z")).ok).toBe(true); // 08:15 EDT
    expect(shouldGenerateReport("post_market", new Date("2026-12-15T21:45:00Z")).ok).toBe(true); // 16:45 EST
    expect(shouldGenerateReport("post_market", new Date("2026-12-24T18:45:00Z")).ok).toBe(true); // 13:45 early close
    expect(shouldGenerateReport("post_market", new Date("2026-12-25T21:45:00Z")).reason).toMatch(/חג/);
  });
});
