/**
 * Rules-based news classification: category, affected sectors and source
 * reliability. Keyword rules are deliberately simple and auditable; the AI
 * layer can add interpretation on top, but classification never depends on
 * an AI key.
 */
import type { NewsCategory, NewsReliability } from "@/lib/types/market";

export const SECTORS = [
  "Technology",
  "Semiconductors",
  "AI",
  "Energy",
  "Defense",
  "Financials",
  "Healthcare",
  "Industrials",
  "Consumer",
  "Materials",
  "Utilities",
  "Real Estate",
  "Communication",
  "Transportation",
] as const;
export type Sector = (typeof SECTORS)[number];

const CATEGORY_RULES: { category: NewsCategory; patterns: RegExp[] }[] = [
  {
    category: "geopolitics",
    patterns: [
      /\b(war|invasion|missile|airstrike|military|troops|sanction(s|ed)?|embargo|tariff(s)?|ceasefire|escalat\w*|nato|geopolitic\w*|export controls?|trade (war|deal|talks)|blockade|strait of hormuz|taiwan strait)\b/i,
      /(מלחמה|מלחמת|פלישה|טיל|תקיפה אווירית|צבא|כוחות|סנקציות|אמברגו|מכס|הפסקת אש|הסלמה|נאט״ו|גיאופוליט|מגבלות יצוא|מלחמת סחר|הסכם סחר|מצור|הורמוז|מצר טייוואן)/,
    ],
  },
  {
    category: "mergers_acquisitions",
    patterns: [/\b(acquir\w+|acquisition|merger|merge[sd]?|takeover|buyout|to buy .* for \$|deal valued|tender offer|spin-?off)\b/i, /(רכישה|רוכשת|ירכוש|תרכוש|מיזוג|השתלטות|עסקה בשווי|הצעת רכש|פיצול)/],
  },
  {
    category: "index_changes",
    patterns: [/\b(added to|removed from|join(s|ing)?|exit(s|ing)?) (the )?(s&p 500|s&p|nasdaq-100|nasdaq 100|dow jones|russell)\b/i, /\bindex (rebalanc\w+|reconstitution)\b/i, /(תצורף ל|תוסר מ|הצטרפות ל)(מדד)?/],
  },
  {
    category: "earnings",
    patterns: [/\b(earnings|quarterly results|q[1-4] results|eps|revenue (beat|miss)|guidance|beats estimates|misses estimates|outlook|profit warning)\b/i, /(דוח רבעוני|דוחות רבעוניים|תוצאות רבעון|רווח למניה|הכנסות|תחזית|עקפה את התחזיות|החטיאה את התחזיות|אזהרת רווח)/],
  },
  {
    category: "macro",
    patterns: [/\b(fed|federal reserve|fomc|interest rates?|rate (cut|hike)|inflation|cpi|ppi|pce|jobs report|payrolls|unemployment|gdp|recession|treasury yields?|ecb|bank of japan)\b/i, /(הפד|הבנק הפדרלי|ריבית|אינפלציה|מדד המחירים|דוח התעסוקה|אבטלה|תוצר|מיתון|תשואות האג״ח|הבנק המרכזי האירופי)/],
  },
];

const SECTOR_RULES: { sector: Sector; pattern: RegExp; he?: RegExp }[] = [
  { sector: "Semiconductors", pattern: /\b(chip(s|maker)?|semiconductor\w*|foundry|gpu(s)?|wafer|tsmc|lithography|hbm|memory chips?)\b/i, he: /(שבב|מוליכים למחצה|יצרנית שבבים|מעבדים גרפיים|GPU)/ },
  { sector: "AI", pattern: /\b(artificial intelligence|\bai\b|generative|large language model|llm|data cent(er|re)s?)\b/i, he: /(בינה מלאכותית|מודל שפה|מרכז(י)? נתונים|\bAI\b)/ },
  { sector: "Technology", pattern: /\b(software|cloud|tech(nology)?|cyber ?security|smartphone|internet)\b/i, he: /(תוכנה|ענן|טכנולוגי|סייבר|סמארטפון|אינטרנט)/ },
  { sector: "Energy", pattern: /\b(oil|crude|brent|wti|natural gas|lng|opec|refiner\w*|energy|pipeline|drilling)\b/i, he: /(נפט|גז טבעי|אופ״ק|אנרגיה|זיקוק|קידוח|צינור)/ },
  { sector: "Defense", pattern: /\b(defen[cs]e|military|weapons?|missile|munitions|aerospace|pentagon|nato|fighter jets?|drones?)\b/i, he: /(ביטחון|ביטחוני|צבא|נשק|טילים|תחמושת|תעופה וחלל|נאט״ו|מטוסי קרב|רחפנים)/ },
  { sector: "Financials", pattern: /\b(banks?|banking|lender|insurer|insurance|brokerage|credit|yields?|interest rates?)\b/i, he: /(בנק|בנקאות|מלווה|ביטוח|אשראי|תשואות|ריבית)/ },
  { sector: "Healthcare", pattern: /\b(drug(maker)?|pharma\w*|biotech|fda|vaccine|hospital|medical|clinical trial|healthcare)\b/i, he: /(תרופ|פארמה|ביוטק|FDA|חיסון|בית חולים|רפואי|ניסוי קליני|בריאות)/ },
  { sector: "Industrials", pattern: /\b(industrial|manufactur\w+|machinery|construction|infrastructure|rail|freight)\b/i, he: /(תעשי|ייצור|מכונות|בנייה|תשתיות|רכבת|מטענים)/ },
  { sector: "Consumer", pattern: /\b(retail\w*|consumer|e-?commerce|restaurants?|apparel|spending)\b/i, he: /(קמעונא|צרכנ|מסחר מקוון|מסעדות|הלבשה)/ },
  { sector: "Materials", pattern: /\b(copper|steel|aluminum|lithium|rare earths?|mining|gold|metals?)\b/i, he: /(נחושת|פלדה|אלומיניום|ליתיום|עפרות נדירות|כרייה|זהב|מתכות)/ },
  { sector: "Utilities", pattern: /\b(utilit(y|ies)|power grid|electricity)\b/i, he: /(חברות חשמל|רשת החשמל|חשמל)/ },
  { sector: "Transportation", pattern: /\b(airlines?|shipping|container rates|logistics|trucking)\b/i, he: /(חברות תעופה|חברות התעופה|ספנות|שיט|לוגיסטיקה|הובלה)/ },
  { sector: "Communication", pattern: /\b(telecom|media|streaming|advertising)\b/i, he: /(תקשורת|מדיה|סטרימינג|פרסום)/ },
];

