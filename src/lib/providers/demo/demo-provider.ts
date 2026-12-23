/**
 * Demo provider: implements every provider interface with synthetic,
 * clearly-labelled sample data. Used when no API keys are configured or
 * DATA_MODE=demo. Real tickers are NOT served in demo mode.
 */
import type {
  AnalystConsensus,
  AnalystEstimate,
  Candle,
  CompanyProfile,
  DataMeta,
  EarningsEvent,
  Filing,
  FinancialStatements,
  IndexQuote,
  KeyMetrics,
  NewsItem,
  PeriodType,
  Quote,
  SegmentData,
  SymbolSearchResult,
} from "@/lib/types/market";
import type { FilingsProvider, FundamentalsProvider, MarketDataProvider, NewsProvider } from "../types";
import { DEMO_COMPANIES, DEMO_INDICES, findDemoCompany, type DemoCompany } from "./universe";
import { generateCandles, generateIndexSeries, hashString, prng } from "./generator";
import { addDays, nyParts } from "@/lib/market/calendar";
import { classifyCategory, classifyReliability, detectSectors } from "@/lib/news/classify";

export const DEMO_SOURCE = "demo";

function meta(asOf: string | null): DataMeta {
  return { source: DEMO_SOURCE, freshness: "demo", asOf, isDemo: true };
}

export function demoToday(now = new Date()): string {
  return nyParts(now).date;
}

const candleCache = new Map<string, Candle[]>();
function candlesFor(c: DemoCompany, today: string): Candle[] {
  const key = `${c.symbol}:${today}`;
  let v = candleCache.get(key);
  if (!v) {
    v = generateCandles(c, today, 300);
    candleCache.set(key, v);
    if (candleCache.size > 200) candleCache.delete(candleCache.keys().next().value as string);
  }
  return v;
}

function quoteFromCandles(symbol: string, candles: Candle[]): Quote {
  const lastC = candles.at(-1)!;
  const prev = candles.at(-2) ?? lastC;
  return {
    symbol,
    price: lastC.close,
    change: round(lastC.close - prev.close),
    changePercent: ((lastC.close - prev.close) / prev.close) * 100,
    previousClose: prev.close,
    open: lastC.open,
    high: lastC.high,
    low: lastC.low,
    volume: lastC.volume,
    meta: meta(`${lastC.date}T21:00:00Z`),
  };
}

export class DemoProvider implements MarketDataProvider, FundamentalsProvider, NewsProvider, FilingsProvider {
  readonly id = DEMO_SOURCE;
  constructor(private readonly now: () => Date = () => new Date()) {}

  private today() {
    return demoToday(this.now());
  }

  // ---------------------------------------------------------- market data
  async getQuote(symbol: string): Promise<Quote | null> {
    const c = findDemoCompany(symbol);
    if (!c) return null;
    return quoteFromCandles(c.symbol, candlesFor(c, this.today()));
  }

  async getQuotes(symbols: string[]) {
    const out: Record<string, Quote | null> = {};
    for (const s of symbols) out[s.toUpperCase()] = await this.getQuote(s);
    return out;
  }

  async getIndices(): Promise<IndexQuote[]> {
    const today = this.today();
    return DEMO_INDICES.map((ix) => {
      const series = generateIndexSeries(ix.symbol, ix.start, ix.drift, today, 60);
      const q = quoteFromCandles(ix.symbol, series);
      return { ...q, volume: null, name: `${ix.name} (דמו)`, sparkline: series.slice(-30).map((c) => c.close) };
    });
  }

  async getCandles(symbol: string, days: number): Promise<Candle[]> {
    const c = findDemoCompany(symbol);
    if (!c) return [];
    const all = candlesFor(c, this.today());
    const from = addDays(this.today(), -days);
    return all.filter((x) => x.date >= from);
  }

  async historyInPlan(): Promise<boolean> {
    return true;
  }

