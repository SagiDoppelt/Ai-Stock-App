/**
 * Data access for user-owned data. EVERY function takes the acting userId
 * and scopes queries by it, so one user can never read or modify another
 * user's watchlists, portfolios or transactions. Ownership failures raise
 * NotFoundError (we don't reveal whether the record exists).
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "./client";
import * as s from "./schema";
import { buildPositions, PortfolioError, type Transaction } from "@/lib/calc/portfolio";

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} לא נמצא.`);
  }
}

// ---------------------------------------------------------------- preferences
export type Preferences = Omit<typeof s.userPreferences.$inferSelect, "userId" | "updatedAt" | "interestDescription">;

export const DEFAULT_PREFERENCES: Preferences = {
  interests: ["AI", "Semiconductors"],
  favoriteSectors: [],
  favoriteSymbols: [],
  theme: "dark",
  currency: "USD",
  newsCategories: [],
  reportPreMarket: true,
  reportPostMarket: true,
};

export async function getPreferences(db: Db, userId: string): Promise<Preferences> {
  const [row] = await db.select().from(s.userPreferences).where(eq(s.userPreferences.userId, userId));
  if (!row) return DEFAULT_PREFERENCES;
  const { userId: _u, updatedAt: _t, interestDescription: _d, ...rest } = row;
  return rest;
}

export async function savePreferences(db: Db, userId: string, prefs: Preferences): Promise<Preferences> {
  await db
    .insert(s.userPreferences)
    .values({ userId, ...prefs, updatedAt: new Date() })
    .onConflictDoUpdate({ target: s.userPreferences.userId, set: { ...prefs, updatedAt: new Date() } });
  return getPreferences(db, userId);
}

// ---------------------------------------------------------------- watchlists
export interface WatchlistWithItems {
  id: string;
  name: string;
  items: { id: string; symbol: string; addedAt: Date }[];
}

export async function listWatchlists(db: Db, userId: string): Promise<WatchlistWithItems[]> {
  const lists = await db.select().from(s.watchlists).where(eq(s.watchlists.userId, userId)).orderBy(asc(s.watchlists.createdAt));
  if (!lists.length) return [];
  const items = await db
    .select()
    .from(s.watchlistItems)
    .where(inArray(s.watchlistItems.watchlistId, lists.map((l) => l.id)))
    .orderBy(asc(s.watchlistItems.addedAt));
  return lists.map((l) => ({
    id: l.id,
    name: l.name,
    items: items.filter((i) => i.watchlistId === l.id).map((i) => ({ id: i.id, symbol: i.symbol, addedAt: i.addedAt })),
  }));
}

export async function createWatchlist(db: Db, userId: string, name: string) {
  const id = randomUUID();
  await db.insert(s.watchlists).values({ id, userId, name });
  return { id, name };
}

async function ownedWatchlist(db: Db, userId: string, watchlistId: string) {
  const [w] = await db
    .select()
    .from(s.watchlists)
    .where(and(eq(s.watchlists.id, watchlistId), eq(s.watchlists.userId, userId)));
  if (!w) throw new NotFoundError("רשימת המעקב");
  return w;
}

export async function renameWatchlist(db: Db, userId: string, watchlistId: string, name: string) {
  await ownedWatchlist(db, userId, watchlistId);
  await db.update(s.watchlists).set({ name }).where(eq(s.watchlists.id, watchlistId));
}

export async function deleteWatchlist(db: Db, userId: string, watchlistId: string) {
  await ownedWatchlist(db, userId, watchlistId);
  await db.delete(s.watchlists).where(eq(s.watchlists.id, watchlistId));
}

/** Adds a symbol to a watchlist (or to the user's default list, created on demand). Idempotent. */
export async function addToWatchlist(db: Db, userId: string, symbol: string, watchlistId?: string) {
  let wid = watchlistId;
  if (wid) await ownedWatchlist(db, userId, wid);
  else {
    const lists = await listWatchlists(db, userId);
    wid = lists[0]?.id ?? (await createWatchlist(db, userId, "רשימת המעקב שלי")).id;
  }
  await db.insert(s.watchlistItems).values({ id: randomUUID(), watchlistId: wid, symbol: symbol.toUpperCase() }).onConflictDoNothing();
  return wid;
}

export async function removeFromWatchlist(db: Db, userId: string, watchlistId: string, symbol: string) {
  await ownedWatchlist(db, userId, watchlistId);
  await db
    .delete(s.watchlistItems)
    .where(and(eq(s.watchlistItems.watchlistId, watchlistId), eq(s.watchlistItems.symbol, symbol.toUpperCase())));
}

// ---------------------------------------------------------------- portfolios
export async function listPortfolios(db: Db, userId: string) {
  return db.select().from(s.portfolios).where(eq(s.portfolios.userId, userId)).orderBy(asc(s.portfolios.createdAt));
}

export async function createPortfolio(db: Db, userId: string, name: string) {
  const id = randomUUID();
  await db.insert(s.portfolios).values({ id, userId, name });
  return { id, name };
}

async function ownedPortfolio(db: Db, userId: string, portfolioId: string) {
  const [p] = await db
    .select()
    .from(s.portfolios)
    .where(and(eq(s.portfolios.id, portfolioId), eq(s.portfolios.userId, userId)));
  if (!p) throw new NotFoundError("התיק");
  return p;
}

