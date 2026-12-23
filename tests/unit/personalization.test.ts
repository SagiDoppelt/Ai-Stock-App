/**
 * Personalization engine: ranking, learning from feedback, topic discovery,
 * content classification and de-duplication. Pure functions, no network.
 */
import { describe, expect, it } from "vitest";
import { applyDeltas, feedbackDeltas, learnedWeight, toLearnedWeights, type PreferenceCounter } from "@/lib/personalization/learning";
import { DEFAULT_RANKING_CONFIG, rankFeed, scoreItem, type UserSignals } from "@/lib/personalization/ranking";
import { suggestCompanies, suggestTopics } from "@/lib/personalization/discovery";
import { TOPICS, TOPIC_BY_ID, detectTopics, legacyInterestToTopic, topicsForSymbol, topicsFromText } from "@/lib/personalization/topics";
import { canonicalUrl, dedupeContent, earningsEvent, fromFiling, fromNews, priceMoveEvent, titleSimilarity, type ContentItem } from "@/lib/content/model";
import type { NewsItem, Quote } from "@/lib/types/market";

const NOW = new Date("2026-12-20T12:00:00Z");
const meta = { source: "test", freshness: "delayed" as const, asOf: NOW.toISOString(), isDemo: false };

function item(id: string, over: Partial<ContentItem> = {}): ContentItem {
  return {
    id,
    kind: "news",
    title: `title ${id}`,
    summary: "",
    source: "Reuters",
    url: `https://example.com/${id}`,
    publishedAt: new Date(NOW.getTime() - 6 * 3600000).toISOString(),
    symbols: [],
    topics: [],
    category: "company",
    importance: 0.5,
    reliability: "reported",
    isDemo: false,
    evidence: [],
    dedupeKey: `k:${id}`,
    ...over,
  };
}

const empty: UserSignals = { interestTopics: [], customInterests: [], holdings: [], holdingTopics: [], learned: { topic: {}, symbol: {} }, feedback: {} };

describe("topic model", () => {
  it("every relationship points to an existing topic and topics are unique", () => {
    expect(new Set(TOPICS.map((t) => t.id)).size).toBe(TOPICS.length);
    for (const t of TOPICS) for (const r of t.related) expect(TOPIC_BY_ID[r.id], `${t.id} -> ${r.id}`).toBeDefined();
  });

  it("detects topics in English and Hebrew text", () => {
    expect(detectTopics("Nvidia unveils new AI chips for data centers")).toEqual(expect.arrayContaining(["ai", "semiconductors", "data_centers"]));
    expect(detectTopics("הביקוש לחשמל ממרכזי נתונים עולה")).toEqual(expect.arrayContaining(["data_centers", "power_infrastructure"]));
    expect(detectTopics("מתקפת כופר על רשת בתי חולים")).toContain("cybersecurity");
  });

  it("maps companies to topics, with a sector fallback", () => {
    expect(topicsForSymbol("nvda")).toEqual(["semiconductors", "ai", "data_centers"]);
    expect(topicsForSymbol("ZZZZ", "Energy")).toEqual(["energy"]);
    expect(topicsForSymbol("ZZZZ", null)).toEqual([]);
  });

  it("maps legacy interest strings and free text to topics", () => {
    expect(legacyInterestToTopic("AI")).toBe("ai");
    expect(legacyInterestToTopic("Semiconductors")).toBe("semiconductors");
    expect(topicsFromText("אני מתעניין בשבבים ובאנרגיה ירוקה וגם בבנקים")).toEqual(expect.arrayContaining(["semiconductors", "banks"]));
  });
});

describe("learning from feedback", () => {
  it("one negative vote does not wipe out a topic", () => {
    expect(learnedWeight(0, 1)).toBeCloseTo(-0.25);
    expect(learnedWeight(3, 0)).toBeCloseTo(0.5);
    expect(learnedWeight(5, 1)).toBeGreaterThan(0.4);
  });

  it("changing and undoing a vote leaves counters equal to the current votes", () => {
    let c: PreferenceCounter[] = [];
    c = applyDeltas(c, feedbackDeltas(null, "yes", ["ai"], ["NVDA"]));
    expect(c).toEqual(expect.arrayContaining([{ keyType: "topic", key: "ai", positive: 1, negative: 0 }]));
    c = applyDeltas(c, feedbackDeltas("yes", "no", ["ai"], ["NVDA"]));
    expect(c.find((x) => x.key === "ai")).toMatchObject({ positive: 0, negative: 1 });
    c = applyDeltas(c, feedbackDeltas("no", null, ["ai"], ["NVDA"]));
    expect(c).toHaveLength(0);
  });

  it("skip records nothing", () => {
    expect(feedbackDeltas(null, "skip", ["ai"], [])).toEqual([]);
  });

  it("converts counters into weights per key type", () => {
    const w = toLearnedWeights([
      { keyType: "topic", key: "ai", positive: 2, negative: 0 },
      { keyType: "symbol", key: "XOM", positive: 0, negative: 1 },
    ]);
    expect(w.topic.ai).toBeCloseTo(0.4);
    expect(w.symbol.XOM).toBeCloseTo(-0.25);
  });
});