  async getProfile(symbol: string): Promise<CompanyProfile | null> {
    const c = findDemoCompany(symbol);
    if (!c) return null;
    const q = await this.getQuote(symbol);
    return {
      symbol: c.symbol,
      name: c.name,
      sector: c.sector,
      industry: c.industry,
      exchange: "DEMO",
      marketCap: q ? q.price * c.sharesOutM * 1e6 : null,
      description: c.description,
      website: null,
      cik: null,
      meta: meta(null),
    };
  }

  async search(query: string): Promise<SymbolSearchResult[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return DEMO_COMPANIES.filter((c) => c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)).map((c) => ({
      symbol: c.symbol,
      name: c.name,
      exchange: "DEMO",
      type: "חברת דמו",
    }));
  }

  // ---------------------------------------------------------- fundamentals
  private fiscalYears() {
    const year = Number(this.today().slice(0, 4));
    return [year - 5, year - 4, year - 3, year - 2, year - 1];
  }

  async getStatements(symbol: string, period: PeriodType, limit: number): Promise<FinancialStatements | null> {
    const c = findDemoCompany(symbol);
    if (!c) return null;
    const rand = prng(hashString(`${c.symbol}:fin`));
    const shares = c.sharesOutM * 1e6;
    if (period === "annual") {
      const years = this.fiscalYears().slice(-limit);
      const income = years.map((y, i) => {
        const revenue = c.revenue0 * Math.pow(1 + c.revenueGrowth, i) * (1 + 0.02 * (rand() - 0.5));
        const netIncome = revenue * (c.netMargin + 0.01 * (rand() - 0.5));
        return {
          period: `FY${y}`,
          date: `${y}-12-31`,
          revenue,
          grossProfit: revenue * Math.min(0.85, c.opMargin + 0.25),
          operatingIncome: revenue * c.opMargin,
          netIncome,
          eps: netIncome / shares,
        };
      });
      const balance = income.map((r) => {
        const equity = (r.revenue as number) * 0.6;
        return {
          period: r.period,
          date: r.date,
          totalAssets: equity * (1 + c.debtToEquity) * 1.3,
          totalLiabilities: equity * (c.debtToEquity + 0.3),
          totalEquity: equity,
          totalDebt: equity * c.debtToEquity,
          cash: (r.revenue as number) * 0.15,
        };
      });
      const cashFlow = income.map((r) => {
        const ocf = (r.netIncome as number) * 1.2;
        const capex = -(r.revenue as number) * 0.06;
        return { period: r.period, date: r.date, operatingCashFlow: ocf, capitalExpenditure: capex, freeCashFlow: ocf + capex };
      });
      return { symbol: c.symbol, periodType: "annual", income, balance, cashFlow, meta: meta(null) };
    }
    // Quarterly: 10 quarters ending last completed quarter; YoY growth steps up in the latest quarter by `acceleration`.
    const today = this.today();
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    let qy = y;
    let qq = Math.floor((m - 1) / 3); // last completed quarter index 0..3 (0 => Q4 of prior year)
    if (qq === 0) {
      qq = 4;
      qy = y - 1;
    }
    const quarters: { y: number; q: number }[] = [];
    for (let i = 0; i < Math.min(limit, 10); i++) {
      quarters.unshift({ y: qy, q: qq });
      qq--;
      if (qq === 0) {
        qq = 4;
        qy--;
      }
    }
    const baseQ = c.revenue0 * Math.pow(1 + c.revenueGrowth, 3) / 4;
    const qGrowth = Math.pow(1 + c.revenueGrowth, 0.25) - 1;
    const income = quarters.map((qt, i) => {
      const isLatest = i === quarters.length - 1;
      let revenue = baseQ * Math.pow(1 + qGrowth, i);
      if (isLatest) {
        const fourAgo = baseQ * Math.pow(1 + qGrowth, i - 4);
        revenue = fourAgo * (1 + c.revenueGrowth + c.acceleration);
      }
      const opM = c.opMargin + (i >= quarters.length - 4 ? Math.max(0, c.acceleration) * 0.5 : 0);
      const netIncome = revenue * c.netMargin;
      const endMonth = String(qt.q * 3).padStart(2, "0");
      return {
        period: `${qt.y}-Q${qt.q}`,
        date: `${qt.y}-${endMonth}-${qt.q === 1 || qt.q === 4 ? "31" : "30"}`,
        revenue,
        grossProfit: revenue * Math.min(0.85, opM + 0.25),
        operatingIncome: revenue * opM,
        netIncome,
        eps: netIncome / shares,
      };
    });
    return { symbol: c.symbol, periodType: "quarterly", income, balance: [], cashFlow: [], meta: meta(null) };
  }

  async getEstimates(symbol: string): Promise<AnalystEstimate[]> {
    const c = findDemoCompany(symbol);
    if (!c || c.estimateYears === 0) return [];
    const st = await this.getStatements(symbol, "annual", 5);
    const lastI = st!.income.at(-1)!;
    const baseYear = Number(lastI.date.slice(0, 4));
    return Array.from({ length: c.estimateYears }, (_, k) => ({
      fiscalYear: baseYear + k + 1,
      revenueAvg: (lastI.revenue as number) * Math.pow(1 + c.forwardRevenueGrowth, k + 1),
      epsAvg: (lastI.eps as number) * Math.pow(1 + c.forwardRevenueGrowth * 1.15, k + 1),
      numberOfAnalysts: c.analyst ? c.analyst.reduce((a, b) => a + b, 0) : null,
    }));
  }

  async getMetrics(symbol: string): Promise<KeyMetrics | null> {
    const c = findDemoCompany(symbol);
    if (!c) return null;
    const q = await this.getQuote(symbol);
    const est = await this.getEstimates(symbol);
    const st = await this.getStatements(symbol, "annual", 5);
    const inc = st!.income;
    const ttmEps = inc.at(-1)!.eps as number;
    const prevEps = inc.at(-2)!.eps as number;
    return {
      symbol: c.symbol,
      forwardPE: est[0]?.epsAvg && q ? q.price / est[0].epsAvg : null,
      trailingPE: q ? q.price / ttmEps : null,
      debtToEquity: c.debtToEquity,
      operatingMargin: c.opMargin,
      revenueGrowthTTM: (inc.at(-1)!.revenue as number) / (inc.at(-2)!.revenue as number) - 1,
      epsGrowthTTM: ttmEps / prevEps - 1,
      dividendYield: null,
      beta: null,
      meta: meta(null),
    };
  }

  async getConsensus(symbol: string): Promise<AnalystConsensus | null> {
    const c = findDemoCompany(symbol);
    if (!c || !c.analyst) return null;
    const q = await this.getQuote(symbol);
    const [strongBuy, buy, hold, sell, strongSell] = c.analyst;
    return {
      symbol: c.symbol,
      strongBuy,
      buy,
      hold,
      sell,
      strongSell,
      targetMean: q ? round(q.price * 1.12) : null,
      targetHigh: q ? round(q.price * 1.35) : null,
      targetLow: q ? round(q.price * 0.85) : null,
      attribution: "מספרי אנליסטים סינתטיים לדמו (לא אנליסטים אמיתיים)",
      meta: meta(null),
    };
  }

  async getSegments(symbol: string): Promise<SegmentData | null> {
    const c = findDemoCompany(symbol);
    if (!c) return null;
    const st = await this.getStatements(symbol, "annual", 5);
    const shares: [string, number, number][] = [
      [`${c.industry}: מוצרי הליבה`, 0.62, c.revenueGrowth * 1.25],
      [`${c.industry}: שירותים`, 0.28, c.revenueGrowth * 0.6],
      ["אחר", 0.1, 0.01],
    ];
    const segments = shares.map(([segment, share, g]) => ({
      segment,
      values: st!.income.map((r, i) => ({
        period: r.period,
        revenue: (st!.income[0].revenue as number) * share * Math.pow(1 + g, i),
      })),
    }));
    return { symbol: c.symbol, segments, sourceUrl: null, meta: meta(null) };
  }

  async getEarnings(symbol: string): Promise<EarningsEvent[]> {
    const c = findDemoCompany(symbol);
    if (!c) return [];
    const q = await this.getStatements(symbol, "quarterly", 4);
    const today = this.today();
    return q!.income.map((r, i, arr) => {
      const isLatest = i === arr.length - 1;
      const surprise = isLatest ? (c.lastSurprise ?? 0) : 0.02;
      const actual = r.eps as number;
      const reportDate = isLatest ? addDays(today, -(20 + (hashString(c.symbol) % 15))) : addDays(r.date, 28);
      return {
        symbol: c.symbol,
        date: reportDate,
        epsActual: c.lastSurprise == null && isLatest ? null : actual,
        epsEstimate: c.lastSurprise == null && isLatest ? null : actual / (1 + surprise),
        revenueActual: r.revenue,
        revenueEstimate: (r.revenue as number) / (1 + surprise / 3),
        hour: "amc" as const,
      };
    });
  }

  async getEarningsCalendar(from: string, to: string): Promise<EarningsEvent[]> {
    // Upcoming demo reports: spread a few companies over the window.
    const out: EarningsEvent[] = [];
    DEMO_COMPANIES.slice(0, 6).forEach((c, i) => {
      const date = addDays(this.today(), 1 + i * 2);
      if (date >= from && date <= to)
        out.push({ symbol: c.symbol, date, epsActual: null, epsEstimate: null, revenueActual: null, revenueEstimate: null, hour: i % 2 ? "bmo" : "amc" });
    });
    return out;
  }

  // ---------------------------------------------------------- news
  async getMarketNews(): Promise<NewsItem[]> {
    const today = this.today();
    return DEMO_NEWS.map((n, i) => {
      const text = `${n.headline} ${n.summary}`;
      return {
        id: `demo-news-${i}`,
        headline: `תרחיש לדוגמה: ${n.headlineHe}`,
        summary: n.summaryHe,
        source: "נתוני דמו (בדיוני)",
        url: null,
        publishedAt: `${addDays(today, -n.daysAgo)}T${String(12 + (i % 8)).padStart(2, "0")}:00:00Z`,
        relatedSymbols: n.symbols,
        category: classifyCategory(text),
        sectors: detectSectors(text),
        reliability: classifyReliability(text, n.source ?? "news"),
        meta: meta(null),
      };
    });
  }

  async getCompanyNews(symbol: string): Promise<NewsItem[]> {
    const all = await this.getMarketNews();
    return all.filter((n) => n.relatedSymbols.includes(symbol.toUpperCase()));
  }

  async getFilings(): Promise<Filing[]> {
    return [];
  }
}

