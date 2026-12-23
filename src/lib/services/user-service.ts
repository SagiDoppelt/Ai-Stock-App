import "server-only";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { getProviders } from "@/lib/providers";
import { valuePortfolio, type PortfolioSummary } from "@/lib/calc/portfolio";
import { safe } from "./result";
import type { Quote } from "@/lib/types/market";

export async function getWatchlistsWithQuotes(userId: string) {
  const db = await getDb();
  const lists = await repo.listWatchlists(db, userId);
  const symbols = [...new Set(lists.flatMap((l) => l.items.map((i) => i.symbol)))];
  const quotes = symbols.length ? await safe(() => getProviders().market.getQuotes(symbols), {} as Record<string, Quote | null>) : { data: {}, error: null };
  const market = getProviders().market;
  const chartable = (await Promise.all(symbols.map(async (s) => ((await market.historyInPlan(s)) ? s : null)))).filter((s): s is string => s != null);
  return { lists, quotes: quotes.data as Record<string, Quote | null>, quoteError: quotes.error, chartable };
}

export interface PortfolioView {
  portfolios: { id: string; name: string }[];
  selected: { id: string; name: string } | null;
  transactions: Awaited<ReturnType<typeof repo.listTransactions>>;
  summary: PortfolioSummary | null;
  priceError: string | null;
}

export async function getPortfolioView(userId: string, portfolioId?: string | null): Promise<PortfolioView> {
  const db = await getDb();
  const portfolios = (await repo.listPortfolios(db, userId)).map((p) => ({ id: p.id, name: p.name }));
  const selected = portfolios.find((p) => p.id === portfolioId) ?? portfolios[0] ?? null;
  if (!selected) return { portfolios, selected: null, transactions: [], summary: null, priceError: null };
  const transactions = await repo.listTransactions(db, userId, selected.id);
  const symbols = [...new Set(transactions.map((t) => t.symbol))];
  const p = getProviders();
  const quotes = symbols.length ? await safe(() => p.market.getQuotes(symbols), {} as Record<string, Quote | null>) : { data: {} as Record<string, Quote | null>, error: null };
  const profiles = await Promise.all(symbols.map((s) => p.market.getProfile(s).catch(() => null)));
  const prices = Object.fromEntries(symbols.map((s) => [s, quotes.data[s]?.price ?? null]));
  const sectors = Object.fromEntries(symbols.map((s, i) => [s, profiles[i]?.sector ?? null]));
  let summary: PortfolioSummary | null = null;
  try {
    summary = valuePortfolio(transactions, prices, sectors);
  } catch (e) {
    return { portfolios, selected, transactions, summary: null, priceError: (e as Error).message };
  }
  return { portfolios, selected, transactions, summary, priceError: quotes.error };
}
