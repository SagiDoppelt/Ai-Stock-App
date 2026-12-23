import "server-only";
/**
 * Live provider: routes each capability to the vendor that offers it on a
 * low-cost plan. Missing keys raise `not_configured` ProviderErrors, which
 * the UI shows as "connection missing" rather than inventing data.
 *
 *   Quotes, profile, search, news, recommendations, earnings  -> Finnhub
 *   Annual statements                                        -> Finnhub (as reported), else FMP
 *   Daily candles, quarterly, estimates, targets, segments    -> FMP
 */
import type {
  AnalystConsensus,
  AnalystEstimate,
  Candle,
  CompanyProfile,
  EarningsEvent,
  FinancialStatements,
  IndexQuote,
  KeyMetrics,
  NewsItem,
  PeriodType,
  Quote,
  SegmentData,
  SymbolSearchResult,
} from "@/lib/types/market";
import type { FundamentalsProvider, MarketDataProvider, NewsProvider } from "./types";
import { FinnhubClient, requireKey } from "./finnhub";
import { FmpClient } from "./fmp";
import { isoDate, mapLimit } from "./http";
import { isScan, runAsScan } from "./request-budget";

export class LiveProvider implements MarketDataProvider, FundamentalsProvider, NewsProvider {
  readonly id = "live";
  constructor(
    private readonly finnhubKey: string | undefined,
    private readonly fmpKey: string | undefined,
  ) {}

  private get fh() {
    return new FinnhubClient(requireKey(this.finnhubKey, "Finnhub"));
  }
  private get fmp() {
    return new FmpClient(requireKey(this.fmpKey, "FMP (Financial Modeling Prep)"));
  }

  async getQuote(symbol: string): Promise<Quote | null> {
    return this.fh.quote(symbol);
  }

  async getQuotes(symbols: string[]): Promise<Record<string, Quote | null>> {
    const res = await mapLimit(symbols, 5, (s) => this.fh.quote(s).catch(() => null));
    return Object.fromEntries(symbols.map((s, i) => [s, res[i]]));
  }

  /** Shown on overview pages that refresh often, so it uses the background share of the quota. */
  getIndices(): Promise<IndexQuote[]> {
    return runAsScan(() => this.loadIndices());
  }

  private async loadIndices(): Promise<IndexQuote[]> {
    if (this.fmpKey) {
      const ix = await this.fmp.indexQuotes().catch(() => []);
      if (ix.length) return ix;
    }
    // Fallback: liquid ETFs that track the indices, clearly labelled as proxies.
    const proxies: [string, string][] = [
      ["SPY", "S&P 500 (תחליף: קרן SPY)"],
      ["QQQ", "Nasdaq-100 (תחליף: קרן QQQ)"],
      ["DIA", "Dow Jones (תחליף: קרן DIA)"],
      ["IWM", "Russell 2000 (תחליף: קרן IWM)"],
    ];
    const out: IndexQuote[] = [];
    for (const [sym, name] of proxies) {
      const q = await this.fh.quote(sym).catch(() => null);
      if (!q) continue;
      const hist = this.fmpKey ? await this.getCandles(sym, 45).catch(() => []) : [];
      out.push({ ...q, name, sparkline: hist.slice(-30).map((c) => c.close) });
    }
    return out;
  }

  async getCandles(symbol: string, days: number): Promise<Candle[]> {
    const to = isoDate(new Date());
    const from = isoDate(new Date(Date.now() - days * 86400000));
    return this.fmp.candles(symbol, from, to);
  }

  async historyInPlan(symbol: string): Promise<boolean> {
    return this.fmpKey ? this.fmp.historyInPlan(symbol) : true;
  }

  async getProfile(symbol: string): Promise<CompanyProfile | null> {
    // Scans need only name and sector, which Finnhub has.
    if (this.fmpKey && !(isScan() && this.finnhubKey)) {
      const p = await this.fmp.profile(symbol).catch(() => null);
      if (p) return p;
    }
    return this.fh.profile(symbol);
  }

  async search(query: string): Promise<SymbolSearchResult[]> {
    return this.fh.search(query);
  }

  async getStatements(symbol: string, period: PeriodType, limit: number): Promise<FinancialStatements | null> {
    if (period === "annual" && this.finnhubKey) {
      // Finnhub first: FMP's free plan allows ~250 calls a day and statements cost three each.
      if (!this.fmpKey) return this.fh.annualStatements(symbol, limit);
      const reported = await this.fh.annualStatements(symbol, limit).catch(() => null);
      if (reported) return reported;
    }
    return this.fmp.statements(symbol, period, limit);
  }

  async getMetrics(symbol: string): Promise<KeyMetrics | null> {
    let failure: unknown = null;
    const base = this.finnhubKey
      ? await this.fh.metrics(symbol).catch((e) => {
          failure = e;
          return null;
        })
      : null;
    const ratios = this.fmpKey && !base ? await this.fmp.ratiosTtm(symbol).catch(() => null) : null;
    if (!base && !ratios) {
      // Say why (rate limit, rejected key) instead of showing unexplained gaps.
      if (failure) throw failure;
      return null;
    }
    return {
      symbol,
      forwardPE: base?.forwardPE ?? null,
      trailingPE: base?.trailingPE ?? ratios?.pe ?? null,
      debtToEquity: ratios?.debtToEquity ?? base?.debtToEquity ?? null,
      operatingMargin: ratios?.operatingMargin ?? base?.operatingMargin ?? null,
      revenueGrowthTTM: base?.revenueGrowthTTM ?? null,
      epsGrowthTTM: base?.epsGrowthTTM ?? null,
      dividendYield: base?.dividendYield ?? null,
      beta: base?.beta ?? null,
      meta: base?.meta ?? { source: "fmp", freshness: "end_of_day", asOf: null, isDemo: false },
    };
  }

  async getEstimates(symbol: string): Promise<AnalystEstimate[]> {
    return this.fmp.estimates(symbol);
  }

  async getConsensus(symbol: string): Promise<AnalystConsensus | null> {
    const rec = await this.fh.recommendations(symbol);
    if (!rec) return null;
    const pt = this.fmpKey && !isScan() ? await this.fmp.priceTarget(symbol).catch(() => null) : null;
    return pt ? { ...rec, ...pt, attribution: `${rec.attribution}. מחירי יעד דרך FMP` } : rec;
  }

  async getSegments(symbol: string): Promise<SegmentData | null> {
    return this.fmp.segments(symbol);
  }

  async getEarnings(symbol: string): Promise<EarningsEvent[]> {
    return this.fh.earnings(symbol);
  }

  async getEarningsCalendar(from: string, to: string): Promise<EarningsEvent[]> {
    return this.fh.earningsCalendar(from, to);
  }

  async getMarketNews(): Promise<NewsItem[]> {
    return this.fh.marketNews();
  }

  async getCompanyNews(symbol: string, from: string, to: string): Promise<NewsItem[]> {
    return this.fh.companyNews(symbol, from, to);
  }
}
