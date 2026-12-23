import "server-only";
/**
 * Content Service: fetches news, official filings and market events from the
 * configured providers, normalises, classifies and de-duplicates them, and
 * stores them in `content_items`. Refresh runs on demand (throttled) when a
 * feed is requested, and on a schedule through /api/cron/content.
 */
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { getProviders } from "@/lib/providers";
import { isoDate } from "@/lib/providers/http";
import { dedupeContent, earningsEvent, fromFiling, fromNews, priceMoveEvent, type ContentItem } from "@/lib/content/model";
import { env } from "@/lib/config/env";

export interface RefreshResult {
  stored: number;
  sources: { name: string; items: number; error: string | null }[];
}

const lastRefresh = new Map<string, number>();
const MIN_INTERVAL_MS = 10 * 60 * 1000;

async function collect(name: string, out: RefreshResult["sources"], fn: () => Promise<ContentItem[]>): Promise<ContentItem[]> {
  try {
    const items = await fn();
    out.push({ name, items: items.length, error: null });
    return items;
  } catch (e) {
    const msg = (e as Error).message;
    console.warn(`[content] ${name} failed: ${msg}`);
    out.push({ name, items: 0, error: msg });
    return [];
  }
}

/**
 * Pulls content for the market in general and for the given symbols (usually
 * a user's holdings). Throttled per symbol set unless `force` is set.
 */
export async function refreshContent(symbols: string[] = [], opts: { force?: boolean } = {}): Promise<RefreshResult | null> {
  const key = [...new Set(symbols.map((s) => s.toUpperCase()))].sort().join(",");
  const last = lastRefresh.get(key) ?? 0;
  if (!opts.force && Date.now() - last < MIN_INTERVAL_MS) return null;
  lastRefresh.set(key, Date.now());

  const p = getProviders();
  const sources: RefreshResult["sources"] = [];
  const to = isoDate(new Date());
  const from = isoDate(new Date(Date.now() - 7 * 86400000));
  const syms = key ? key.split(",") : [];

  const batches = await Promise.all([
    collect("חדשות שוק", sources, async () => (await p.news.getMarketNews()).map(fromNews)),
    ...syms.map((sym) => collect(`חדשות ${sym}`, sources, async () => (await p.news.getCompanyNews(sym, from, to)).map(fromNews))),
    ...(p.filings ? syms.map((sym) => collect(`דיווחי SEC ${sym}`, sources, async () => (await p.filings!.getFilings(sym, null)).slice(0, 6).map((f) => fromFiling(sym, f)))) : []),
    collect("תנועות מחיר", sources, async () => {
      if (!syms.length) return [];
      const quotes = await p.market.getQuotes(syms);
      return Object.values(quotes)
        .map((q) => (q ? priceMoveEvent(q) : null))
        .filter((x): x is ContentItem => x !== null);
    }),
    ...syms.map((sym) =>
      collect(`דוחות רבעוניים ${sym}`, sources, async () =>
        (await p.fundamentals.getEarnings(sym))
          .map((e) => earningsEvent(e, { isDemo: p.mode === "demo", source: p.mode === "demo" ? "demo" : "finnhub" }))
          .filter((x): x is ContentItem => x !== null),
      ),
    ),
  ]);
  const items = dedupeContent(batches.flat());
  const stored = await prepo.upsertContent(await getDb(), items);
  return { stored, sources };
}

/** Scheduled refresh: market news plus every tracked and held symbol (capped to stay inside rate limits). */
export async function refreshAllContent(extraSymbols: string[]): Promise<RefreshResult | null> {
  const p = getProviders();
  const base = p.mode === "demo" ? [] : env.trackedUniverse.slice(0, 10);
  return refreshContent([...new Set([...base, ...extraSymbols])].slice(0, 25), { force: true });
}
