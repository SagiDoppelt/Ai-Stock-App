import { ProviderError } from "@/lib/providers/types";

/** A value plus an optional user-facing reason it is missing. */
export interface Loaded<T> {
  data: T;
  error: string | null;
  errorKind: ProviderError["kind"] | "error" | null;
}

export async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<Loaded<T>> {
  try {
    return { data: await fn(), error: null, errorKind: null };
  } catch (e) {
    if (e instanceof ProviderError) return { data: fallback, error: e.message, errorKind: e.kind };
    console.error("[service] unexpected error", e);
    return { data: fallback, error: "שגיאה לא צפויה בטעינת הנתונים.", errorKind: "error" };
  }
}

/** Small in-process TTL cache to avoid recomputing expensive scans per request. */
const memo = new Map<string, { at: number; value: unknown }>();
export async function memoize<T>(key: string, ttlMs: number | ((value: T) => number), fn: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < (typeof ttlMs === "function" ? ttlMs(hit.value as T) : ttlMs)) return hit.value as T;
  const value = await fn();
  memo.set(key, { at: Date.now(), value });
  if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  return value;
}
