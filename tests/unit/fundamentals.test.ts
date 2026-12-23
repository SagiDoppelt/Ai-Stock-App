import { describe, expect, it } from "vitest";
import { cagr, debtToEquity, forwardGrowth, growth, historicalGrowth, margin } from "@/lib/calc/fundamentals";
import type { FinancialStatements } from "@/lib/types/market";

const statements = (rows: { y: number; revenue: number | null; eps: number | null }[]): FinancialStatements => ({
  symbol: "T",
  periodType: "annual",
  income: rows.map((r) => ({ period: `FY${r.y}`, date: `${r.y}-12-31`, revenue: r.revenue, grossProfit: null, operatingIncome: null, netIncome: null, eps: r.eps })),
  balance: [],
  cashFlow: [],
  meta: { source: "test", freshness: "demo", asOf: null, isDemo: true },
});

describe("growth math", () => {
  it("computes CAGR", () => {
    expect(cagr(100, 121, 2)).toBeCloseTo(0.1);
    expect(cagr(100, 100, 5)).toBeCloseTo(0);
  });
  it("returns null for CAGR across non-positive values or missing data", () => {
    expect(cagr(-1, 10, 2)).toBeNull();
    expect(cagr(10, -5, 2)).toBeNull();
    expect(cagr(null, 10, 2)).toBeNull();
    expect(cagr(10, 20, 0)).toBeNull();
  });
  it("computes YoY growth against |prev|", () => {
    expect(growth(100, 120)).toBeCloseTo(0.2);
    expect(growth(-100, -50)).toBeCloseTo(0.5);
    expect(growth(0, 10)).toBeNull();
  });
  it("computes debt-to-equity and rejects non-positive equity", () => {
    expect(debtToEquity(50, 100)).toBe(0.5);
    expect(debtToEquity(50, 0)).toBeNull();
    expect(debtToEquity(50, -10)).toBeNull();
    expect(debtToEquity(null, 10)).toBeNull();
  });
  it("computes margins", () => {
    expect(margin(25, 100)).toBe(0.25);
    expect(margin(25, 0)).toBeNull();
  });
});

describe("forward growth", () => {
  const st = statements([
    { y: 2023, revenue: 80, eps: 1 },
    { y: 2024, revenue: 100, eps: 2 },
  ]);
  it("uses the furthest estimate within 5 years and reports the horizon", () => {
    const f = forwardGrowth(st, [
      { fiscalYear: 2025, revenueAvg: 120, epsAvg: 2.4, numberOfAnalysts: 10 },
      { fiscalYear: 2026, revenueAvg: 144, epsAvg: 2.88, numberOfAnalysts: 8 },
    ]);
    expect(f.horizonYears).toBe(2);
    expect(f.revenueCagr).toBeCloseTo(0.2);
    expect(f.epsCagr).toBeCloseTo(0.2);
    expect(f.note).toMatch(/מכסות 2 שנים/);
  });
  it("is unavailable without estimates (never guessed)", () => {
    const f = forwardGrowth(st, []);
    expect(f.basis).toBe("unavailable");
    expect(f.revenueCagr).toBeNull();
  });
  it("ignores estimates beyond the horizon", () => {
    const f = forwardGrowth(st, [{ fiscalYear: 2031, revenueAvg: 500, epsAvg: 10, numberOfAnalysts: 1 }]);
    expect(f.basis).toBe("unavailable");
  });
  it("computes historical CAGR", () => {
    expect(historicalGrowth(st).revenueCagr).toBeCloseTo(0.25);
    expect(historicalGrowth(statements([{ y: 2024, revenue: 1, eps: 1 }])).years).toBeNull();
  });
});
