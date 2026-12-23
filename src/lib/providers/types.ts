/**
 * Provider interfaces. The app talks to these, never to a vendor directly,
 * so a vendor can be replaced by writing one new class.
 */
import type {
  AnalystConsensus,
  AnalystEstimate,
  Candle,
  CompanyProfile,
  EarningsEvent,
  Filing,
  FinancialStatements,
  IndexQuote,
  KeyMetrics,
  NewsItem,
  PeriodType,
  Quote,
  SegmentData,
  SymbolSearchResult,
} from "@/lib/types/market";

export interface MarketDataProvider {
  readonly id: string;
  getQuote(symbol: string): Promise<Quote | null>;
  getQuotes(symbols: string[]): Promise<Record<string, Quote | null>>;
  getIndices(): Promise<IndexQuote[]>;
  /** Daily candles, oldest first. `days` is calendar days of history. */
  getCandles(symbol: string, days: number): Promise<Candle[]>;
  /** False when the plan is known not to include price history for `symbol`. Makes no provider call. */
  historyInPlan(symbol: string): Promise<boolean>;
  getProfile(symbol: string): Promise<CompanyProfile | null>;
  search(query: string): Promise<SymbolSearchResult[]>;
}

export interface FundamentalsProvider {
  readonly id: string;
  getStatements(symbol: string, period: PeriodType, limit: number): Promise<FinancialStatements | null>;
  getMetrics(symbol: string): Promise<KeyMetrics | null>;
  getEstimates(symbol: string): Promise<AnalystEstimate[]>;
  getConsensus(symbol: string): Promise<AnalystConsensus | null>;
  getSegments(symbol: string): Promise<SegmentData | null>;
  getEarnings(symbol: string): Promise<EarningsEvent[]>;
  getEarningsCalendar(from: string, to: string): Promise<EarningsEvent[]>;
}

export interface NewsProvider {
  readonly id: string;
  getMarketNews(): Promise<NewsItem[]>;
  getCompanyNews(symbol: string, from: string, to: string): Promise<NewsItem[]>;
}

export interface FilingsProvider {
  readonly id: string;
  getFilings(symbol: string, cik: string | null): Promise<Filing[]>;
}

/** Errors with a user-facing explanation. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly kind: "not_configured" | "rate_limited" | "quota_exhausted" | "plan_limit" | "unauthorized" | "not_found" | "unavailable" | "bad_response",
    public readonly provider: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