describe("ranking", () => {
  it("works with no history at all (cold start) by importance and recency", () => {
    const old = item("old", { importance: 0.9, publishedAt: new Date(NOW.getTime() - 20 * 86400000).toISOString() });
    const fresh = item("fresh", { importance: 0.7 });
    const low = item("low", { importance: 0.2 });
    const { feed } = rankFeed([low, old, fresh], empty, DEFAULT_RANKING_CONFIG, NOW);
    // Recent items lead; a 20-day-old item ranks last even though it was important.
    expect(feed.map((r) => r.item.id)).toEqual(["fresh", "low", "old"]);
    expect(feed.every((r) => r.reasons.length > 0)).toBe(true);
  });

  it("ranks explicit interests and holdings above unrelated content and explains why", () => {
    const s: UserSignals = { ...empty, interestTopics: ["ai"], holdings: ["NVDA"], holdingTopics: ["semiconductors", "ai", "data_centers"] };
    const ai = item("ai", { topics: ["ai"] });
    const nvda = item("nvda", { symbols: ["NVDA"], topics: ["semiconductors"], importance: 0.5 });
    const oil = item("oil", { topics: ["energy"] });
    const { feed } = rankFeed([oil, ai, nvda], s, DEFAULT_RANKING_CONFIG, NOW);
    expect(feed.at(-1)!.item.id).toBe("oil");
    const n = feed.find((r) => r.item.id === "nvda")!;
    expect(n.reasons.join(" ")).toContain("NVDA");
    expect(feed.find((r) => r.item.id === "ai")!.reasons.join(" ")).toContain("בינה מלאכותית");
  });

  it("puts material news about holdings in 'important updates', not twice", () => {
    const s: UserSignals = { ...empty, holdings: ["NVDA"], holdingTopics: ["semiconductors"] };
    const filing = item("f", { kind: "filing", symbols: ["NVDA"], importance: 0.9, topics: ["semiconductors"] });
    const { important, feed } = rankFeed([filing, item("x")], s, DEFAULT_RANKING_CONFIG, NOW);
    expect(important.map((r) => r.item.id)).toEqual(["f"]);
    expect(feed.some((r) => r.item.id === "f")).toBe(false);
  });

  it("feedback changes the order of later items", () => {
    const a = item("a", { topics: ["cloud"] });
    const b = item("b", { topics: ["energy"] });
    const before = rankFeed([a, b], empty, DEFAULT_RANKING_CONFIG, NOW).feed.map((r) => r.item.id);
    expect(before).toHaveLength(2);
    const learned = toLearnedWeights([
      { keyType: "topic", key: "energy", positive: 1, negative: 0 },
      { keyType: "topic", key: "cloud", positive: 0, negative: 1 },
    ]);
    const after = rankFeed([a, b], { ...empty, learned }, DEFAULT_RANKING_CONFIG, NOW).feed;
    expect(after[0].item.id).toBe("b");
    expect(after[1].reasons.join(" ")).toContain("כלא רלוונטיים");
  });

  it("hides items voted 'no' or 'skip', keeps 'yes' items with their vote", () => {
    const s: UserSignals = { ...empty, feedback: { a: "no", b: "skip", c: "yes" } };
    const { feed } = rankFeed([item("a"), item("b"), item("c")], s, DEFAULT_RANKING_CONFIG, NOW);
    expect(feed.map((r) => [r.item.id, r.vote])).toEqual([["c", "yes"]]);
  });

  it("removes duplicates by id and dedupe key", () => {
    const { feed } = rankFeed([item("a"), item("a"), item("b", { dedupeKey: "k:a" })], empty, DEFAULT_RANKING_CONFIG, NOW);
    expect(feed).toHaveLength(1);
  });

  it("reserves feed positions for discovery content adjacent to the user's interests", () => {
    const s: UserSignals = { ...empty, interestTopics: ["ai"] };
    const personal = Array.from({ length: 8 }, (_, i) => item(`p${i}`, { topics: ["ai"] }));
    const disc = item("dc", { topics: ["data_centers"], importance: 0.3 });
    const { feed } = rankFeed([...personal, disc], s, { ...DEFAULT_RANKING_CONFIG, discoveryShare: 0.2 }, NOW);
    const idx = feed.findIndex((r) => r.item.id === "dc");
    expect(idx).toBe(4);
    expect(feed[idx].slot).toBe("discovery");
    expect(feed[idx].reasons[0]).toContain("גילוי");
  });

  it("weights are configurable", () => {
    const s: UserSignals = { ...empty, interestTopics: ["ai"] };
    const it1 = item("x", { topics: ["ai"] });
    const a = scoreItem(it1, s, DEFAULT_RANKING_CONFIG, NOW).score;
    const b = scoreItem(it1, s, { ...DEFAULT_RANKING_CONFIG, weights: { interests: 0, portfolio: 0, feedback: 0, importanceRecency: 1 } }, NOW).score;
    expect(a).not.toBeCloseTo(b);
  });
});

