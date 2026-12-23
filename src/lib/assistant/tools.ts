import "server-only";
/**
 * Tools the assistant can use. The user id always comes from the session through
 * `ToolContext`; no tool accepts one. Read tools return data. Tools that change
 * something only store a proposal for the user to confirm (see actions.ts).
 */
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import * as prepo from "@/lib/db/personalization-repo";
import * as arepo from "@/lib/db/assistant-repo";
import { getProviders } from "@/lib/providers";
import { getFeed } from "@/lib/services/personalization-service";
import { getPortfolioView, getWatchlistsWithQuotes } from "@/lib/services/user-service";
import { TOPICS, TOPIC_BY_ID, topicLabel } from "@/lib/personalization/topics";
import { symbolSchema } from "@/lib/validation";
import type { ActionPayload } from "./actions";

export interface ToolContext {
  db: Db;
  userId: string;
  conversationId: string;
  messageId: string;
  onAction: (a: arepo.ActionView) => void;
}

/** A problem the model can explain to the user or fix by calling again. */
export class ToolInputError extends Error {}

interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string;
  /** Shown in the chat while the tool runs. */
  label: string;
  description: string;
  properties: Record<string, unknown>;
  input: S;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
}
const tool = <S extends z.ZodType>(t: ToolDef<S>) => t as unknown as ToolDef;

const MAX_PROPOSALS_PER_TURN = 5;
const NONE = z.object({});
const SYMBOL = { symbol: { type: "string", description: "Ticker, e.g. NVDA" } };
const PORTFOLIO = { portfolio_name: { type: ["string", "null"], description: "Only when the user names a specific portfolio, otherwise null" } };
const round = (v: number | null | undefined, d = 2) => (v == null ? null : Number(v.toFixed(d)));
/** Fractions become percents, so the model never has to convert. */
const pct = (v: number | null | undefined) => (v == null ? null : round(v * 100, 1));

async function propose(ctx: ToolContext, payload: ActionPayload, summary: string) {
  const { actions } = await arepo.getConversation(ctx.db, ctx.userId, ctx.conversationId);
  if (actions.filter((a) => a.messageId === ctx.messageId).length >= MAX_PROPOSALS_PER_TURN) {
    throw new ToolInputError(`At most ${MAX_PROPOSALS_PER_TURN} proposals per reply. Ask the user to confirm these first.`);
  }
  const action = await arepo.createAction(ctx.db, ctx.userId, { conversationId: ctx.conversationId, messageId: ctx.messageId, payload, summary });
  ctx.onAction(action);
  return { status: "waiting_for_user_confirmation", proposal: summary, note: "Nothing was changed. The user sees a confirm card and must click it." };
}

/** Company name for a ticker, or an error when the provider does not know it. */
async function knownCompany(symbol: string): Promise<string | null> {
  const market = getProviders().market;
  const quote = await market.getQuote(symbol).catch(() => undefined);
  if (quote === null) throw new ToolInputError(`Ticker ${symbol} was not found. Use search_company.`);
  return (await market.getProfile(symbol).catch(() => null))?.name ?? null;
}
const withName = (symbol: string, name: string | null) => (name ? `${symbol} (${name})` : symbol);

async function findPortfolio(ctx: ToolContext, name: string | null) {
  const all = await repo.listPortfolios(ctx.db, ctx.userId);
  if (!name) return { all, chosen: null };
  const chosen = all.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!chosen) throw new ToolInputError(`No portfolio with that name. Existing: ${all.map((p) => p.name).join(", ") || "none"}`);
  return { all, chosen };
}

function matchTopic(text: string) {
  const t = text.trim().toLowerCase();
  return TOPIC_BY_ID[t] ?? TOPICS.find((x) => x.label.toLowerCase() === t || x.label.replace(/\s*\(.*\)$/, "").toLowerCase() === t) ?? null;
}

