/**
 * Fundamental screener filters. Defaults follow the product spec. A row
 * with a missing value for an active filter does NOT pass that filter; the
 * UI lists which filters could not be evaluated.
 */
import type { ScreenerRow } from "@/lib/types/market";
import { z } from "zod";

export const screenerFiltersSchema = z.object({
  minEpsCagr: z.coerce.number().min(-1).max(5).nullable().default(0.1),
  minRevenueCagr: z.coerce.number().min(-1).max(5).nullable().default(0.2),
  maxDebtToEquity: z.coerce.number().min(0).max(100).nullable().default(1),
  maxForwardPE: z.coerce.number().min(0).max(1000).nullable().default(30),
  sector: z.string().max(60).nullable().default(null),
  /** Use forward (analyst-estimate) CAGR when available; else fall back to TTM growth. */
  growthBasis: z.enum(["forward", "ttm"]).default("forward"),
});
export type ScreenerFilters = z.infer<typeof screenerFiltersSchema>;

export const DEFAULT_FILTERS: ScreenerFilters = screenerFiltersSchema.parse({});

/** Analyst forecasts when at least one company has them, otherwise reported growth, so the table is not empty. */
export function defaultGrowthBasis(rows: ScreenerRow[]): ScreenerFilters["growthBasis"] {
  return !rows.length || rows.some((r) => r.forwardRevenueCagr != null || r.forwardEpsCagr != null) ? "forward" : "ttm";
}

export interface ScreenResult {
  row: ScreenerRow;
  passes: boolean;
  failed: string[];
  missing: string[];
}

export function revenueGrowthFor(row: ScreenerRow, basis: ScreenerFilters["growthBasis"]) {
  return basis === "forward" ? (row.forwardRevenueCagr ?? null) : row.revenueGrowth;
}
export function epsGrowthFor(row: ScreenerRow, basis: ScreenerFilters["growthBasis"]) {
  return basis === "forward" ? (row.forwardEpsCagr ?? null) : row.epsGrowth;
}

export function screen(rows: ScreenerRow[], f: ScreenerFilters): ScreenResult[] {
  return rows.map((row) => {
    const failed: string[] = [];
    const missing: string[] = [];
    const check = (label: string, value: number | null, ok: (v: number) => boolean, active: boolean) => {
      if (!active) return;
      if (value == null) missing.push(label);
      else if (!ok(value)) failed.push(label);
    };
    check("צמיחת EPS שנתית", epsGrowthFor(row, f.growthBasis), (v) => v >= (f.minEpsCagr ?? 0), f.minEpsCagr != null);
    check("צמיחת הכנסות שנתית", revenueGrowthFor(row, f.growthBasis), (v) => v >= (f.minRevenueCagr ?? 0), f.minRevenueCagr != null);
    check("חוב להון", row.debtToEquity, (v) => v < (f.maxDebtToEquity ?? Infinity), f.maxDebtToEquity != null);
    check("מכפיל רווח עתידי", row.forwardPE, (v) => v > 0 && v < (f.maxForwardPE ?? Infinity), f.maxForwardPE != null);
    if (f.sector && row.sector !== f.sector) failed.push("סקטור");
    return { row, passes: failed.length === 0 && missing.length === 0, failed, missing };
  });
}

interface Fetched {
  data: unknown;
  error: string | null;
}
export interface MissingDataReason {
  label: string;
  reason: string;
  symbols: string[];
}

/** Why table cells are empty, grouped so each reason is shown once with the stocks it affects. */
export function missingDataReasons(
  reports: { symbol: string; metrics: Fetched; estimates: Fetched }[],
  basis: ScreenerFilters["growthBasis"],
): MissingDataReason[] {
  const groups = new Map<string, MissingDataReason>();
  const add = (label: string, reason: string | null, symbol: string) => {
    if (!reason) return;
    const key = `${label}|${reason}`;
    const g = groups.get(key) ?? { label, reason, symbols: [] };
    g.symbols.push(symbol);
    groups.set(key, g);
  };
  for (const r of reports) {
    add("אין נתונים פיננסיים", r.metrics.error, r.symbol);
    if (basis === "forward") add("אין תחזיות אנליסטים", r.estimates.error, r.symbol);
  }
  return [...groups.values()];
}