describe("topic discovery", () => {
  it("suggests adjacent topics with an explanation, never ones already followed or dismissed", () => {
    const s: UserSignals = { ...empty, interestTopics: ["ai", "semiconductors"] };
    const sug = suggestTopics(s, ["cloud"]);
    const ids = sug.map((x) => x.topicId);
    expect(ids).toContain("data_centers");
    expect(ids).not.toContain("ai");
    expect(ids).not.toContain("cloud");
    expect(sug.find((x) => x.topicId === "data_centers")!.score).toBe(2); // linked from both interests
    expect(sug[0].reason.length).toBeGreaterThan(10);
  });

  it("does not suggest a topic the user keeps rejecting", () => {
    const s: UserSignals = { ...empty, interestTopics: ["ai"], learned: { topic: { data_centers: -0.5 }, symbol: {} } };
    expect(suggestTopics(s, []).map((x) => x.topicId)).not.toContain("data_centers");
  });

  it("suggests companies in followed topics that are not held", () => {
    const s: UserSignals = { ...empty, interestTopics: ["semiconductors"], holdings: ["NVDA"] };
    const c = suggestCompanies(s, { demo: false });
    expect(c.map((x) => x.symbol)).not.toContain("NVDA");
    expect(c.length).toBeGreaterThan(0);
    expect(suggestCompanies(s, { demo: true }).every((x) => x.symbol.startsWith("X-"))).toBe(true);
  });
});

describe("content pipeline", () => {
  const news = (over: Partial<NewsItem>): NewsItem => ({
    id: "1",
    headline: "Nvidia beats estimates on data center demand",
    summary: "",
    source: "Reuters",
    url: "https://www.reuters.com/a?utm_source=x",
    publishedAt: NOW.toISOString(),
    relatedSymbols: ["NVDA"],
    category: "earnings",
    sectors: [],
    reliability: "reported",
    meta,
    ...over,
  });

  it("normalises news with topics from text and companies", () => {
    const c = fromNews(news({}));
    expect(c.topics).toEqual(expect.arrayContaining(["semiconductors", "ai", "data_centers"]));
    expect(c.importance).toBeGreaterThan(0.6);
  });

  it("canonicalises URLs and removes tracking parameters", () => {
    expect(canonicalUrl("https://www.reuters.com/a/?utm_source=x#top")).toBe("reuters.com/a");
  });

  it("removes duplicates by URL and by near-identical titles, merging symbols", () => {
    const a = fromNews(news({ id: "1" }));
    const b = fromNews(news({ id: "2", url: "https://reuters.com/a", relatedSymbols: ["AMD"] }));
    const c = fromNews(news({ id: "3", url: "https://other.com/x", headline: "Nvidia beats estimates on data center demand!" }));
    const d = fromNews(news({ id: "4", url: "https://other.com/y", headline: "Oil prices fall" }));
    const out = dedupeContent([a, b, c, d]);
    expect(out).toHaveLength(2);
    expect(out.find((x) => x.title.startsWith("Nvidia"))!.symbols).toEqual(expect.arrayContaining(["NVDA", "AMD"]));
    expect(titleSimilarity("Alpha beta gamma", "alpha beta gamma")).toBe(1);
  });

  it("creates price-move events only above the threshold, with evidence", () => {
    const q = (changePercent: number): Quote => ({ symbol: "NVDA", price: 100, change: changePercent, changePercent, previousClose: 95, open: null, high: null, low: null, volume: null, meta });
    expect(priceMoveEvent(q(2))).toBeNull();
    const e = priceMoveEvent(q(-7.5))!;
    expect(e.title).toContain("ירדה");
    expect(e.evidence[0].value).toBe("-7.50%");
  });

  it("creates earnings events only for recent reports with actual results", () => {
    const base = { symbol: "NVDA", epsEstimate: 1, revenueActual: null, revenueEstimate: null, hour: null } as const;
    expect(earningsEvent({ ...base, date: "2026-12-18", epsActual: null }, { isDemo: false, source: "finnhub", now: NOW })).toBeNull();
    expect(earningsEvent({ ...base, date: "2026-10-01", epsActual: 1.2 }, { isDemo: false, source: "finnhub", now: NOW })).toBeNull();
    expect(earningsEvent({ ...base, date: "2026-12-18", epsActual: 1.2 }, { isDemo: false, source: "finnhub", now: NOW })!.summary).toContain("מעל לתחזית");
  });

  it("turns SEC filings into official items with a link to the original", () => {
    const f = fromFiling("nvda", { form: "10-Q", filedAt: "2026-11-20", url: "https://www.sec.gov/x.htm", description: null });
    expect(f).toMatchObject({ kind: "filing", reliability: "official_filing", symbols: ["NVDA"], url: "https://www.sec.gov/x.htm" });
    expect(f.importance).toBeGreaterThanOrEqual(0.85);
  });
});
