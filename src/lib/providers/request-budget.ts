import "server-only";
/**
 * Keeps outgoing provider calls inside plan limits.
 *
 *  - FMP: a daily budget, counted in the database so restarts do not reset it.
 *    Background scans may use only part of it, so stock pages keep working.
 *  - Finnhub: a per-minute limit, counted per server process.
 *  - Successful responses are cached in the database. "Not in your plan"
 *    answers are cached too, so they do not use up quota again.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { env } from "@/lib/config/env";
import { getDb, schema } from "@/lib/db/client";
import { ProviderError } from "./types";

// ---------------------------------------------------------------- priority
const priority = new AsyncLocalStorage<"scan">();
/** Runs `fn` as background work: it gets a smaller share of every limit. */
export const runAsScan = <T>(fn: () => Promise<T>): Promise<T> => priority.run("scan", fn);
export const isScan = () => priority.getStore() === "scan";

// ---------------------------------------------------------------- storage
export type CachedResponse = { value: unknown } | { refused: true };
export interface Usage {
  used: number;
  scanUsed: number;
}
export interface BudgetStore {
  read(key: string): Promise<CachedResponse | null>;
  write(key: string, provider: string, data: CachedResponse, expiresAt: Date): Promise<void>;
  /** Counts one call if both limits allow it. Must be atomic. */
  reserve(provider: string, day: string, limit: number, scanLimit: number | null): Promise<boolean>;
  usage(provider: string, day: string): Promise<Usage>;
}

export function memoryStore(): BudgetStore {
  const cache = new Map<string, { data: CachedResponse; expiresAt: number }>();
  const counts = new Map<string, Usage>();
  return {
    async read(key) {
      const hit = cache.get(key);
      return hit && hit.expiresAt > Date.now() ? hit.data : null;
    },
    async write(key, _provider, data, expiresAt) {
      cache.set(key, { data, expiresAt: expiresAt.getTime() });
    },
    async reserve(provider, day, limit, scanLimit) {
      const id = `${provider}:${day}`;
      const u = counts.get(id) ?? { used: 0, scanUsed: 0 };
      if (u.used >= limit || (scanLimit != null && u.scanUsed >= scanLimit)) return false;
      counts.set(id, { used: u.used + 1, scanUsed: u.scanUsed + (scanLimit != null ? 1 : 0) });
      return true;
    },
    async usage(provider, day) {
      return counts.get(`${provider}:${day}`) ?? { used: 0, scanUsed: 0 };
    },
  };
}

let lastPrune = 0;
export function databaseStore(db: typeof getDb = getDb): BudgetStore {
  const c = schema.cachedMarketData;
  const u = schema.providerUsage;
  return {
    async read(key) {
      const [row] = await (await db()).select().from(c).where(eq(c.key, key));
      return row && row.expiresAt.getTime() > Date.now() ? (row.payload as CachedResponse) : null;
    },
    async write(key, provider, data, expiresAt) {
      const d = await db();
      const set = { payload: data, source: provider, expiresAt, updatedAt: new Date() };
      await d.insert(c).values({ key, ...set }).onConflictDoUpdate({ target: c.key, set });
      if (Date.now() - lastPrune > 3600_000) {
        lastPrune = Date.now();
        await d.delete(c).where(lt(c.expiresAt, new Date()));
      }
    },
    async reserve(provider, day, limit, scanLimit) {
      if (limit <= 0 || (scanLimit != null && scanLimit <= 0)) return false;
      const scan = scanLimit != null ? 1 : 0;
      const rows = await (await db())
        .insert(u)
        .values({ provider, day, used: 1, scanUsed: scan })
        .onConflictDoUpdate({
          target: [u.provider, u.day],
          set: { used: sql`${u.used} + 1`, scanUsed: sql`${u.scanUsed} + ${scan}` },
          setWhere: and(lt(u.used, limit), scanLimit != null ? lt(u.scanUsed, scanLimit) : undefined),
        })
        .returning({ used: u.used });
      return rows.length > 0;
    },
    async usage(provider, day) {
      const [row] = await (await db()).select().from(u).where(and(eq(u.provider, provider), eq(u.day, day)));
      return row ? { used: row.used, scanUsed: row.scanUsed } : { used: 0, scanUsed: 0 };
    },
  };
}

/** Keeps counting (in memory) when the database is unavailable, so the limit never silently disappears. */
export function withFallback(primary: BudgetStore, fallback: BudgetStore = memoryStore()): BudgetStore {
  const attempt = async <T>(op: (s: BudgetStore) => Promise<T>): Promise<T> => {
    try {
      return await op(primary);
    } catch (e) {
      console.warn("[budget] database unavailable, using memory", e instanceof Error ? e.message : e);
      return op(fallback);
    }
  };
  return {
    read: (k) => attempt((s) => s.read(k)),
    write: (k, p, d, x) => attempt((s) => s.write(k, p, d, x)),
    reserve: (p, d, l, sl) => attempt((s) => s.reserve(p, d, l, sl)),
    usage: (p, d) => attempt((s) => s.usage(p, d)),
  };
}

