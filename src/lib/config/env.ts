/**
 * Server-side configuration. Read only on the server; never import from a
 * Client Component (keys would not be exposed anyway because they lack the
 * NEXT_PUBLIC_ prefix, but keeping this server-only is clearer).
 */
import "server-only";

export type DataMode = "demo" | "live";

function str(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

export const env = {
  get finnhubKey() {
    return str("FINNHUB_API_KEY");
  },
  get fmpKey() {
    return str("FMP_API_KEY");
  },
  /** SEC asks automated clients to identify themselves: "AppName contact@example.com". */
  get secUserAgent() {
    return str("SEC_USER_AGENT");
  },
  get aiProvider() {
    return (str("AI_PROVIDER") ?? "anthropic").toLowerCase();
  },
  get anthropicKey() {
    return str("ANTHROPIC_API_KEY");
  },
  get aiModel() {
    return str("AI_MODEL") ?? "claude-opus-5-5";
  },
  get databaseUrl() {
    return str("DATABASE_URL");
  },
  get cronSecret() {
    return str("CRON_SECRET");
  },
  get trackedUniverse(): string[] {
    const raw = str("TRACKED_SYMBOLS");
    return raw
      ? raw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
      : ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "AVGO", "AMD", "TSM", "LMT", "RTX", "XOM", "CVX", "JPM", "LLY", "UNH", "CAT", "DAL"];
  },
  /**
   * "demo" forces sample data. "live" uses real providers where keys exist.
   * Default: live when at least one market data key is configured.
   */
  get dataMode(): DataMode {
    const forced = str("DATA_MODE");
    if (forced === "demo" || forced === "live") return forced;
    return this.finnhubKey || this.fmpKey ? "live" : "demo";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
};

export function configStatus() {
  return {
    dataMode: env.dataMode,
    finnhub: Boolean(env.finnhubKey),
    fmp: Boolean(env.fmpKey),
    secEdgar: Boolean(env.secUserAgent),
    ai: Boolean(env.aiProvider === "anthropic" ? env.anthropicKey : false),
    aiProvider: env.aiProvider,
    aiModel: env.aiModel,
    database: env.databaseUrl ? "postgres" : "מקומי (PGlite, לפיתוח בלבד)",
    cron: Boolean(env.cronSecret),
  };
}
