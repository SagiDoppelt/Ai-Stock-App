import { describe, expect, it } from "vitest";
import { classifyCategory, classifyReliability, detectSectors } from "@/lib/news/classify";
import { baselineDate, detectEarningsOpportunities, detectGeopoliticalOpportunities, priceChangeSince, scanOpportunities, type SymbolDataset } from "@/lib/opportunities/engine";
import { geoScore } from "@/lib/opportunities/geo-score";
import { DemoProvider } from "@/lib/providers/demo/demo-provider";
import { DEMO_COMPANIES } from "@/lib/providers/demo/universe";
import { forwardGrowth } from "@/lib/calc/fundamentals";
import type { Candle, NewsItem } from "@/lib/types/market";

describe("news classification", () => {
  it("classifies categories", () => {
    expect(classifyCategory("Missile strikes escalate conflict")).toBe("geopolitics");
    expect(classifyCategory("Company agrees to acquire rival in $5 billion deal")).toBe("mergers_acquisitions");
    expect(classifyCategory("Stock to be added to the S&P 500")).toBe("index_changes");
    expect(classifyCategory("Quarterly results beat estimates, guidance raised")).toBe("earnings");
    expect(classifyCategory("Fed signals rate cut as inflation cools")).toBe("macro");
    expect(classifyCategory("New store opens downtown")).toBe("other");
  });
  it("detects sectors", () => {
    expect(detectSectors("Oil prices jump as OPEC cuts")).toContain("Energy");
    expect(detectSectors("Chipmaker raises GPU forecast")).toContain("Semiconductors");
  });
  it("distinguishes speculation from reporting and official sources", () => {
    expect(classifyReliability("Company reportedly in talks to merge", "Reuters")).toBe("unverified");
    expect(classifyReliability("Company reports results", "Reuters")).toBe("reported");
    expect(classifyReliability("Form 8-K", "SEC EDGAR")).toBe("official_filing");
  });
});