let store: BudgetStore = withFallback(databaseStore());
/** Tests replace the store so they never touch a real database. */
export function setBudgetStore(s: BudgetStore) {
  store = s;
  inFlight.clear();
  minuteCalls.length = 0;
}

// ---------------------------------------------------------------- limits
const SCAN_SHARE = 0.5;
const MINUTE = 60_000;
const minuteCalls: number[] = [];
const inFlight = new Map<string, Promise<unknown>>();

/** FMP documents a daily limit without naming the reset hour; UTC midnight is assumed. */
const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);
export function nextReset(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}
export function resetLabel(now = new Date()): string {
  return `${nextReset(now).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" })} שעון ישראל`;
}

async function takeDaily(): Promise<void> {
  const limit = env.fmpDailyLimit;
  const scanLimit = isScan() ? Math.floor(limit * SCAN_SHARE) : null;
  if (await store.reserve("fmp", utcDay(), limit, scanLimit)) return;
  const { used } = await store.usage("fmp", utcDay());
  throw new ProviderError(
    used >= limit
      ? `המכסה היומית של FMP נוצלה (${limit} קריאות). היא מתאפסת ב-${resetLabel()}.`
      : `הסריקה האוטומטית ניצלה את חלקה במכסה היומית של FMP. שאר המכסה שמורה לעמודי המניות, והסריקה תתחדש ב-${resetLabel()}.`,
    "quota_exhausted",
    "fmp",
  );
}

async function takeMinute(): Promise<void> {
  const limit = isScan() ? Math.floor(env.finnhubPerMinute * 0.75) : env.finnhubPerMinute;
  const deadline = Date.now() + (isScan() ? 20_000 : 10_000);
  for (;;) {
    const now = Date.now();
    while (minuteCalls.length && now - minuteCalls[0] >= MINUTE) minuteCalls.shift();
    if (minuteCalls.length < limit) {
      minuteCalls.push(now);
      return;
    }
    // Wait until enough earlier calls leave the one-minute window, unless that takes too long.
    const wait = minuteCalls[minuteCalls.length - limit] + MINUTE - now;
    if (now + wait > deadline) throw new ProviderError("הגעת למגבלת הקריאות לדקה של Finnhub. רעננו את הדף בעוד דקה.", "rate_limited", "finnhub");
    await new Promise((r) => setTimeout(r, wait + 5));
  }
}

const REFUSED_MS = 7 * 86400_000;
export const isBudgeted = (provider: string) => provider === "fmp" || provider === "finnhub";

/** A refusal applies to the data itself, not to one date range, so it is not asked again every day. */
function refusalKey(provider: string, url: string): string {
  const u = new URL(url);
  u.searchParams.delete("from");
  u.searchParams.delete("to");
  return `${provider}:plan:${hash(provider, u.toString())}`;
}
const hash = (provider: string, url: string) => createHash("sha256").update(`${url}|${provider === "fmp" ? env.fmpDailyLimit : ""}`).digest("hex");

/** True when the plan is already known not to include `url`. Never calls the provider. */
export async function isRefused(provider: string, url: string): Promise<boolean> {
  return (await store.read(refusalKey(provider, url))) != null;
}

/** Serves `url` from cache, or counts one call against the provider's limit and runs `load`. */
export async function withBudget<T>(provider: string, url: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  // The URL contains the API key, so only its hash is stored. The FMP limit is part of the key:
  // raising it after a plan upgrade also drops remembered "not in your plan" answers.
  const key = `${provider}:${hash(provider, url)}`;
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const task = (async () => {
    const refused = () => new ProviderError(`התוכנית הנוכחית ב-${provider === "fmp" ? "FMP" : "Finnhub"} לא כוללת את הנתונים האלה.`, "plan_limit", provider);
    const hit = await store.read(key);
    if (hit && "value" in hit) return hit.value as T;
    const remember = () => store.write(refusalKey(provider, url), provider, { refused: true }, new Date(Date.now() + REFUSED_MS));
    if (hit) await remember(); // saved by an older version, under the full URL
    if (hit || (await isRefused(provider, url))) throw refused();
    await (provider === "fmp" ? takeDaily() : takeMinute());
    try {
      const value = await load();
      if (value != null) await store.write(key, provider, { value }, new Date(Date.now() + ttlSeconds * 1000));
      return value;
    } catch (e) {
      if (e instanceof ProviderError && e.kind === "plan_limit") {
        await remember();
        throw refused();
      }
      throw e;
    }
  })();
  inFlight.set(key, task);
  try {
    return await task;
  } finally {
    inFlight.delete(key);
  }
}

export interface BudgetStatus {
  fmp: { used: number; limit: number; remaining: number; resetsAt: string };
  finnhub: { usedLastMinute: number; limit: number };
}
export async function budgetStatus(): Promise<BudgetStatus> {
  const { used } = await store.usage("fmp", utcDay());
  const limit = env.fmpDailyLimit;
  const now = Date.now();
  return {
    fmp: { used, limit, remaining: Math.max(0, limit - used), resetsAt: resetLabel() },
    finnhub: { usedLastMinute: minuteCalls.filter((t) => now - t < MINUTE).length, limit: env.finnhubPerMinute },
  };
}
