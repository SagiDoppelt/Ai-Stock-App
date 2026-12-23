import "server-only";
/**
 * Assembles everything known about one symbol and runs the deterministic
 * engines on it. All numbers shown on stock pages come from here.
 */
import { getProviders } from "@/lib/providers";
import { env } from "@/lib/config/env";
import { DEMO_COMPANIES } from "@/lib/providers/demo/universe";
import type {
  AnalystConsensus,
  AnalystEstimate,
  Candle,
  CompanyProfile,
  EarningsEvent,
  Filing,
  FinancialStatements,
  KeyMetrics,
  NewsItem,
  Quote,
  ScreenerRow,
  SegmentData,
} from "@/lib/types/market";
import { safe, memoize, type Loaded } from "./result";
import { notInPlan } from "./coverage";
import { cci, interpretCci, interpretMacd, interpretRsi, last, macd, rsi, sma, type IndicatorReading } from "@/lib/calc/indicators";
import { detectAllPatterns, type PatternResult } from "@/lib/calc/patterns";
import { analyzeVolume, type VolumeAnalysis } from "@/lib/calc/volume";
import { forwardGrowth, historicalGrowth, type ForwardGrowth, type HistoricalGrowth } from "@/lib/calc/fundamentals";
import { computeResearchScore, type ResearchScore } from "@/lib/calc/scoring";
import {
  detectEarningsOpportunities,
  detectTechnicalOpportunities,
  type Opportunity,
  type SymbolDataset,
} from "@/lib/opportunities/engine";
import { isoDate } from "@/lib/providers/http";
import { runAsScan } from "@/lib/providers/request-budget";

export const SYMBOL_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;

export function normalizeSymbol(raw: string): string | null {
  const s = decodeURIComponent(raw).trim().toUpperCase();
  return SYMBOL_RE.test(s) ? s : null;
}

export function universe(): string[] {
  return getProviders().mode === "demo" ? DEMO_COMPANIES.map((c) => c.symbol) : env.trackedUniverse;
}

/** Tracked stocks that can be charted on the current plan. */
export async function chartableUniverse(): Promise<string[]> {
  const syms = universe();
  const ok = await Promise.all(syms.map((s) => getProviders().market.historyInPlan(s)));
  return syms.filter((_, i) => ok[i]);
}

export interface StockReport {
  symbol: string;
  mode: "demo" | "live";
  profile: Loaded<CompanyProfile | null>;
  quote: Loaded<Quote | null>;
  candles: Loaded<Candle[]>;
  annual: Loaded<FinancialStatements | null>;
  quarterly: Loaded<FinancialStatements | null>;
  metrics: Loaded<KeyMetrics | null>;
  estimates: Loaded<AnalystEstimate[]>;
  consensus: Loaded<AnalystConsensus | null>;
  segments: Loaded<SegmentData | null>;
  earnings: Loaded<EarningsEvent[]>;
  news: Loaded<NewsItem[]>;
  filings: Loaded<Filing[]>;
  indicators: IndicatorReading[];
  patterns: PatternResult[];
  volume: VolumeAnalysis;
  forward: ForwardGrowth;
  historical: HistoricalGrowth;
  score: ResearchScore;
  opportunities: Opportunity[];
  strengths: string[];
  risks: string[];
  notFound: boolean;
}

/** Forward P/E = price / next fiscal year's consensus EPS (null if EPS ≤ 0 or missing). */
export function computeForwardPE(price: number | null, estimates: AnalystEstimate[], lastReportedYear: number | null): number | null {
  if (price == null) return null;
  const next = estimates.find((e) => lastReportedYear == null || e.fiscalYear > lastReportedYear);
  if (!next?.epsAvg || next.epsAvg <= 0) return null;
  return price / next.epsAvg;
}

/** After a rate limit, retry soon instead of keeping an incomplete report for minutes. */
const RATE_LIMIT_RETRY_MS = 60 * 1000;
function wasRateLimited(r: StockReport): boolean {
  return [r.profile, r.quote, r.candles, r.annual, r.metrics, r.estimates, r.consensus, r.earnings, r.news, r.filings].some((x) => x.errorKind === "rate_limited");
}

export async function getStockReport(symbol: string, opts: { withNews?: boolean } = {}): Promise<StockReport> {
  return memoize(`report:${symbol}:${opts.withNews !== false}`, (r) => (wasRateLimited(r) ? RATE_LIMIT_RETRY_MS : 5 * 60 * 1000), () =>
    opts.withNews === false ? runAsScan(() => buildReport(symbol, opts)) : buildReport(symbol, opts),
  );
}

