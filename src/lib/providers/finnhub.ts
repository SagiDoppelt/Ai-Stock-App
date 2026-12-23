import "server-only";
/**
 * Finnhub adapter (https://finnhub.io/docs/api). Free plan covers quotes,
 * company profile, symbol search, market & company news, basic financials,
 * recommendation trends, earnings calendar, reported annual statements and SEC
 * filing links (60 calls/min). Candles, estimates, price targets and segments
 * return HTTP 403 on the free plan, so those come from FMP instead.
 */
import type {
  AnalystConsensus,
  CompanyProfile,
  DataMeta,
  EarningsEvent,
  Filing,
  FinancialStatements,
  KeyMetrics,
  NewsItem,
  Quote,
  SymbolSearchResult,
} from "@/lib/types/market";
import { mapReportedStatements, type EpsSeries, type ReportedFiling } from "./finnhub-statements";
import { fetchJson, isoDate } from "./http";
import { ProviderError, type FilingsProvider } from "./types";
import { classifyCategory, classifyReliability, detectSectors } from "@/lib/news/classify";

const BASE = "https://finnhub.io/api/v1";
const ID = "finnhub";

function meta(asOf: string | null): DataMeta {
  // Finnhub's free US quotes are near real-time but we don't assert exchange-grade real time.
  return { source: ID, freshness: "delayed", asOf, isDemo: false };
}

export class FinnhubClient implements FilingsProvider {
  readonly id = ID;
  constructor(private readonly key: string) {}

  private get<T>(path: string, params: Record<string, string>, revalidateSeconds: number) {
    const qs = new URLSearchParams({ ...params, token: this.key });
    return fetchJson<T>(ID, `${BASE}${path}?${qs}`, { revalidateSeconds });
  }

  async quote(symbol: string): Promise<Quote | null> {
    const q = await this.get<{ c: number; d: number | null; dp: number | null; h: number; l: number; o: number; pc: number; t: number }>(
      "/quote",
      { symbol },
      180,
    );
    // Finnhub returns zeros for unknown symbols.
    if (!q || (!q.c && !q.pc)) return null;
    return {
      symbol,
      price: q.c,
      change: q.d ?? q.c - q.pc,
      changePercent: q.dp ?? ((q.c - q.pc) / q.pc) * 100,
      previousClose: q.pc || null,
      open: q.o || null,
      high: q.h || null,
      low: q.l || null,
      volume: null,
      meta: meta(q.t ? new Date(q.t * 1000).toISOString() : null),
    };
  }

  async profile(symbol: string): Promise<CompanyProfile | null> {
    const p = await this.get<{ name?: string; finnhubIndustry?: string; exchange?: string; marketCapitalization?: number; currency?: string; weburl?: string; ticker?: string }>(
      "/stock/profile2",
      { symbol },
      86400,
    );
    if (!p || !p.name) return null;
    return {
      symbol,
      name: p.name,
      sector: p.finnhubIndustry ?? null,
      industry: p.finnhubIndustry ?? null,
      exchange: p.exchange ?? null,
      // Finnhub reports foreign companies in local currency (TSM in TWD); the app shows dollars only.
      marketCap: p.marketCapitalization != null && (p.currency ?? "USD") === "USD" ? p.marketCapitalization * 1e6 : null,
      description: null,
      website: p.weburl ?? null,
      cik: null,
      meta: meta(null),
    };
  }

  async search(query: string): Promise<SymbolSearchResult[]> {
    const r = await this.get<{ result: { symbol: string; description: string; type: string }[] }>("/search", { q: query, exchange: "US" }, 3600);
    return (r.result ?? [])
      .filter((x) => !x.symbol.includes(".") || x.symbol.endsWith(".B") || x.symbol.endsWith(".A"))
      .slice(0, 15)
      .map((x) => ({ symbol: x.symbol, name: x.description, exchange: null, type: x.type || null }));
  }

  private mapNews(items: { id: number; headline: string; summary: string; source: string; url: string; datetime: number; related?: string }[]): NewsItem[] {
    return items
      .filter((n) => n.headline)
      .map((n) => {
        const text = `${n.headline} ${n.summary}`;
        return {
          id: `finnhub-${n.id}`,
          headline: n.headline,
          summary: n.summary ?? "",
          source: n.source,
          url: n.url || null,
          publishedAt: new Date(n.datetime * 1000).toISOString(),
          relatedSymbols: (n.related ?? "").split(",").map((s) => s.trim()).filter(Boolean),
          category: classifyCategory(text),
          sectors: detectSectors(text),
          reliability: classifyReliability(text, n.source),
          meta: meta(new Date(n.datetime * 1000).toISOString()),
        };
      });
  }

  async marketNews(): Promise<NewsItem[]> {
    const items = await this.get<Parameters<FinnhubClient["mapNews"]>[0]>("/news", { category: "general" }, 600);
    return this.mapNews(items ?? []);
  }

