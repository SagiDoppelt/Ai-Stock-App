/**
 * Fundamental calculations: growth rates, leverage, margins and forward CAGR
 * from analyst estimates. Every function returns null instead of guessing
 * when inputs are missing or not meaningful.
 */
import type { AnalystEstimate, FinancialStatements } from "@/lib/types/market";

/**
 * Compound annual growth rate: (end / start)^(1/years) - 1.
 * Returns null for non-positive inputs (CAGR is undefined across sign changes).
 */
export function cagr(start: number | null, end: number | null, years: number): number | null {
  if (start == null || end == null || years <= 0) return null;
  if (start <= 0 || end <= 0) return null;
  return Math.pow(end / start, 1 / years) - 1;
}

/** Year-over-year growth: (curr - prev) / |prev|. */
export function growth(prev: number | null, curr: number | null): number | null {
  if (prev == null || curr == null || prev === 0) return null;
  return (curr - prev) / Math.abs(prev);
}

/** Debt-to-equity = total debt / shareholders' equity. Null when equity <= 0 (not meaningful). */
export function debtToEquity(totalDebt: number | null, equity: number | null): number | null {
  if (totalDebt == null || equity == null || equity <= 0) return null;
  return totalDebt / equity;
}

export function margin(numerator: number | null, revenue: number | null): number | null {
  if (numerator == null || revenue == null || revenue === 0) return null;
  return numerator / revenue;
}

export interface ForwardGrowth {
  revenueCagr: number | null;
  epsCagr: number | null;
  /** Number of years between the base year and the furthest estimate used. */
  horizonYears: number | null;
  baseYear: number | null;
  basis: "analyst_estimates" | "unavailable";
  note: string;
}

/**
 * Forward CAGR from the latest reported fiscal year to the furthest analyst
 * estimate (up to `maxHorizon` years ahead). The result states the horizon
 * actually covered so the UI never implies a 5-year forecast when only 2
 * years of estimates exist.
 */
export function forwardGrowth(
  statements: FinancialStatements | null,
  estimates: AnalystEstimate[],
  maxHorizon = 5,
): ForwardGrowth {
  const unavailable = (note: string): ForwardGrowth => ({
    revenueCagr: null,
    epsCagr: null,
    horizonYears: null,
    baseYear: null,
    basis: "unavailable",
    note,
  });
  const lastIncome = statements?.income.at(-1);
  if (!lastIncome) return unavailable("אין תוצאות שנתיות מדווחות לשימוש כשנת בסיס.");
  const baseYear = new Date(lastIncome.date).getUTCFullYear();
  const future = estimates
    .filter((e) => e.fiscalYear > baseYear && e.fiscalYear <= baseYear + maxHorizon)
    .sort((a, b) => a.fiscalYear - b.fiscalYear);
  if (future.length === 0) return unavailable("אין הערכות אנליסטים מעבר לשנה המדווחת האחרונה.");
  const far = future.at(-1)!;
  const years = far.fiscalYear - baseYear;
  return {
    revenueCagr: cagr(lastIncome.revenue, far.revenueAvg, years),
    epsCagr: cagr(lastIncome.eps, far.epsAvg, years),
    horizonYears: years,
    baseYear,
    basis: "analyst_estimates",
    note:
      years < maxHorizon
        ? `הערכות האנליסטים מכסות ${years} שנים, ולא ${maxHorizon} כמו שהיה עדיף. הצמיחה מחושבת על הטווח הזמין.`
        : `חושב על פני ${years} שנים של הערכות קונצנזוס.`,
  };
}

export interface HistoricalGrowth {
  revenueCagr: number | null;
  epsCagr: number | null;
  years: number | null;
}

/** Historical CAGR across the reported annual income statements. */
export function historicalGrowth(statements: FinancialStatements | null): HistoricalGrowth {
  const inc = statements?.income ?? [];
  if (inc.length < 2) return { revenueCagr: null, epsCagr: null, years: null };
  const first = inc[0];
  const lastI = inc.at(-1)!;
  const years = inc.length - 1;
  return {
    revenueCagr: cagr(first.revenue, lastI.revenue, years),
    epsCagr: cagr(first.eps, lastI.eps, years),
    years,
  };
}

/** Year-over-year growth series for a numeric field, oldest first. */
export function yoySeries(values: (number | null)[]): (number | null)[] {
  return values.map((v, i) => (i === 0 ? null : growth(values[i - 1], v)));
}