async function buildReport(symbol: string, opts: { withNews?: boolean }): Promise<StockReport> {
  const p = getProviders();
  const now = new Date();
  const [profile, quote] = await Promise.all([safe(() => p.market.getProfile(symbol), null), safe(() => p.market.getQuote(symbol), null)]);
  const notFound = !profile.error && !quote.error && !profile.data && !quote.data;
  const [candles, annual, quarterly, metricsRaw, estimates, consensus, segments, earnings, news, filings] = await Promise.all([
    safe(() => p.market.getCandles(symbol, 420), []),
    // Universe scans skip statements without FMP: one more Finnhub call per symbol would exceed 60 calls/min.
    opts.withNews === false && p.mode === "live" && !env.fmpKey
      ? Promise.resolve({ data: null, error: null, errorKind: null })
      : safe(() => p.fundamentals.getStatements(symbol, "annual", 5), null),
    safe(() => p.fundamentals.getStatements(symbol, "quarterly", 10), null),
    safe(() => p.fundamentals.getMetrics(symbol), null),
    safe(() => p.fundamentals.getEstimates(symbol), []),
    safe(() => p.fundamentals.getConsensus(symbol), null),
    // Segments are shown only on single-stock pages; skipping them in scans saves FMP quota.
    opts.withNews === false && p.mode === "live"
      ? Promise.resolve({ data: null, error: null, errorKind: null })
      : safe(() => p.fundamentals.getSegments(symbol), null),
    safe(() => p.fundamentals.getEarnings(symbol), []),
    opts.withNews === false
      ? Promise.resolve({ data: [] as NewsItem[], error: null, errorKind: null })
      : safe(() => p.news.getCompanyNews(symbol, isoDate(new Date(now.getTime() - 30 * 86400000)), isoDate(now)), []),
    p.filings && opts.withNews !== false
      ? safe(() => p.filings!.getFilings(symbol, profile.data?.cik ?? null), [])
      : Promise.resolve({
          data: [] as Filing[],
          error: p.mode === "demo" ? "אין דיווחים רשמיים לחברות דמו." : "קישורים לדיווחים דורשים מפתח Finnhub או הגדרת SEC_USER_AGENT.",
          errorKind: "not_configured" as const,
        }),
  ]);

  const lastReportedYear = annual.data?.income.at(-1) ? new Date(annual.data.income.at(-1)!.date).getUTCFullYear() : null;
  const price = quote.data?.price ?? candles.data.at(-1)?.close ?? null;
  const metrics: Loaded<KeyMetrics | null> = {
    ...metricsRaw,
    data: metricsRaw.data
      ? { ...metricsRaw.data, forwardPE: metricsRaw.data.forwardPE ?? computeForwardPE(price, estimates.data, lastReportedYear) }
      : null,
  };

  const c = candles.data;
  const closes = c.map((x) => x.close);
  const m = macd(closes);
  const indicators = [
    interpretRsi(last(rsi(closes))),
    interpretMacd(m),
    interpretCci(last(cci(c.map((x) => x.high), c.map((x) => x.low), closes))),
  ];
  const patterns = detectAllPatterns(c);
  const volume = analyzeVolume(c);
  const forward = forwardGrowth(annual.data, estimates.data);
  const historical = historicalGrowth(annual.data);
  const s50 = last(sma(closes, 50));
  const s200 = closes.length >= 200 ? last(sma(closes, 200)) : null;
  const totalRatings = consensus.data
    ? consensus.data.strongBuy + consensus.data.buy + consensus.data.hold + consensus.data.sell + consensus.data.strongSell
    : 0;
  const score = computeResearchScore({
    revenueGrowth: forward.revenueCagr ?? metrics.data?.revenueGrowthTTM ?? historical.revenueCagr,
    epsGrowth: forward.epsCagr ?? metrics.data?.epsGrowthTTM ?? historical.epsCagr,
    forwardPE: metrics.data?.forwardPE ?? null,
    debtToEquity: metrics.data?.debtToEquity ?? null,
    operatingMargin: metrics.data?.operatingMargin ?? null,
    rsi14: indicators[0].value,
    priceVsSma50: price != null && s50 ? price / s50 - 1 : null,
    priceVsSma200: price != null && s200 ? price / s200 - 1 : null,
    analystBuyRatio: totalRatings ? (consensus.data!.strongBuy + consensus.data!.buy) / totalRatings : null,
    analystCount: totalRatings || null,
  });

  const dataset: SymbolDataset = {
    symbol,
    name: profile.data?.name ?? symbol,
    sector: profile.data?.sector ?? null,
    candles: c,
    statements: annual.data,
    quarterly: quarterly.data,
    earnings: earnings.data,
    metrics: metrics.data,
    consensus: consensus.data,
    forwardRevenueCagr: forward.revenueCagr,
    isDemo: p.mode === "demo",
    source: p.mode === "demo" ? "demo" : "finnhub/fmp",
  };
  const opportunities = [...detectEarningsOpportunities(dataset, now), ...detectTechnicalOpportunities(dataset, now)].sort(
    (a, b) => b.strength - a.strength,
  );

  const strengths: string[] = [];
  const risks: string[] = [];
  for (const cat of score.categories) {
    if (cat.score == null) continue;
    if (cat.score >= 70) strengths.push(`${cat.label}: ${cat.score}/100 (${cat.inputsUsed.join(", ")})`);
    if (cat.score <= 30) risks.push(`${cat.label}: ${cat.score}/100 (${cat.inputsUsed.join(", ")})`);
  }
  for (const pt of patterns) {
    if (!pt.detected) continue;
    if (pt.id === "uptrend" || pt.id === "breakout" || pt.id === "double_bottom" || pt.id === "channel_up") strengths.push(`גרף: זוהתה ${pt.name}`);
    if (pt.id === "downtrend") risks.push("גרף: זוהתה מגמה יורדת");
  }
  if ((metrics.data?.debtToEquity ?? 0) > 2) risks.push(`מינוף גבוה: חוב להון ${metrics.data!.debtToEquity!.toFixed(2)}`);
  if (forward.basis === "unavailable" && !notInPlan(estimates)) risks.push("אין הערכות אנליסטים קדימה, ולכן אי אפשר לכמת את תחזית הצמיחה.");

  return {
    symbol,
    mode: p.mode,
    profile,
    quote,
    candles,
    annual,
    quarterly,
    metrics,
    estimates,
    consensus,
    segments,
    earnings,
    news,
    filings,
    indicators,
    patterns,
    volume,
    forward,
    historical,
    score,
    opportunities,
    strengths,
    risks,
    notFound,
  };
}

