import "server-only";
import { getProviders } from "@/lib/providers";
import type { IndexQuote, NewsItem, EarningsEvent } from "@/lib/types/market";
import { safe, memoize, type Loaded } from "./result";
import { getUniverseReports, reportToDataset, type StockReport } from "./stock-service";
import { scanOpportunities, type OpportunityScan } from "@/lib/opportunities/engine";
import { isoDate } from "@/lib/providers/http";

export async function getIndices(): Promise<Loaded<IndexQuote[]>> {
  return safe(() => memoize("indices", 60 * 1000, () => getProviders().market.getIndices()), []);
}

export async function getMarketNews(): Promise<Loaded<NewsItem[]>> {
  return safe(
    () =>
      memoize("market-news", 5 * 60 * 1000, async () =>
        (await getProviders().news.getMarketNews()).sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1)),
      ),
    [],
  );
}

export async function getUpcomingEarnings(days = 7): Promise<Loaded<EarningsEvent[]>> {
  const from = isoDate(new Date());
  const to = isoDate(new Date(Date.now() + days * 86400000));
  return safe(() => memoize(`earn-cal:${from}`, 60 * 60 * 1000, () => getProviders().fundamentals.getEarningsCalendar(from, to)), []);
}

export interface OpportunityResult {
  scan: OpportunityScan;
  reports: StockReport[];
  newsError: string | null;
  dataErrors: string[];
}

export async function getOpportunities(): Promise<OpportunityResult> {
  const [reports, news] = await Promise.all([getUniverseReports(), getMarketNews()]);
  const scan = scanOpportunities(reports.map(reportToDataset), news.data);
  const dataErrors = [
    ...new Set(reports.flatMap((r) => [r.candles.error, r.annual.error, r.earnings.error].filter((e): e is string => Boolean(e)))),
  ];
  return { scan, reports, newsError: news.error, dataErrors };
}

/** Sector performance proxy: average daily change of tracked stocks per sector. */
export function sectorMoves(reports: StockReport[]): { sector: string; avgChange: number; count: number }[] {
  const map = new Map<string, number[]>();
  for (const r of reports) {
    const s = r.profile.data?.sector;
    const ch = r.quote.data?.changePercent;
    if (!s || ch == null) continue;
    map.set(s, [...(map.get(s) ?? []), ch]);
  }
  return [...map.entries()]
    .map(([sector, arr]) => ({ sector, avgChange: arr.reduce((a, b) => a + b, 0) / arr.length, count: arr.length }))
    .sort((a, b) => b.avgChange - a.avgChange);
}