export const TOOLS: ToolDef[] = [
  tool({
    name: "search_company",
    label: "מחפש חברה",
    description: "Find a stock ticker by company name or part of a ticker. Call this when the user names a company and you are not sure of its ticker.",
    properties: { query: { type: "string", description: "Company name in English, or a ticker" } },
    input: z.object({ query: z.string().trim().min(1).max(60) }),
    run: async ({ query }) => ({ results: (await getProviders().market.search(query)).slice(0, 8) }),
  }),
  tool({
    name: "get_stock_summary",
    label: "בודק נתוני מניה",
    description: "Current price, daily change, company profile, key ratios and analyst ratings for one ticker.",
    properties: SYMBOL,
    input: z.object({ symbol: symbolSchema }),
    run: async ({ symbol }) => {
      const p = getProviders();
      const [quote, profile, metrics, consensus] = await Promise.all([
        p.market.getQuote(symbol),
        p.market.getProfile(symbol).catch(() => null),
        p.fundamentals.getMetrics(symbol).catch(() => null),
        p.fundamentals.getConsensus(symbol).catch(() => null),
      ]);
      if (!quote && !profile) throw new ToolInputError(`No data for ${symbol}. Use search_company to check the ticker.`);
      return {
        symbol,
        isDemoData: p.mode === "demo",
        page: `/stocks/${symbol}`,
        quote: quote && { priceUsd: quote.price, dayChangeUsd: round(quote.change), dayChangePercent: round(quote.changePercent), previousClose: quote.previousClose, source: quote.meta.source, asOf: quote.meta.asOf },
        company: profile && { name: profile.name, sector: profile.sector, industry: profile.industry, marketCapUsd: profile.marketCap },
        ratios: metrics && {
          trailingPE: round(metrics.trailingPE),
          forwardPE: round(metrics.forwardPE),
          debtToEquity: round(metrics.debtToEquity),
          operatingMarginPercent: pct(metrics.operatingMargin),
          revenueGrowthPercent: pct(metrics.revenueGrowthTTM),
          epsGrowthPercent: pct(metrics.epsGrowthTTM),
          beta: round(metrics.beta),
        },
        analysts: consensus && { strongBuy: consensus.strongBuy, buy: consensus.buy, hold: consensus.hold, sell: consensus.sell, strongSell: consensus.strongSell, targetMeanUsd: consensus.targetMean, attribution: consensus.attribution },
        note: "null means the data is not available.",
      };
    },
  }),
  tool({
    name: "get_portfolio",
    label: "קורא את התיק שלך",
    description: "The signed-in user's portfolios: holdings, purchase prices, current prices, profit or loss.",
    properties: {},
    input: NONE,
    run: async (_i, ctx) => {
      const all = (await repo.listPortfolios(ctx.db, ctx.userId)).slice(0, 5);
      const views = await Promise.all(all.map((p) => getPortfolioView(ctx.userId, p.id)));
      return {
        isDemoData: getProviders().mode === "demo",
        portfolios: views.map((v) => ({
          name: v.selected?.name,
          totalValueUsd: round(v.summary?.totalMarketValue),
          totalCostUsd: round(v.summary?.totalCostBasis),
          unrealizedProfitUsd: round(v.summary?.unrealizedPnl),
          totalReturnPercent: pct(v.summary?.totalReturnPct),
          holdings: (v.summary?.positions ?? [])
            .filter((p) => p.quantity > 0)
            .map((p) => ({
              symbol: p.symbol,
              quantity: p.quantity,
              averageCostUsd: round(p.avgCost),
              priceUsd: p.price,
              valueUsd: round(p.marketValue),
              profitUsd: round(p.unrealizedPnl),
              profitPercent: pct(p.unrealizedPnlPct),
              portfolioSharePercent: pct(p.weight),
              sector: p.sector,
            })),
          holdingsWithoutQuantity: (v.summary?.priceOnly ?? []).map((h) => ({ symbol: h.symbol, purchasePriceUsd: h.buyPrice, priceUsd: h.price, changeSincePurchasePercent: pct(h.changePct), sector: h.sector })),
          problem: v.priceError,
        })),
      };
    },
  }),
  tool({
    name: "get_interests",
    label: "קורא את תחומי העניין שלך",
    description: "Topics the user follows, and all topics that can be followed (id and label).",
    properties: {},
    input: NONE,
    run: async (_i, ctx) => ({
      following: (await prepo.listInterests(ctx.db, ctx.userId)).map((r) => (r.kind === "topic" ? topicLabel(r.value) : r.value)),
      availableTopics: TOPICS.map((t) => ({ id: t.id, label: t.label })),
    }),
  }),
  tool({
    name: "get_feed",
    label: "קורא את העדכונים שלך",
    description: "The user's personalised news feed: the newest relevant items with an id, title, source and why each was chosen.",
    properties: {},
    input: NONE,
    run: async (_i, ctx) => {
      const f = await getFeed(ctx.userId);
      const seen = new Set<string>();
      return {
        isDemoData: f.demo,
        items: [...f.important, ...f.feed]
          .filter((r) => !seen.has(r.item.id) && seen.add(r.item.id))
          .slice(0, 12)
          .map((r) => ({ id: r.item.id, title: r.item.title, source: r.item.source, publishedAt: r.item.publishedAt, companies: r.item.symbols, topics: r.item.topics.map(topicLabel), whyShown: r.reasons })),
      };
    },
  }),
  tool({
    name: "get_feed_item",
    label: "קורא את הידיעה",
    description: "Full stored text and evidence of one feed item, so you can explain it. Needs an id from get_feed.",
    properties: { item_id: { type: "string" } },
    input: z.object({ item_id: z.string().min(1).max(200) }),
    run: async ({ item_id }, ctx) => {
      const item = await prepo.getContentItem(ctx.db, item_id);
      if (!item) throw new ToolInputError("Item not found. Call get_feed for current ids.");
      return { kind: item.kind, title: item.title, text: item.summary, source: item.source, reliability: item.reliability, url: item.url, publishedAt: item.publishedAt, companies: item.symbols, topics: item.topics.map(topicLabel), evidence: item.evidence, isDemoData: item.isDemo };
    },
  }),
  tool({
    name: "get_watchlist",
    label: "קורא את רשימת המעקב שלך",
    description: "The user's watchlists with current prices.",
    properties: {},
    input: NONE,
    run: async (_i, ctx) => {
      const w = await getWatchlistsWithQuotes(ctx.userId);
      return { lists: w.lists.map((l) => ({ name: l.name, stocks: l.items.map((i) => ({ symbol: i.symbol, priceUsd: w.quotes[i.symbol]?.price ?? null, dayChangePercent: round(w.quotes[i.symbol]?.changePercent) })) })), problem: w.quoteError };
    },
  }),

  // ------------------------------------------------------------ changes: proposal only
  tool({
    name: "propose_add_holding",
    label: "מכין הצעה להוספה לתיק",
    description: "Propose adding a stock the user bought. The purchase price per share must come from the user; if they did not give it, ask instead of calling this. Quantity is optional.",
    properties: { ...SYMBOL, purchase_price_usd: { type: "number", description: "Price per share, as stated by the user" }, quantity: { type: ["number", "null"], description: "Number of shares, or null if the user did not say" }, ...PORTFOLIO },
    input: z.object({ symbol: symbolSchema, purchase_price_usd: z.number().positive().max(1e7), quantity: z.number().positive().max(1e9).nullable(), portfolio_name: z.string().max(60).nullable() }),
    run: async (i, ctx) => {
      const { all, chosen } = await findPortfolio(ctx, i.portfolio_name);
      const target = chosen ?? all[0] ?? null;
      const name = await knownCompany(i.symbol);
      const where = target && all.length > 1 ? `לתיק "${target.name}"` : "לתיק";
      return propose(
        ctx,
        { kind: "add_holding", portfolioId: target?.id ?? null, symbol: i.symbol, price: i.purchase_price_usd, quantity: i.quantity },
        `להוסיף ${where} את ${withName(i.symbol, name)}, מחיר קנייה ${i.purchase_price_usd}$ למניה${i.quantity == null ? "" : `, כמות ${i.quantity}`}`,
      );
    },
  }),
  tool({
    name: "propose_remove_holding",
    label: "מכין הצעה להסרה מהתיק",
    description: "Propose deleting a stock, with all its recorded transactions, from the user's portfolio.",
    properties: { ...SYMBOL, ...PORTFOLIO },
    input: z.object({ symbol: symbolSchema, portfolio_name: z.string().max(60).nullable() }),
    run: async (i, ctx) => {
      const { all, chosen } = await findPortfolio(ctx, i.portfolio_name);
      const found = [];
      for (const p of chosen ? [chosen] : all) {
        const ids = (await repo.listTransactions(ctx.db, ctx.userId, p.id)).filter((t) => t.symbol === i.symbol).map((t) => t.id);
        if (ids.length) found.push({ p, ids });
      }
      if (!found.length) throw new ToolInputError(`${i.symbol} is not in the portfolio.`);
      if (found.length > 1) throw new ToolInputError(`${i.symbol} is in several portfolios (${found.map((f) => f.p.name).join(", ")}). Ask the user which one.`);
      const [{ p, ids }] = found;
      return propose(
        ctx,
        { kind: "remove_holding", portfolioId: p.id, symbol: i.symbol, transactionIds: ids },
        `למחוק את ${i.symbol} מהתיק "${p.name}" (${ids.length === 1 ? "רישום אחד" : `${ids.length} רישומים`}). אי אפשר לשחזר אחרי המחיקה`,
      );
    },
  }),
  tool({
    name: "propose_follow_topic",
    label: "מכין הצעה למעקב אחרי נושא",
    description: "Propose following a topic. Prefer a topic id from get_interests; free text is saved as a custom interest.",
    properties: { topic: { type: "string", description: "Topic id, label, or short free text" } },
    input: z.object({ topic: z.string().trim().min(2).max(60) }),
    run: async ({ topic }, ctx) => {
      const known = matchTopic(topic);
      const interest = known ? { kind: "topic" as const, value: known.id } : { kind: "custom" as const, value: topic };
      const mine = await prepo.listInterests(ctx.db, ctx.userId);
      if (mine.some((r) => r.kind === interest.kind && r.value === interest.value)) throw new ToolInputError("The user already follows this topic.");
      return propose(ctx, { kind: "follow_topic", interest }, `לעקוב אחרי הנושא "${known?.label ?? topic}"`);
    },
  }),
  tool({
    name: "propose_unfollow_topic",
    label: "מכין הצעה להפסקת מעקב אחרי נושא",
    description: "Propose to stop following a topic the user follows now.",
    properties: { topic: { type: "string", description: "Topic id or label, as returned by get_interests" } },
    input: z.object({ topic: z.string().trim().min(1).max(60) }),
    run: async ({ topic }, ctx) => {
      const known = matchTopic(topic);
      const row = (await prepo.listInterests(ctx.db, ctx.userId)).find((r) => (r.kind === "topic" ? r.value === known?.id : r.value.toLowerCase() === topic.toLowerCase()));
      if (!row) throw new ToolInputError("The user does not follow this topic. Call get_interests.");
      return propose(ctx, { kind: "unfollow_topic", interestId: row.id }, `להפסיק לעקוב אחרי הנושא "${row.kind === "topic" ? topicLabel(row.value) : row.value}"`);
    },
  }),
  tool({
    name: "propose_add_to_watchlist",
    label: "מכין הצעה להוספה לרשימת המעקב",
    description: "Propose adding a ticker to the user's watchlist.",
    properties: SYMBOL,
    input: z.object({ symbol: symbolSchema }),
    run: async ({ symbol }, ctx) => propose(ctx, { kind: "add_watchlist", symbol }, `להוסיף לרשימת המעקב את ${withName(symbol, await knownCompany(symbol))}`),
  }),
  tool({
    name: "propose_remove_from_watchlist",
    label: "מכין הצעה להסרה מרשימת המעקב",
    description: "Propose removing a ticker from the user's watchlists.",
    properties: SYMBOL,
    input: z.object({ symbol: symbolSchema }),
    run: async ({ symbol }, ctx) => {
      const lists = (await repo.listWatchlists(ctx.db, ctx.userId)).filter((l) => l.items.some((i) => i.symbol === symbol));
      if (!lists.length) throw new ToolInputError(`${symbol} is not in a watchlist.`);
      return propose(ctx, { kind: "remove_watchlist", symbol, watchlistIds: lists.map((l) => l.id) }, `להסיר את ${symbol} מרשימת המעקב${lists.length > 1 ? ` (מופיעה ב-${lists.length} רשימות)` : ""}`);
    },
  }),
];

const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));
export const toolLabel = (name: string) => BY_NAME.get(name)?.label ?? "עובד על זה";

export const toolParams = (): Anthropic.Beta.BetaTool[] =>
  TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    strict: true,
    input_schema: { type: "object", properties: t.properties, required: Object.keys(t.properties), additionalProperties: false },
  }));

/** Runs one tool call. Never throws: failures go back to the model as error results. */
export async function runTool(call: { id: string; name: string; input: unknown }, ctx: ToolContext): Promise<Anthropic.Beta.BetaToolResultBlockParam> {
  const result = (content: string, is_error = false) => ({ type: "tool_result" as const, tool_use_id: call.id, content, is_error });
  const def = BY_NAME.get(call.name);
  if (!def) return result("Unknown tool.", true);
  const parsed = def.input.safeParse(call.input);
  if (!parsed.success) return result(`Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, true);
  try {
    return result(JSON.stringify(await def.run(parsed.data, ctx)));
  } catch (e) {
    if (e instanceof ToolInputError || e instanceof repo.NotFoundError || e instanceof repo.PortfolioError) return result(e.message, true);
    console.error(`[assistant] tool ${call.name} failed`, e);
    return result("The data source is not available right now. Tell the user this data could not be loaded.", true);
  }
}
