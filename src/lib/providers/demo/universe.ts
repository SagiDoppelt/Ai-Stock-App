/**
 * Demo universe: FICTIONAL companies used only in Demo Mode.
 * Tickers start with "X-" so they can never be confused with a real listing.
 * All prices, financials, estimates and news generated from this file are
 * synthetic and are labelled "Demo / Sample Data" everywhere in the UI.
 */

export type DemoShape = "breakout" | "double_bottom" | "pullback" | "breakdown" | "uptrend" | "downtrend" | "sideways" | "rally" | "selloff";

export interface DemoCompany {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  startPrice: number;
  shape: DemoShape;
  sharesOutM: number; // millions
  revenue0: number; // first-year annual revenue, USD
  revenueGrowth: number; // annual
  netMargin: number;
  opMargin: number;
  debtToEquity: number;
  /** Years of forward estimates available (0 = none) */
  estimateYears: number;
  forwardRevenueGrowth: number;
  /** Latest EPS surprise vs estimate (fraction), null = no recent report */
  lastSurprise: number | null;
  /** Quarterly YoY growth acceleration in the latest quarter (pp) */
  acceleration: number;
  analyst: [number, number, number, number, number] | null; // strongBuy, buy, hold, sell, strongSell
  description: string;
}

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    symbol: "X-CHIP", name: "Demo Chip Corp", sector: "Semiconductors", industry: "מאיצי AI", startPrice: 82, shape: "breakout",
    sharesOutM: 2400, revenue0: 18e9, revenueGrowth: 0.32, netMargin: 0.28, opMargin: 0.34, debtToEquity: 0.35,
    estimateYears: 5, forwardRevenueGrowth: 0.26, lastSurprise: 0.12, acceleration: 0.09, analyst: [18, 14, 5, 1, 0],
    description: "חברה בדיונית שמתכננת שבבי מאיצי AI ושבבי תקשורת (נתוני דמו).",
  },
  {
    symbol: "X-AIML", name: "Demo Neural Systems", sector: "AI", industry: "תוכנת AI", startPrice: 46, shape: "uptrend",
    sharesOutM: 900, revenue0: 3.1e9, revenueGrowth: 0.38, netMargin: 0.08, opMargin: 0.11, debtToEquity: 0.2,
    estimateYears: 4, forwardRevenueGrowth: 0.3, lastSurprise: 0.04, acceleration: 0.02, analyst: [9, 10, 8, 2, 1],
    description: "חברה בדיונית לפלטפורמות AI לארגונים (נתוני דמו).",
  },
  {
    symbol: "X-SOFT", name: "Demo Cloudworks", sector: "Technology", industry: "תוכנת ענן", startPrice: 210, shape: "sideways",
    sharesOutM: 650, revenue0: 22e9, revenueGrowth: 0.12, netMargin: 0.22, opMargin: 0.27, debtToEquity: 0.6,
    estimateYears: 5, forwardRevenueGrowth: 0.11, lastSurprise: 0.02, acceleration: -0.01, analyst: [8, 15, 12, 1, 0],
    description: "ספקית בדיונית של תשתיות ענן ותוכנות פרודוקטיביות (נתוני דמו).",
  },
  {
    symbol: "X-OIL", name: "Demo Petroleum Inc", sector: "Energy", industry: "נפט וגז משולב", startPrice: 64, shape: "rally",
    sharesOutM: 3100, revenue0: 120e9, revenueGrowth: 0.03, netMargin: 0.09, opMargin: 0.13, debtToEquity: 0.28,
    estimateYears: 3, forwardRevenueGrowth: 0.02, lastSurprise: 0.07, acceleration: 0.06, analyst: [6, 9, 14, 2, 0],
    description: "יצרנית נפט משולבת בדיונית (נתוני דמו).",
  },
  {
    symbol: "X-DEF", name: "Demo Defense Systems", sector: "Defense", industry: "תעופה וביטחון", startPrice: 310, shape: "double_bottom",
    sharesOutM: 240, revenue0: 64e9, revenueGrowth: 0.06, netMargin: 0.09, opMargin: 0.12, debtToEquity: 1.4,
    estimateYears: 3, forwardRevenueGrowth: 0.07, lastSurprise: 0.06, acceleration: 0.03, analyst: [5, 7, 11, 1, 0],
    description: "קבלנית בדיונית של טילים ואלקטרוניקה ביטחונית (נתוני דמו).",
  },
  {
    symbol: "X-AERO", name: "Demo Aerospace Group", sector: "Defense", industry: "תעופה וחלל", startPrice: 95, shape: "uptrend",
    sharesOutM: 1300, revenue0: 68e9, revenueGrowth: 0.08, netMargin: 0.07, opMargin: 0.1, debtToEquity: 0.75,
    estimateYears: 2, forwardRevenueGrowth: 0.09, lastSurprise: -0.02, acceleration: 0.0, analyst: [4, 8, 10, 2, 0],
    description: "חברה בדיונית למנועי מטוסים ותעופה ביטחונית (נתוני דמו).",
  },
  {
    symbol: "X-BANK", name: "Demo National Bank", sector: "Financials", industry: "בנקים", startPrice: 150, shape: "sideways",
    sharesOutM: 2900, revenue0: 150e9, revenueGrowth: 0.05, netMargin: 0.3, opMargin: 0.38, debtToEquity: 1.9,
    estimateYears: 3, forwardRevenueGrowth: 0.04, lastSurprise: -0.08, acceleration: -0.02, analyst: [5, 9, 12, 2, 1],
    description: "בנק אמריקאי מגוון בדיוני (נתוני דמו).",
  },
  {
    symbol: "X-BIO", name: "Demo Biolabs", sector: "Healthcare", industry: "תרופות", startPrice: 520, shape: "pullback",
    sharesOutM: 950, revenue0: 30e9, revenueGrowth: 0.22, netMargin: 0.25, opMargin: 0.33, debtToEquity: 0.9,
    estimateYears: 5, forwardRevenueGrowth: 0.21, lastSurprise: 0.09, acceleration: 0.04, analyst: [14, 10, 6, 0, 0],
    description: "חברת תרופות בדיונית עם קו מוצרים למחלות מטבוליות (נתוני דמו).",
  },
  {
    symbol: "X-RAIL", name: "Demo Heavy Industries", sector: "Industrials", industry: "מכונות", startPrice: 280, shape: "uptrend",
    sharesOutM: 490, revenue0: 61e9, revenueGrowth: 0.04, netMargin: 0.15, opMargin: 0.2, debtToEquity: 1.6,
    estimateYears: 3, forwardRevenueGrowth: 0.04, lastSurprise: 0.03, acceleration: 0.01, analyst: [4, 9, 12, 2, 0],
    description: "יצרנית בדיונית של ציוד בנייה וכרייה (נתוני דמו).",
  },
  {
    symbol: "X-AIR", name: "Demo Airlines", sector: "Transportation", industry: "חברות תעופה", startPrice: 48, shape: "selloff",
    sharesOutM: 640, revenue0: 55e9, revenueGrowth: 0.06, netMargin: 0.06, opMargin: 0.09, debtToEquity: 2.4,
    estimateYears: 2, forwardRevenueGrowth: 0.05, lastSurprise: -0.06, acceleration: -0.03, analyst: [3, 7, 10, 3, 1],
    description: "חברת תעופה אמריקאית בדיונית (נתוני דמו).",
  },
  {
    symbol: "X-SHOP", name: "Demo Retail Co", sector: "Consumer", industry: "קמעונאות", startPrice: 118, shape: "breakdown",
    sharesOutM: 460, revenue0: 105e9, revenueGrowth: 0.02, netMargin: 0.03, opMargin: 0.05, debtToEquity: 1.1,
    estimateYears: 2, forwardRevenueGrowth: 0.02, lastSurprise: -0.11, acceleration: -0.03, analyst: [2, 5, 15, 4, 1],
    description: "רשת קמעונאות בדיונית עם שרשרת אספקה שתלויה ביבוא (נתוני דמו).",
  },
  {
    symbol: "X-GRID", name: "Demo Power & Light", sector: "Utilities", industry: "חברות חשמל", startPrice: 72, shape: "uptrend",
    sharesOutM: 2000, revenue0: 28e9, revenueGrowth: 0.07, netMargin: 0.16, opMargin: 0.28, debtToEquity: 1.5,
    estimateYears: 4, forwardRevenueGrowth: 0.08, lastSurprise: 0.01, acceleration: 0.02, analyst: [5, 8, 9, 1, 0],
    description: "חברת חשמל מפוקחת בדיונית שמספקת חשמל לאזורי מרכזי נתונים (נתוני דמו).",
  },
  {
    symbol: "X-MINE", name: "Demo Metals & Mining", sector: "Materials", industry: "כריית נחושת", startPrice: 41, shape: "downtrend",
    sharesOutM: 1400, revenue0: 23e9, revenueGrowth: -0.02, netMargin: 0.1, opMargin: 0.18, debtToEquity: 0.45,
    estimateYears: 0, forwardRevenueGrowth: 0, lastSurprise: null, acceleration: 0, analyst: null,
    description: "חברת כריית נחושת בדיונית. הערכות וכיסוי אנליסטים חסרים בכוונה, כדי להדגים נתונים חלקיים (נתוני דמו).",
  },
];

export const DEMO_INDICES = [
  { symbol: "X-SPX", name: "S&P 500", start: 5600, drift: 0.0004 },
  { symbol: "X-IXIC", name: "Nasdaq Composite", start: 18200, drift: 0.0005 },
  { symbol: "X-DJI", name: "Dow Jones", start: 41500, drift: 0.0003 },
  { symbol: "X-RUT", name: "Russell 2000", start: 2150, drift: 0.0002 },
];

export function findDemoCompany(symbol: string): DemoCompany | undefined {
  return DEMO_COMPANIES.find((c) => c.symbol === symbol.toUpperCase());
}
