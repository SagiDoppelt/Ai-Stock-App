/**
 * Core domain types shared by providers, services, engines and UI.
 * Providers translate vendor payloads into these shapes so the rest of the
 * app never depends on a specific vendor.
 */

/** Where a number came from and how fresh it is. Shown in the UI next to data. */
export type DataFreshness = "realtime" | "delayed" | "end_of_day" | "demo" | "unknown";

export interface DataMeta {
  /** Provider id, e.g. "finnhub", "fmp", "sec-edgar", "demo". */
  source: string;
  freshness: DataFreshness;
  /** ISO timestamp of when the data point was produced by the source (if known). */
  asOf: string | null;
  /** True when the value is synthetic sample data (Demo Mode). */
  isDemo: boolean;
}

export interface Quote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  previousClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  meta: DataMeta;
}

export interface IndexQuote extends Quote {
  name: string;
  /** Recent closes for a sparkline, oldest first. Empty when unavailable. */
  sparkline: number[];
}

export interface Candle {
  /** ISO date (YYYY-MM-DD) */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CompanyProfile {
  symbol: string;
  name: string;
  sector: string | null;
  industry: string | null;
  exchange: string | null;
  marketCap: number | null;
  description: string | null;
  website: string | null;
  /** SEC Central Index Key, used to link filings. */
  cik: string | null;
  meta: DataMeta;
}

export type PeriodType = "annual" | "quarterly";

export interface IncomeStatement {
  period: string; // e.g. "FY2025" or "2025-Q3"
  date: string;
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  eps: number | null;
}

export interface BalanceSheet {
  period: string;
  date: string;
  totalAssets: number | null;
  totalLiabilities: number | null;
  totalEquity: number | null;
  totalDebt: number | null;
  cash: number | null;
}

export interface CashFlowStatement {
  period: string;
  date: string;
  operatingCashFlow: number | null;
  capitalExpenditure: number | null;
  freeCashFlow: number | null;
}

export interface FinancialStatements {
  symbol: string;
  periodType: PeriodType;
  income: IncomeStatement[]; // oldest first
  balance: BalanceSheet[];
  cashFlow: CashFlowStatement[];
  meta: DataMeta;
}

/** Forward-looking analyst consensus estimates for a fiscal year. */
export interface AnalystEstimate {
  fiscalYear: number;
  revenueAvg: number | null;
  epsAvg: number | null;
  numberOfAnalysts: number | null;
}

export interface AnalystConsensus {
  symbol: string;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
  /** Consensus price target, when available. */
  targetMean: number | null;
  targetHigh: number | null;
  targetLow: number | null;
  /** Where the ratings come from (they are NOT the app's recommendation). */
  attribution: string;
  meta: DataMeta;
}

export interface KeyMetrics {
  symbol: string;
  forwardPE: number | null;
  trailingPE: number | null;
  debtToEquity: number | null;
  operatingMargin: number | null;
  revenueGrowthTTM: number | null; // fraction, 0.2 = 20%
  epsGrowthTTM: number | null;
  dividendYield: number | null;
  beta: number | null;
  meta: DataMeta;
}

export interface SegmentRevenue {
  segment: string;
  /** Revenue by fiscal period label, oldest first. */
  values: { period: string; revenue: number }[];
}

export interface SegmentData {
  symbol: string;
  segments: SegmentRevenue[];
  sourceUrl: string | null;
  meta: DataMeta;
}

export interface EarningsEvent {
  symbol: string;
  date: string;
  epsEstimate: number | null;
  epsActual: number | null;
  revenueEstimate: number | null;
  revenueActual: number | null;
  hour: "bmo" | "amc" | "dmh" | null;
}

export type NewsCategory =
  | "geopolitics"
  | "mergers_acquisitions"
  | "index_changes"
  | "earnings"
  | "macro"
  | "company"
  | "other";

export type NewsReliability = "official_filing" | "reported" | "unverified";

export interface NewsItem {
  id: string;
  headline: string;
  summary: string;
  source: string;
  url: string | null;
  publishedAt: string; // ISO
  relatedSymbols: string[];
  category: NewsCategory;
  sectors: string[];
  reliability: NewsReliability;
  meta: DataMeta;
}

export interface SymbolSearchResult {
  symbol: string;
  name: string;
  exchange: string | null;
  type: string | null;
}

export interface Filing {
  form: string; // 10-K, 10-Q, 8-K
  filedAt: string;
  url: string;
  description: string | null;
}

/** Row used by the screener / discovery pages. */
export interface ScreenerRow {
  symbol: string;
  name: string;
  sector: string | null;
  price: number | null;
  changePercent: number | null;
  marketCap: number | null;
  revenueGrowth: number | null;
  epsGrowth: number | null;
  /** Forward revenue CAGR (fraction) derived from analyst estimates, null when unavailable. */
  forwardRevenueCagr: number | null;
  forwardEpsCagr: number | null;
  /** Horizon in years actually covered by the forward estimates. */
  forecastHorizonYears: number | null;
  forwardPE: number | null;
  debtToEquity: number | null;
  rsi14: number | null;
  aboveSma50: boolean | null;
  analystBuyRatio: number | null;
  meta: DataMeta;
}
