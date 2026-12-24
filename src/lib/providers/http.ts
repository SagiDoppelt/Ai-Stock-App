import "server-only";
import { isBudgeted, withBudget } from "./request-budget";
import { ProviderError } from "./types";

/**
 * Fetch JSON with a timeout, mapping HTTP failures to ProviderError kinds.
 * Providers with plan limits go through the request budget, which caches in the
 * database: the Next.js cache is skipped on a hard refresh in development.
 */
interface FetchOptions {
  revalidateSeconds?: number;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export async function fetchJson<T>(provider: string, url: string, opts: FetchOptions = {}): Promise<T> {
  if (isBudgeted(provider)) return withBudget(provider, url, opts.revalidateSeconds ?? 300, () => request<T>(provider, url, opts, true));
  return request<T>(provider, url, opts, false);
}

async function request<T>(provider: string, url: string, opts: FetchOptions, budgeted: boolean): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 10000);
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json", ...opts.headers },
      signal: controller.signal,
      ...(budgeted ? { cache: "no-store" as const } : { next: { revalidate: opts.revalidateSeconds ?? 300 } }),
    });
  } catch (e) {
    throw new ProviderError(
      `אין גישה ל-${provider} (${e instanceof Error && e.name === "AbortError" ? "תם הזמן" : "שגיאת רשת"}).`,
      "unavailable",
      provider,
    );
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 429) throw new ProviderError("יש עומס על נתוני השוק. נסו שוב בעוד כמה רגעים.", "rate_limited", provider);
  if (res.status === 402) throw new ProviderError("הנתונים האלה לא זמינים באתר.", "plan_limit", provider);
  if (res.status === 401 || res.status === 403) {
    // The site owner needs the cause; users get a general message.
    console.error(`[${provider}] HTTP ${res.status}: the API key was rejected, or the plan does not include this data.`);
    throw new ProviderError("הנתונים האלה לא זמינים כרגע.", "unauthorized", provider);
  }
  if (res.status === 404) throw new ProviderError(`${provider}: לא נמצא.`, "not_found", provider);
  if (!res.ok) throw new ProviderError(`${provider} החזיר שגיאת HTTP ${res.status}.`, "unavailable", provider);
  try {
    return (await res.json()) as T;
  } catch {
    throw new ProviderError(`${provider} החזיר תשובה לא תקינה.`, "bad_response", provider);
  }
}

/** Run promise-returning tasks with limited concurrency. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