export function reportToDataset(r: StockReport): SymbolDataset {
  return {
    symbol: r.symbol,
    name: r.profile.data?.name ?? r.symbol,
    sector: r.profile.data?.sector ?? null,
    candles: r.candles.data,
    statements: r.annual.data,
    quarterly: r.quarterly.data,
    earnings: r.earnings.data,
    metrics: r.metrics.data,
    consensus: r.consensus.data,
    forwardRevenueCagr: r.forward.revenueCagr,
    isDemo: r.mode === "demo",
    source: r.mode === "demo" ? "demo" : "finnhub/fmp",
  };
}

export function reportToScreenerRow(r: StockReport): ScreenerRow {
  const closes = r.candles.data.map((c) => c.close);
  const s50 = last(sma(closes, 50));
  const total = r.consensus.data
    ? r.consensus.data.strongBuy + r.consensus.data.buy + r.consensus.data.hold + r.consensus.data.sell + r.consensus.data.strongSell
    : 0;
  return {
    symbol: r.symbol,
    name: r.profile.data?.name ?? r.symbol,
    sector: r.profile.data?.sector ?? null,
    price: r.quote.data?.price ?? closes.at(-1) ?? null,
    changePercent: r.quote.data?.changePercent ?? null,
    marketCap: r.profile.data?.marketCap ?? null,
    revenueGrowth: r.metrics.data?.revenueGrowthTTM ?? null,
    epsGrowth: r.metrics.data?.epsGrowthTTM ?? null,
    forwardRevenueCagr: r.forward.revenueCagr,
    forwardEpsCagr: r.forward.epsCagr,
    forecastHorizonYears: r.forward.horizonYears,
    forwardPE: r.metrics.data?.forwardPE ?? null,
    debtToEquity: r.metrics.data?.debtToEquity ?? null,
    rsi14: r.indicators[0]?.value ?? null,
    aboveSma50: s50 != null && closes.length ? (closes.at(-1) as number) > s50 : null,
    analystBuyRatio: total ? (r.consensus.data!.strongBuy + r.consensus.data!.buy) / total : null,
    meta: r.quote.data?.meta ?? { source: r.mode, freshness: r.mode === "demo" ? "demo" : "unknown", asOf: null, isDemo: r.mode === "demo" },
  };
}

/** Reports for the whole tracked universe (memoized; used by screener, discovery and opportunities). */
export async function getUniverseReports(): Promise<StockReport[]> {
  const syms = universe();
  return memoize(`universe:${syms.join(",")}`, (rs: StockReport[]) => (rs.some(wasRateLimited) ? RATE_LIMIT_RETRY_MS : 10 * 60 * 1000), async () => {
    const out: StockReport[] = [];
    // Sequential batches of 3 keep us under free-plan per-minute limits.
    for (let i = 0; i < syms.length; i += 3) {
      const batch = await Promise.all(syms.slice(i, i + 3).map((s) => getStockReport(s, { withNews: false })));
      out.push(...batch);
    }
    return out;
  });
}