/** Fictional news scenarios used to exercise the news and opportunity engines. */
/** English text drives classification (same rules as live news); Hebrew text is what users see. */
const DEMO_NEWS: { headline: string; summary: string; headlineHe: string; summaryHe: string; daysAgo: number; symbols: string[]; source?: string }[] = [
  {
    headline: "Missile strikes near Red Sea shipping lanes escalate Middle East tension",
    summary: "Fictional scenario: attacks on tankers raise concerns about oil supply routes; crude futures jump.",
    headlineHe: "תקיפות טילים ליד נתיבי השיט בים האדום מסלימות את המתיחות במזרח התיכון",
    summaryHe: "תרחיש בדיוני: תקיפות על מכליות מעוררות חשש לנתיבי אספקת הנפט, והחוזים על נפט גולמי מזנקים.",
    daysAgo: 18,
    symbols: ["X-OIL", "X-AIR"],
  },
  {
    headline: "Iran conflict escalation pushes Brent crude higher for a third week",
    summary: "Fictional scenario: traders price a larger supply risk premium; airlines warn about fuel costs.",
    headlineHe: "הסלמה בעימות עם איראן מעלה את מחיר נפט ברנט לשבוע השלישי ברציפות",
    summaryHe: "תרחיש בדיוני: הסוחרים מתמחרים פרמיית סיכון גבוהה יותר לאספקה, וחברות התעופה מזהירות מעלויות הדלק.",
    daysAgo: 6,
    symbols: ["X-OIL", "X-AIR"],
  },
  {
    headline: "NATO members agree to raise defense spending targets",
    summary: "Fictional scenario: allies commit to higher military budgets over the next five years, expanding procurement.",
    headlineHe: "מדינות נאט״ו מסכימות להעלות את יעדי הוצאות הביטחון",
    summaryHe: "תרחיש בדיוני: בעלות הברית מתחייבות להגדיל את התקציבים הצבאיים בחמש השנים הקרובות ולהרחיב את הרכש הביטחוני.",
    daysAgo: 12,
    symbols: ["X-DEF", "X-AERO"],
  },
  {
    headline: "Washington reportedly weighs new chip export controls on advanced AI accelerators",
    summary: "Fictional scenario: people familiar say restrictions could expand to more GPU models; nothing has been announced.",
    headlineHe: "לפי דיווחים, וושינגטון שוקלת מגבלות יצוא חדשות על מאיצי AI מתקדמים",
    summaryHe: "תרחיש בדיוני: גורמים המעורים בפרטים אומרים שההגבלות על שבבים עשויות לחול על דגמי GPU נוספים. דבר לא הוכרז רשמית.",
    daysAgo: 3,
    symbols: ["X-CHIP"],
  },
  {
    headline: "Demo Chip Corp quarterly results beat estimates as data center revenue surges",
    summary: "Fictional scenario: EPS beat consensus and the company raised guidance on AI demand.",
    headlineHe: "הדוח הרבעוני של Demo Chip Corp עקף את התחזיות בזכות זינוק בהכנסות ממרכזי נתונים",
    summaryHe: "תרחיש בדיוני: הרווח למניה עקף את הקונצנזוס והחברה העלתה את התחזית בזכות הביקוש ל-AI.",
    daysAgo: 22,
    symbols: ["X-CHIP"],
  },
  {
    headline: "Hyperscalers lift AI capex plans, data center power demand climbs",
    summary: "Fictional scenario: cloud providers raise AI infrastructure spending; utilities see higher electricity demand.",
    headlineHe: "ענקיות הענן מגדילות את ההשקעות ב-AI, והביקוש לחשמל במרכזי נתונים עולה",
    summaryHe: "תרחיש בדיוני: ספקיות הענן מגדילות את ההשקעות בתשתיות AI, וחברות החשמל רואות עלייה בביקוש.",
    daysAgo: 9,
    symbols: ["X-CHIP", "X-GRID", "X-AIML"],
  },
  {
    headline: "Federal Reserve signals rate cuts could begin next quarter",
    summary: "Fictional scenario: FOMC minutes point to a dovish shift as inflation cools.",
    headlineHe: "הפד מאותת שהורדת הריבית עשויה להתחיל ברבעון הבא",
    summaryHe: "תרחיש בדיוני: פרוטוקול הוועדה מצביע על שינוי יוני כשהאינפלציה מתמתנת.",
    daysAgo: 5,
    symbols: [],
  },
  {
    headline: "New tariffs announced on imported consumer goods",
    summary: "Fictional scenario: import duties on electronics and apparel raise costs for retailers.",
    headlineHe: "הוכרזו מכסים חדשים על מוצרי צריכה מיובאים",
    summaryHe: "תרחיש בדיוני: מכסי יבוא על מוצרי אלקטרוניקה והלבשה מייקרים את העלויות לקמעונאים.",
    daysAgo: 7,
    symbols: ["X-SHOP"],
  },
  {
    headline: "Demo Cloudworks in talks to acquire security startup for $4 billion",
    summary: "Fictional scenario: sources say the acquisition could be announced within weeks.",
    headlineHe: "Demo Cloudworks במגעים לרכישת סטארט-אפ סייבר תמורת 4 מיליארד דולר",
    summaryHe: "תרחיש בדיוני: לפי גורמים המעורים בפרטים, הרכישה עשויה להיות מוכרזת בתוך שבועות.",
    daysAgo: 2,
    symbols: ["X-SOFT"],
  },
  {
    headline: "Demo Neural Systems to be added to the S&P 500",
    summary: "Fictional scenario: index provider announces the addition effective before the next rebalance.",
    headlineHe: "Demo Neural Systems תצורף למדד S&P 500",
    summaryHe: "תרחיש בדיוני: ספקית המדד הודיעה על ההצטרפות, שתיכנס לתוקף לפני האיזון הבא.",
    daysAgo: 4,
    symbols: ["X-AIML"],
  },
  {
    headline: "Demo Retail Co misses estimates and cuts full-year outlook",
    summary: "Fictional scenario: earnings fell short as tariffs and weaker spending weighed on margins.",
    headlineHe: "Demo Retail Co החטיאה את התחזיות והורידה את התחזית השנתית",
    summaryHe: "תרחיש בדיוני: הרווחים היו נמוכים מהצפוי כי המכסים וההוצאה הצרכנית החלשה פגעו במרווחים.",
    daysAgo: 25,
    symbols: ["X-SHOP"],
  },
  {
    headline: "Demo Power & Light signs long-term electricity deal to supply new data centers",
    summary: "Fictional scenario: the utility will build new grid capacity as data center power demand rises.",
    headlineHe: "Demo Power & Light חתמה על הסכם ארוך טווח לאספקת חשמל למרכזי נתונים חדשים",
    summaryHe: "תרחיש בדיוני: חברת החשמל תבנה קיבולת חדשה ברשת החשמל בגלל הביקוש הגובר לחשמל ממרכזי נתונים.",
    daysAgo: 1,
    symbols: ["X-GRID"],
  },
  {
    headline: "Ransomware attack disrupts a major hospital network; cybersecurity spending expected to rise",
    summary: "Fictional scenario: a data breach at a hospital chain renews focus on cybersecurity budgets.",
    headlineHe: "מתקפת כופר שיבשה רשת בתי חולים גדולה, וההוצאה על סייבר צפויה לעלות",
    summaryHe: "תרחיש בדיוני: דליפת מידע ברשת בתי חולים מחזירה את תקציבי אבטחת המידע לראש סדר העדיפויות.",
    daysAgo: 2,
    symbols: ["X-SOFT"],
  },
  {
    headline: "Chip equipment orders climb as foundries expand wafer fab capacity",
    summary: "Fictional scenario: lithography and wafer fab equipment backlogs grow.",
    headlineHe: "ההזמנות של ציוד לייצור שבבים עולות כשמפעלי השבבים מרחיבים קיבולת",
    summaryHe: "תרחיש בדיוני: צבר ההזמנות של מכונות ליתוגרפיה וציוד למפעלי שבבים גדל.",
    daysAgo: 3,
    symbols: ["X-CHIP"],
  },
  {
    headline: "Demo National Bank reports higher net interest income",
    summary: "Fictional scenario: the bank's quarterly results benefited from higher interest rates.",
    headlineHe: "Demo National Bank מדווחת על עלייה בהכנסות מריבית",
    summaryHe: "תרחיש בדיוני: התוצאות הרבעוניות של הבנק נהנו מריבית גבוהה יותר.",
    daysAgo: 4,
    symbols: ["X-BANK"],
  },
  {
    headline: "Copper demand from power grid upgrades lifts mining stocks",
    summary: "Fictional scenario: grid and electricity investments increase demand for copper.",
    headlineHe: "הביקוש לנחושת משדרוג רשת החשמל מקפיץ את מניות הכרייה",
    summaryHe: "תרחיש בדיוני: השקעות ברשת החשמל מגדילות את הביקוש לנחושת.",
    daysAgo: 5,
    symbols: ["X-MINE"],
  },
];

function round(n: number) {
  return Math.round(n * 100) / 100;
}
