import "server-only";
/**
 * Provider registry. The only place that decides which implementation backs
 * each interface. Swap vendors here without touching services or UI.
 */
import { env, type DataMode } from "@/lib/config/env";
import { DemoProvider } from "./demo/demo-provider";
import { FinnhubClient } from "./finnhub";
import { LiveProvider } from "./live-provider";
import { SecEdgarProvider } from "./sec-edgar";
import type { FilingsProvider, FundamentalsProvider, MarketDataProvider, NewsProvider } from "./types";

export interface Providers {
  mode: DataMode;
  market: MarketDataProvider;
  fundamentals: FundamentalsProvider;
  news: NewsProvider;
  filings: FilingsProvider | null;
}

export function getProviders(): Providers {
  if (env.dataMode === "demo") {
    const demo = new DemoProvider();
    return { mode: "demo", market: demo, fundamentals: demo, news: demo, filings: null };
  }
  const live = new LiveProvider(env.finnhubKey, env.fmpKey);
  return {
    mode: "live",
    market: live,
    fundamentals: live,
    news: live,
    filings: env.secUserAgent ? new SecEdgarProvider(env.secUserAgent) : env.finnhubKey ? new FinnhubClient(env.finnhubKey) : null,
  };
}

export { ProviderError } from "./types";
