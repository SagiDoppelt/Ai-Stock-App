import { describe, expect, it } from "vitest";
import { computeResearchScore, scale, type ScoreInputs } from "@/lib/calc/scoring";
import { DEFAULT_FILTERS, screen } from "@/lib/calc/screener";
import type { ScreenerRow } from "@/lib/types/market";

const full: ScoreInputs = {
  revenueGrowth: 0.3, epsGrowth: 0.3, forwardPE: 10, debtToEquity: 0, operatingMargin: 0.3,
  rsi14: 60, priceVsSma50: 0.1, priceVsSma200: 0.2, analystBuyRatio: 0.8, analystCount: 20,
};
const empty: ScoreInputs = {
  revenueGrowth: null, epsGrowth: null, forwardPE: null, debtToEquity: null, operatingMargin: null,
  rsi14: null, priceVsSma50: null, priceVsSma200: null, analystBuyRatio: null, analystCount: null,
};

describe("research score", () => {
  it("scales linearly and clamps", () => {
    expect(scale(0.15, 0, 0.3)).toBeCloseTo(50);
    expect(scale(1, 0, 0.3)).toBe(100);
    expect(scale(25, 40, 10)).toBeCloseTo(50); // descending range
  });
  it("gives 100 when every input is at its best", () => {
    const s = computeResearchScore(full);
    expect(s.overall).toBe(100);
    expect(s.coverage).toBeCloseTo(1);
    expect(s.status).toBe("Attractive for Further Research");
  });
  it("never rewards missing data: one strong metric alone is Insufficient Data", () => {
    const s = computeResearchScore({ ...empty, revenueGrowth: 0.5 });
    expect(s.coverage).toBeCloseTo(0.3);
    expect(s.overall).toBeLessThanOrEqual(30);
    expect(s.status).toBe("Insufficient Data");
  });
  it("multiplies by coverage so partial data lowers the score", () => {
    const partial = computeResearchScore({ ...full, analystBuyRatio: null, analystCount: null });
    expect(partial.overall!).toBeLessThan(100);
    expect(partial.rawWeighted).toBe(100);
  });
  it("requires 3+ analysts for the consensus category", () => {
    const s = computeResearchScore({ ...full, analystCount: 2 });
    expect(s.categories.find((c) => c.id === "analyst_consensus")!.score).toBeNull();
  });
  it("flags elevated risk on weak financial health", () => {
    const s = computeResearchScore({ ...full, debtToEquity: 3, operatingMargin: -0.1 });
    expect(s.status).toBe("Elevated Risk");
  });
  it("returns no score with no data", () => {
    const s = computeResearchScore(empty);
    expect(s.overall).toBeNull();
    expect(s.status).toBe("Insufficient Data");
  });
});

const row = (o: Partial<ScreenerRow>): ScreenerRow => ({
  symbol: "T", name: "T", sector: "Technology", price: 10, changePercent: 0, marketCap: 1, revenueGrowth: null, epsGrowth: null,
  forwardRevenueCagr: null, forwardEpsCagr: null, forecastHorizonYears: null, forwardPE: null, debtToEquity: null, rsi14: null,
  aboveSma50: null, analystBuyRatio: null, meta: { source: "t", freshness: "demo", asOf: null, isDemo: true }, ...o,
});

describe("screener", () => {
  it("applies the default filters", () => {
    const pass = row({ forwardRevenueCagr: 0.25, forwardEpsCagr: 0.15, debtToEquity: 0.5, forwardPE: 20 });
    const fail = row({ forwardRevenueCagr: 0.1, forwardEpsCagr: 0.15, debtToEquity: 2, forwardPE: 20 });
    const [a, b] = screen([pass, fail], DEFAULT_FILTERS);
    expect(a.passes).toBe(true);
    expect(b.passes).toBe(false);
    expect(b.failed).toEqual(["צמיחת הכנסות שנתית", "חוב להון"]);
  });
  it("does not pass rows with missing data and lists what is missing", () => {
    const [r] = screen([row({ forwardRevenueCagr: 0.3, debtToEquity: 0.2, forwardPE: 15 })], DEFAULT_FILTERS);
    expect(r.passes).toBe(false);
    expect(r.missing).toEqual(["צמיחת EPS שנתית"]);
  });
  it("treats negative forward P/E as failing", () => {
    const [r] = screen([row({ forwardRevenueCagr: 0.3, forwardEpsCagr: 0.3, debtToEquity: 0.2, forwardPE: -5 })], DEFAULT_FILTERS);
    expect(r.failed).toContain("מכפיל רווח עתידי");
  });
  it("can disable filters and use TTM growth", () => {
    const [r] = screen([row({ revenueGrowth: 0.05, epsGrowth: 0.5 })], { ...DEFAULT_FILTERS, growthBasis: "ttm", minRevenueCagr: null, maxDebtToEquity: null, maxForwardPE: null });
    expect(r.passes).toBe(true);
  });
  it("returns an empty pass list when nothing matches", () => {
    expect(screen([row({})], DEFAULT_FILTERS).filter((r) => r.passes)).toHaveLength(0);
  });
});