  async companyNews(symbol: string, from: string, to: string): Promise<NewsItem[]> {
    const items = await this.get<Parameters<FinnhubClient["mapNews"]>[0]>("/company-news", { symbol, from, to }, 900);
    return this.mapNews((items ?? []).slice(0, 40)).map((n) => ({ ...n, relatedSymbols: n.relatedSymbols.length ? n.relatedSymbols : [symbol] }));
  }

  private metricPayload(symbol: string) {
    return this.get<{ metric?: Record<string, number | null>; series?: { annual?: { eps?: EpsSeries } } }>("/stock/metric", { symbol, metric: "all" }, 21600);
  }

  /** Annual statements as filed with the SEC. Null for companies without 10-K filings. */
  async annualStatements(symbol: string, limit: number): Promise<FinancialStatements | null> {
    const [reported, metric] = await Promise.all([
      this.get<{ data?: ReportedFiling[] }>("/stock/financials-reported", { symbol, freq: "annual" }, 86400),
      this.metricPayload(symbol),
    ]);
    return mapReportedStatements(symbol, reported.data ?? [], metric.series?.annual?.eps ?? [], limit, (asOf) => ({
      source: ID,
      freshness: "end_of_day",
      asOf,
      isDemo: false,
    }));
  }

  async getFilings(symbol: string): Promise<Filing[]> {
    const rows = await this.get<{ form?: string; filedDate?: string; filingUrl?: string }[]>("/stock/filings", { symbol }, 21600);
    return (rows ?? [])
      .filter((f) => ["10-K", "10-Q", "8-K", "20-F", "6-K"].includes(f.form ?? "") && f.filingUrl?.startsWith("https://www.sec.gov/"))
      .slice(0, 12)
      .map((f) => ({ form: f.form!, filedAt: String(f.filedDate).slice(0, 10), url: f.filingUrl!, description: null }));
  }

  async metrics(symbol: string): Promise<KeyMetrics | null> {
    const r = await this.metricPayload(symbol);
    const m = r.metric;
    if (!m) return null;
    const pctToFrac = (v: number | null | undefined) => (v == null ? null : v / 100);
    return {
      symbol,
      forwardPE: m["forwardPE"] != null && m["forwardPE"] > 0 ? m["forwardPE"] : null,
      trailingPE: m["peTTM"] ?? m["peBasicExclExtraTTM"] ?? null,
      debtToEquity: m["totalDebt/totalEquityQuarterly"] ?? m["totalDebt/totalEquityAnnual"] ?? null,
      operatingMargin: pctToFrac(m["operatingMarginTTM"]),
      revenueGrowthTTM: pctToFrac(m["revenueGrowthTTMYoy"]),
      epsGrowthTTM: pctToFrac(m["epsGrowthTTMYoy"]),
      dividendYield: pctToFrac(m["dividendYieldIndicatedAnnual"]),
      beta: m["beta"] ?? null,
      meta: meta(null),
    };
  }

  async recommendations(symbol: string): Promise<AnalystConsensus | null> {
    const r = await this.get<{ strongBuy: number; buy: number; hold: number; sell: number; strongSell: number; period: string }[]>(
      "/stock/recommendation",
      { symbol },
      21600,
    );
    const latest = r?.[0];
    if (!latest) return null;
    return {
      symbol,
      strongBuy: latest.strongBuy,
      buy: latest.buy,
      hold: latest.hold,
      sell: latest.sell,
      strongSell: latest.strongSell,
      targetMean: null,
      targetHigh: null,
      targetLow: null,
      attribution: `מגמות המלצות של אנליסטים בוול סטריט דרך Finnhub (תקופה ${latest.period})`,
      meta: meta(latest.period),
    };
  }

  async earningsCalendar(from: string, to: string, symbol?: string): Promise<EarningsEvent[]> {
    const r = await this.get<{
      earningsCalendar: {
        date: string;
        epsActual: number | null;
        epsEstimate: number | null;
        hour: string;
        revenueActual: number | null;
        revenueEstimate: number | null;
        symbol: string;
      }[];
    }>("/calendar/earnings", symbol ? { from, to, symbol } : { from, to }, 3600);
    return (r.earningsCalendar ?? []).map((e) => ({
      symbol: e.symbol,
      date: e.date,
      epsActual: e.epsActual,
      epsEstimate: e.epsEstimate,
      revenueActual: e.revenueActual,
      revenueEstimate: e.revenueEstimate,
      hour: e.hour === "bmo" || e.hour === "amc" || e.hour === "dmh" ? e.hour : null,
    }));
  }

  async earnings(symbol: string): Promise<EarningsEvent[]> {
    const to = isoDate(new Date());
    const from = isoDate(new Date(Date.now() - 400 * 86400000));
    return this.earningsCalendar(from, to, symbol);
  }
}

export function requireKey(key: string | undefined, provider: string): string {
  if (!key) throw new ProviderError(`הנתון הזה דורש מפתח ${provider}, והוא עדיין לא הוגדר.`, "not_configured", provider);
  return key;
}
