import "server-only";
/**
 * Financial Modeling Prep adapter, "stable" API
 * (https://site.financialmodelingprep.com/developer/docs). Used for daily
 * OHLCV history, financial statements, analyst estimates, price targets,
 * revenue segmentation and index quotes. The free plan is limited to
 * ~250 calls/day and some endpoints/symbols require a paid plan; failures
 * surface as "unavailable" in the UI instead of fabricated values.
 */
import type {
  AnalystEstimate,
  Candle,
  CompanyProfile,
  DataMeta,
  FinancialStatements,
  IndexQuote,
  PeriodType,
  SegmentData,
} from "@/lib/types/market";
import { fetchJson } from "./http";
import { isRefused } from "./request-budget";

const BASE = "https://financialmodelingprep.com/stable";
const ID = "fmp";

function meta(freshness: DataMeta["freshness"], asOf: string | null = null): DataMeta {
  return { source: ID, freshness, asOf, isDemo: false };
}

type Row = Record<string, unknown>;
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const s = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export class FmpClient {
  readonly id = ID;
  constructor(private readonly key: string) {}

  private url(path: string, params: Record<string, string>) {
    return `${BASE}${path}?${new URLSearchParams({ ...params, apikey: this.key })}`;
  }

  private get<T>(path: string, params: Record<string, string>, revalidateSeconds: number) {
    return fetchJson<T>(ID, this.url(path, params), { revalidateSeconds });
  }

  /** Known from an earlier answer; makes no call. */
  async historyInPlan(symbol: string): Promise<boolean> {
    return !(await isRefused(ID, this.url("/historical-price-eod/full", { symbol })));
  }

  async candles(symbol: string, from: string, to: string): Promise<Candle[]> {
    const rows = await this.get<Row[]>("/historical-price-eod/full", { symbol, from, to }, 12 * 3600);
    return (Array.isArray(rows) ? rows : [])
      .map((r) => ({
        date: String(r.date).slice(0, 10),
        open: n(r.open) ?? 0,
        high: n(r.high) ?? 0,
        low: n(r.low) ?? 0,
        close: n(r.close) ?? 0,
        volume: n(r.volume) ?? 0,
      }))
      .filter((c) => c.close > 0)
      .sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  async profile(symbol: string): Promise<CompanyProfile | null> {
    const rows = await this.get<Row[]>("/profile", { symbol }, 86400);
    const p = rows?.[0];
    if (!p) return null;
    return {
      symbol,
      name: s(p.companyName) ?? symbol,
      sector: s(p.sector),
      industry: s(p.industry),
      exchange: s(p.exchange) ?? s(p.exchangeShortName),
      marketCap: n(p.marketCap) ?? n(p.mktCap),
      description: s(p.description),
      website: s(p.website),
      cik: s(p.cik),
      meta: meta("end_of_day"),
    };
  }

  async statements(symbol: string, period: PeriodType, limit: number): Promise<FinancialStatements | null> {
    const params = { symbol, period: period === "annual" ? "annual" : "quarter", limit: String(limit) };
    // Quarterly data is used only for revenue and margin trends, so two of the three calls are saved.
    const annualOnly = (path: string) => (period === "annual" ? this.get<Row[]>(path, params, 86400) : Promise.resolve([]));
    const [inc, bal, cf] = await Promise.all([
      this.get<Row[]>("/income-statement", params, 86400),
      annualOnly("/balance-sheet-statement"),
      annualOnly("/cash-flow-statement"),
    ]);
    if (!inc?.length) return null;
    const label = (r: Row) =>
      period === "annual" ? `FY${s(r.fiscalYear) ?? String(r.date).slice(0, 4)}` : `${s(r.fiscalYear) ?? String(r.date).slice(0, 4)}-${s(r.period) ?? ""}`;
    const asc = <T extends { date: string }>(a: T[]) => a.sort((x, y) => (x.date < y.date ? -1 : 1));
    return {
      symbol,
      periodType: period,
      income: asc(
        inc.map((r) => ({
          period: label(r),
          date: String(r.date),
          revenue: n(r.revenue),
          grossProfit: n(r.grossProfit),
          operatingIncome: n(r.operatingIncome),
          netIncome: n(r.netIncome),
          eps: n(r.epsDiluted) ?? n(r.eps),
        })),
      ),
      balance: asc(
        (bal ?? []).map((r) => ({
          period: label(r),
          date: String(r.date),
          totalAssets: n(r.totalAssets),
          totalLiabilities: n(r.totalLiabilities),
          totalEquity: n(r.totalStockholdersEquity) ?? n(r.totalEquity),
          totalDebt: n(r.totalDebt),
          cash: n(r.cashAndCashEquivalents),
        })),
      ),
      cashFlow: asc(
        (cf ?? []).map((r) => ({
          period: label(r),
          date: String(r.date),
          operatingCashFlow: n(r.operatingCashFlow),
          capitalExpenditure: n(r.capitalExpenditure),
          freeCashFlow: n(r.freeCashFlow),
        })),
      ),
      meta: meta("end_of_day", String(inc[0].date)),
    };
  }

  async estimates(symbol: string): Promise<AnalystEstimate[]> {
    const rows = await this.get<Row[]>("/analyst-estimates", { symbol, period: "annual", limit: "10" }, 86400);
    return (rows ?? [])
      .map((r) => ({
        fiscalYear: Number(String(r.date).slice(0, 4)),
        revenueAvg: n(r.revenueAvg) ?? n(r.estimatedRevenueAvg),
        epsAvg: n(r.epsAvg) ?? n(r.estimatedEpsAvg),
        numberOfAnalysts: n(r.numAnalystsRevenue) ?? n(r.numberAnalystsEstimatedRevenue),
      }))
      .sort((a, b) => a.fiscalYear - b.fiscalYear);
  }

  async priceTarget(symbol: string): Promise<{ targetMean: number | null; targetHigh: number | null; targetLow: number | null } | null> {
    const rows = await this.get<Row[]>("/price-target-consensus", { symbol }, 86400);
    const r = rows?.[0];
    if (!r) return null;
    return { targetMean: n(r.targetConsensus), targetHigh: n(r.targetHigh), targetLow: n(r.targetLow) };
  }

  async ratiosTtm(symbol: string): Promise<{ debtToEquity: number | null; operatingMargin: number | null; pe: number | null } | null> {
    const rows = await this.get<Row[]>("/ratios-ttm", { symbol }, 86400);
    const r = rows?.[0];
    if (!r) return null;
    return {
      debtToEquity: n(r.debtToEquityRatioTTM) ?? n(r.debtEquityRatioTTM),
      operatingMargin: n(r.operatingProfitMarginTTM),
      pe: n(r.priceToEarningsRatioTTM) ?? n(r.peRatioTTM),
    };
  }

  async segments(symbol: string): Promise<SegmentData | null> {
    const rows = await this.get<Row[]>("/revenue-product-segmentation", { symbol, period: "annual", structure: "flat" }, 86400);
    if (!rows?.length) return null;
    const byName = new Map<string, { period: string; revenue: number }[]>();
    const sorted = [...rows].sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1));
    for (const r of sorted) {
      const period = `FY${s(r.fiscalYear) ?? String(r.date).slice(0, 4)}`;
      const data = (r.data ?? {}) as Record<string, unknown>;
      for (const [seg, val] of Object.entries(data)) {
        const v = n(val);
        if (v == null) continue;
        const list = byName.get(seg) ?? [];
        list.push({ period, revenue: v });
        byName.set(seg, list);
      }
    }
    return {
      symbol,
      segments: [...byName.entries()].map(([segment, values]) => ({ segment, values })),
      sourceUrl: null,
      meta: meta("end_of_day"),
    };
  }

  /** Index quotes (^GSPC, ^IXIC, ^DJI, ^RUT). May require a paid plan. */
  async indexQuotes(): Promise<IndexQuote[]> {
    const names: Record<string, string> = { "^GSPC": "S&P 500", "^IXIC": "Nasdaq Composite", "^DJI": "Dow Jones", "^RUT": "Russell 2000" };
    const out: IndexQuote[] = [];
    for (const sym of Object.keys(names)) {
      const rows = await this.get<Row[]>("/quote", { symbol: sym }, 3600);
      const r = rows?.[0];
      if (!r || n(r.price) == null) continue;
      const to = new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
      const hist = await this.candles(sym, from, to).catch(() => []);
      out.push({
        symbol: sym,
        name: names[sym],
        price: n(r.price) as number,
        change: n(r.change) ?? 0,
        changePercent: n(r.changePercentage) ?? n(r.changesPercentage) ?? 0,
        previousClose: n(r.previousClose),
        open: n(r.open),
        high: n(r.dayHigh),
        low: n(r.dayLow),
        volume: n(r.volume),
        sparkline: hist.slice(-30).map((c) => c.close),
        meta: meta("delayed", typeof r.timestamp === "number" ? new Date(r.timestamp * 1000).toISOString() : null),
      });
    }
    return out;
  }
}