const SPECULATIVE = /\b(reportedly|rumou?r\w*|sources say|people familiar|could|may|might|considering|in talks|weighs?|exploring|unconfirmed)\b/i;
const SPECULATIVE_HE = /(לפי דיווחים|על פי דיווחים|שמועה|שמועות|גורמים המעורים|עשוי|עשויה|ייתכן|שוקלת|שוקל|במגעים|בוחנת|לא מאושר)/;
const OFFICIAL_SOURCES = /\b(sec|edgar|press release|business wire|pr newswire|globenewswire|federal reserve|bls|bea)\b/i;

export function classifyCategory(text: string): NewsCategory {
  for (const rule of CATEGORY_RULES) if (rule.patterns.some((p) => p.test(text))) return rule.category;
  return "other";
}

export function detectSectors(text: string): Sector[] {
  return SECTOR_RULES.filter((r) => r.pattern.test(text) || (r.he?.test(text) ?? false)).map((r) => r.sector);
}

/**
 * official_filing: regulator/company primary source.
 * unverified: language indicating rumor or speculation.
 * reported: normal news reporting.
 */
export function classifyReliability(text: string, source: string): NewsReliability {
  if (OFFICIAL_SOURCES.test(source)) return "official_filing";
  if (SPECULATIVE.test(text) || SPECULATIVE_HE.test(text)) return "unverified";
  return "reported";
}

export const CATEGORY_LABELS: Record<NewsCategory, string> = {
  geopolitics: "גיאופוליטיקה",
  mergers_acquisitions: "מיזוגים ורכישות",
  index_changes: "שינויים במדדים",
  earnings: "דוחות רבעוניים",
  macro: "מאקרו",
  company: "חברה",
  other: "אחר",
};

export const RELIABILITY_LABELS: Record<NewsReliability, string> = {
  official_filing: "מקור רשמי",
  reported: "דווח בתקשורת",
  unverified: "לא מאומת / ספקולטיבי",
};

/** Hebrew display names for sector identifiers (identifiers stay English for matching). */
const SECTOR_LABELS: Record<string, string> = {
  Semiconductors: "שבבים",
  AI: "בינה מלאכותית",
  Technology: "טכנולוגיה",
  "Information Technology": "טכנולוגיית מידע",
  Energy: "אנרגיה",
  Defense: "ביטחון",
  "Aerospace & Defense": "תעופה וביטחון",
  Financials: "פיננסים",
  "Financial Services": "שירותים פיננסיים",
  Banking: "בנקאות",
  Healthcare: "בריאות",
  "Health Care": "בריאות",
  Pharmaceuticals: "תרופות",
  Biotechnology: "ביוטכנולוגיה",
  Industrials: "תעשייה",
  Machinery: "מכונות וציוד",
  Consumer: "צריכה",
  "Consumer Cyclical": "צריכה מחזורית",
  "Consumer Defensive": "צריכה בסיסית",
  Retail: "קמעונאות",
  Materials: "חומרי גלם",
  "Basic Materials": "חומרי גלם",
  Utilities: "תשתיות",
  Transportation: "תחבורה",
  Airlines: "תעופה",
  Communication: "תקשורת",
  "Communication Services": "שירותי תקשורת",
  Media: "מדיה",
  "Real Estate": "נדל״ן",
  Unknown: "לא ידוע",
};

/** Providers name industries differently ("Airlines"); themes use the sectors above ("Transportation"). */
const SECTOR_GROUPS: Record<string, Sector> = {
  "Information Technology": "Technology",
  "Aerospace & Defense": "Defense",
  Airlines: "Transportation",
  "Logistics & Transportation": "Transportation",
  "Road & Rail": "Transportation",
  Marine: "Transportation",
  Banking: "Financials",
  "Financial Services": "Financials",
  Insurance: "Financials",
  "Health Care": "Healthcare",
  Pharmaceuticals: "Healthcare",
  Biotechnology: "Healthcare",
  Machinery: "Industrials",
  "Electrical Equipment": "Industrials",
  "Metals & Mining": "Materials",
  "Basic Materials": "Materials",
  Retail: "Consumer",
  "Consumer Cyclical": "Consumer",
  "Consumer Defensive": "Consumer",
  Media: "Communication",
  Communications: "Communication",
  Telecommunication: "Communication",
  "Communication Services": "Communication",
};
export const sectorGroup = (sector: string | null): string | null => (sector ? (SECTOR_GROUPS[sector] ?? sector) : null);

export function sectorLabel(sector: string | null | undefined): string {
  if (!sector) return "לא ידוע";
  return SECTOR_LABELS[sector] ?? sector;
}