const candles = (start: string, closes: number[]): Candle[] =>
  closes.map((c, i) => {
    const d = new Date(`${start}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return { date: d.toISOString().slice(0, 10), open: c, high: c, low: c, close: c, volume: 1 };
  });

const ds = (o: Partial<SymbolDataset>): SymbolDataset => ({
  symbol: "AAA", name: "A", sector: "Energy", candles: [], statements: null, quarterly: null, earnings: [], metrics: null, consensus: null,
  forwardRevenueCagr: null, isDemo: true, source: "test", ...o,
});

const news = (headline: string, publishedAt: string, extra: Partial<NewsItem> = {}): NewsItem => ({
  id: headline, headline, summary: "", source: "Test", url: "https://example.com", publishedAt, relatedSymbols: [], category: classifyCategory(headline),
  sectors: detectSectors(headline), reliability: classifyReliability(headline, "Test"), meta: { source: "t", freshness: "demo", asOf: null, isDemo: true }, ...extra,
});

describe("opportunity engine", () => {
  const now = new Date("2024-03-01T00:00:00Z");
  it("computes price change since a date", () => {
    expect(priceChangeSince(candles("2024-01-01", [100, 110, 121]), "2024-01-01")).toBeCloseTo(0.21);
    expect(priceChangeSince([], "2024-01-01")).toBeNull();
  });
  it("flags a recent earnings beat with its evidence", () => {
    const o = detectEarningsOpportunities(ds({ earnings: [{ symbol: "AAA", date: "2024-02-15", epsActual: 1.2, epsEstimate: 1.0, revenueActual: null, revenueEstimate: null, hour: null }] }), now);
    expect(o).toHaveLength(1);
    expect(o[0].direction).toBe("potential_tailwind");
    expect(o[0].strength).toBeGreaterThanOrEqual(30);
    expect(o[0].evidence.length).toBeGreaterThan(1);
  });
  it("ignores stale or small surprises", () => {
    expect(detectEarningsOpportunities(ds({ earnings: [{ symbol: "AAA", date: "2023-06-01", epsActual: 2, epsEstimate: 1, revenueActual: null, revenueEstimate: null, hour: null }] }), now)).toHaveLength(0);
    expect(detectEarningsOpportunities(ds({ earnings: [{ symbol: "AAA", date: "2024-02-20", epsActual: 1.02, epsEstimate: 1, revenueActual: null, revenueEstimate: null, hour: null }] }), now)).toHaveLength(0);
  });
  it("maps geopolitical news to sectors and checks the observed reaction", () => {
    const energy = ds({ symbol: "OIL", sector: "Energy", candles: candles("2024-01-31", [100, 102, 105, 110]) });
    const air = ds({ symbol: "AIR", sector: "Transportation", candles: candles("2024-01-31", [100, 98, 95, 90]) });
    const ops = detectGeopoliticalOpportunities([news("Missile strikes in the Red Sea escalate Middle East tension", "2024-02-01T10:00:00Z")], [energy, air], now);
    const e = ops.find((o) => o.sector === "Energy")!;
    const t = ops.find((o) => o.sector === "Transportation")!;
    expect(e.direction).toBe("potential_tailwind");
    expect(e.evidence.at(-1)!.value).toContain("השוק מאשר");
    expect(t.direction).toBe("potential_headwind");
    expect(t.evidence.at(-1)!.value).toContain("השוק מאשר");
    expect(e.relatedSymbols).toEqual(["OIL"]);
  });
  it("matches provider industry names to theme sectors", () => {
    const dal = ds({ symbol: "DAL", sector: "Airlines", candles: candles("2024-02-01", [100, 90]) });
    const lmt = ds({ symbol: "LMT", sector: "Aerospace & Defense", candles: candles("2024-02-01", [100, 104]) });
    const ops = detectGeopoliticalOpportunities([news("Missile strikes in the Red Sea escalate Middle East tension", "2024-02-01T22:00:00Z")], [dal, lmt], now);
    expect(ops.find((o) => o.sector === "Transportation")!.relatedSymbols).toEqual(["DAL"]);
    expect(ops.find((o) => o.sector === "Defense")!.relatedSymbols).toEqual(["LMT"]);
  });
  it("measures from the last close before the article", () => {
    expect(baselineDate("2026-12-22T15:00:00Z")).toBe("2026-12-21"); // 10:00 in New York: that day's move counts
    expect(baselineDate("2026-12-22T22:00:00Z")).toBe("2026-12-22"); // after the close
    expect(baselineDate("2026-12-23T02:00:00Z")).toBe("2026-12-22"); // still the 22nd in New York
  });
  it("gives sectors with the same articles different scores when their prices react differently", () => {
    const articles = Array.from({ length: 12 }, (_, i) => news(`Missile strikes in the Red Sea escalate Middle East tension ${i}`, "2024-02-01T22:00:00Z"));
    const other = ds({ symbol: "ETC", sector: "Retail", candles: candles("2024-02-01", [100, 100]) });
    const score = (energy: number[], air: number[]) => {
      const ops = detectGeopoliticalOpportunities(articles, [ds({ symbol: "OIL", sector: "Energy", candles: candles("2024-02-01", energy) }), ds({ symbol: "AIR", sector: "Airlines", candles: candles("2024-02-01", air) }), other], now);
      return ["Energy", "Transportation"].map((s) => ops.find((o) => o.sector === s)!.strength);
    };
    const [energyUp, airUp] = score([100, 105], [100, 105]);
    expect(energyUp).toBeGreaterThan(airUp); // same move: confirms a tailwind, contradicts a headwind
  });
  it("cannot reach a high score from articles alone, and ranks contradiction < neutral < confirmation", () => {
    const base = { newsWeight: 1000, directWeight: 1000, direction: "potential_tailwind" as const };
    const at = (relativeMove: number | null) => geoScore({ ...base, relativeMove }).total;
    expect(at(null)).toBeLessThanOrEqual(50);
    expect(at(-0.03)).toBeLessThan(at(0));
    expect(at(0)).toBeLessThan(at(0.03));
    expect(at(0.03)).toBeLessThan(at(0.05));
    expect(at(0.5)).toBe(100);
    expect(geoScore({ ...base, direction: "mixed", relativeMove: 0.1 }).market).toBe(0);
    expect(geoScore({ ...base, direction: "potential_headwind", relativeMove: -0.03 }).confirmation).toBe("confirming");
  });
  it("produces signals across all kinds on the demo dataset", async () => {
    const fixed = new Date("2026-12-18T20:00:00Z");
    const p = new DemoProvider(() => fixed);
    const datasets: SymbolDataset[] = [];
    for (const c of DEMO_COMPANIES) {
      const [cand, st, q, earn, m, est] = await Promise.all([p.getCandles(c.symbol, 500), p.getStatements(c.symbol, "annual", 5), p.getStatements(c.symbol, "quarterly", 10), p.getEarnings(c.symbol), p.getMetrics(c.symbol), p.getEstimates(c.symbol)]);
      datasets.push(ds({ symbol: c.symbol, sector: c.sector, candles: cand, statements: st, quarterly: q, earnings: earn, metrics: m, forwardRevenueCagr: forwardGrowth(st, est).revenueCagr }));
    }
    const scan = scanOpportunities(datasets, await p.getMarketNews(), fixed);
    const kinds = new Set(scan.opportunities.map((o) => o.kind));
    expect([...kinds].sort()).toEqual(["earnings", "fundamental", "geopolitical", "technical"]);
    expect(scan.opportunities.find((o) => o.id.startsWith("breakout-X-CHIP"))).toBeTruthy();
    expect(scan.opportunities.find((o) => o.id.startsWith("dbl-bottom-X-DEF"))).toBeTruthy();
    expect(scan.opportunities.every((o) => o.isDemo)).toBe(true);
  });
});

describe("demo provider", () => {
  const p = new DemoProvider(() => new Date("2026-12-18T20:00:00Z"));
  it("never serves real tickers", async () => {
    expect(await p.getQuote("AAPL")).toBeNull();
    expect(await p.search("apple")).toEqual([]);
  });
  it("labels everything as demo", async () => {
    const q = await p.getQuote("X-CHIP");
    expect(q?.meta.isDemo).toBe(true);
    const n = await p.getMarketNews();
    expect(n.every((x) => x.headline.startsWith("תרחיש לדוגמה:") && x.meta.isDemo && x.url === null)).toBe(true);
  });
  it("leaves intentionally missing data missing", async () => {
    expect(await p.getEstimates("X-MINE")).toEqual([]);
    expect(await p.getConsensus("X-MINE")).toBeNull();
  });
});