export async function deletePortfolio(db: Db, userId: string, portfolioId: string) {
  await ownedPortfolio(db, userId, portfolioId);
  await db.delete(s.portfolios).where(eq(s.portfolios.id, portfolioId));
}

export async function getPortfolio(db: Db, userId: string, portfolioId: string) {
  return ownedPortfolio(db, userId, portfolioId);
}

function toTx(r: typeof s.transactions.$inferSelect): Transaction & { note: string | null } {
  return { id: r.id, symbol: r.symbol, type: r.type, quantity: r.quantity, price: r.price, fee: r.fee, date: String(r.tradeDate), note: r.note };
}

export async function listTransactions(db: Db, userId: string, portfolioId: string) {
  await ownedPortfolio(db, userId, portfolioId);
  const rows = await db
    .select()
    .from(s.transactions)
    .where(eq(s.transactions.portfolioId, portfolioId))
    .orderBy(asc(s.transactions.tradeDate), asc(s.transactions.createdAt));
  return rows.map(toTx);
}

export interface TransactionInput {
  symbol: string;
  type: "buy" | "sell";
  quantity: number | null;
  price: number;
  fee: number;
  date: string;
  note?: string | null;
}

/** Validates the whole ledger after the change (e.g. no selling more than held). Throws PortfolioError. */
function assertLedgerValid(txs: Transaction[]) {
  buildPositions(txs);
}

export async function addTransaction(db: Db, userId: string, portfolioId: string, input: TransactionInput) {
  const existing = await listTransactions(db, userId, portfolioId);
  const id = randomUUID();
  const tx: Transaction = { id, ...input, symbol: input.symbol.toUpperCase() };
  assertLedgerValid([...existing, tx]);
  await db.insert(s.transactions).values({
    id,
    portfolioId,
    symbol: tx.symbol,
    type: tx.type,
    quantity: tx.quantity,
    price: tx.price,
    fee: tx.fee,
    tradeDate: tx.date,
    note: input.note ?? null,
  });
  return id;
}

export async function updateTransaction(db: Db, userId: string, portfolioId: string, txId: string, input: TransactionInput) {
  const existing = await listTransactions(db, userId, portfolioId);
  if (!existing.some((t) => t.id === txId)) throw new NotFoundError("העסקה");
  const next = existing.map((t) => (t.id === txId ? { ...t, ...input, symbol: input.symbol.toUpperCase() } : t));
  assertLedgerValid(next);
  await db
    .update(s.transactions)
    .set({
      symbol: input.symbol.toUpperCase(),
      type: input.type,
      quantity: input.quantity,
      price: input.price,
      fee: input.fee,
      tradeDate: input.date,
      note: input.note ?? null,
    })
    .where(and(eq(s.transactions.id, txId), eq(s.transactions.portfolioId, portfolioId)));
}

export async function deleteTransaction(db: Db, userId: string, portfolioId: string, txId: string) {
  const existing = await listTransactions(db, userId, portfolioId);
  if (!existing.some((t) => t.id === txId)) throw new NotFoundError("העסקה");
  assertLedgerValid(existing.filter((t) => t.id !== txId));
  await db.delete(s.transactions).where(and(eq(s.transactions.id, txId), eq(s.transactions.portfolioId, portfolioId)));
}

/**
 * Removes every transaction of one stock from a portfolio. `expectedIds` is what the
 * user was shown; if the ledger changed since then nothing is deleted.
 */
export async function removeHolding(db: Db, userId: string, portfolioId: string, symbol: string, expectedIds: string[]) {
  const sym = symbol.toUpperCase();
  const current = (await listTransactions(db, userId, portfolioId)).filter((t) => t.symbol === sym).map((t) => t.id);
  if (!current.length) throw new NotFoundError("המניה");
  if (current.length !== expectedIds.length || current.some((id) => !expectedIds.includes(id))) {
    throw new PortfolioError("התיק השתנה מאז ההצעה, ולכן לא נמחק דבר. בקשו שוב.");
  }
  await db.delete(s.transactions).where(and(eq(s.transactions.portfolioId, portfolioId), inArray(s.transactions.id, current)));
}

export { PortfolioError };

// ---------------------------------------------------------------- reports & analysis cache
export async function saveReport(db: Db, r: Omit<typeof s.generatedReports.$inferInsert, "id" | "createdAt">) {
  const id = randomUUID();
  await db
    .insert(s.generatedReports)
    .values({ id, ...r })
    .onConflictDoUpdate({
      target: [s.generatedReports.kind, s.generatedReports.marketDate],
      set: { title: r.title, content: r.content, aiNarrative: r.aiNarrative, aiModel: r.aiModel, isDemo: r.isDemo, createdAt: new Date() },
    });
}

export async function listReports(db: Db, limit = 20) {
  const { desc } = await import("drizzle-orm");
  return db.select().from(s.generatedReports).orderBy(desc(s.generatedReports.marketDate), desc(s.generatedReports.createdAt)).limit(limit);
}

export async function reportExists(db: Db, kind: "pre_market" | "post_market" | "research", marketDate: string) {
  const { and } = await import("drizzle-orm");
  const rows = await db
    .select({ id: s.generatedReports.id })
    .from(s.generatedReports)
    .where(and(eq(s.generatedReports.kind, kind), eq(s.generatedReports.marketDate, marketDate)))
    .limit(1);
  return rows.length > 0;
}

export async function getReport(db: Db, id: string) {
  const [r] = await db.select().from(s.generatedReports).where(eq(s.generatedReports.id, id));
  return r ?? null;
}
