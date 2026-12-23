/**
 * Topic model: the investment themes a user can follow, how to recognise them
 * in text, which sectors they map to, and how they relate to each other.
 *
 * Everything here is static reference data (not market data). To add a topic,
 * append an entry; to add a relationship, add it to `related` with a short
 * Hebrew reason that is shown to the user.
 */

export interface TopicRelation {
  id: string;
  /** Shown to the user: why this topic is connected. */
  reason: string;
}

export interface Topic {
  id: string;
  label: string;
  /** One-line description shown on the Explore page. */
  description: string;
  /** English and Hebrew keyword patterns. Hebrew patterns avoid \b (it does not work for Hebrew letters). */
  patterns: RegExp[];
  /** Provider / demo sector names that imply this topic. */
  sectors: string[];
  related: TopicRelation[];
}

export const TOPICS: Topic[] = [
  {
    id: "ai",
    label: "בינה מלאכותית",
    description: "חברות שמפתחות או מוכרות מודלים, תוכנה ושירותי AI.",
    patterns: [/\b(ai|artificial intelligence|machine learning|generative|llm|chatbot|neural)\b/i, /(בינה מלאכותית|AI|למידת מכונה|מודל שפה|צ'אטבוט|מאיצי)/],
    sectors: ["AI"],
    related: [
      { id: "semiconductors", reason: "מודלי AI רצים על שבבים ייעודיים, והביקוש להם תלוי בהשקעות ב-AI." },
      { id: "data_centers", reason: "אימון והרצה של מודלי AI מתבצעים במרכזי נתונים." },
      { id: "cloud", reason: "רוב שירותי ה-AI נמכרים דרך ספקי הענן." },
      { id: "cybersecurity", reason: "שימוש נרחב ב-AI פותח סיכוני אבטחה חדשים ודורש הגנה." },
    ],
  },
  {
    id: "semiconductors",
    label: "מוליכים למחצה (שבבים)",
    description: "תכנון וייצור של שבבים, מעבדים ומאיצים.",
    patterns: [/\b(chip|chips|chipmaker|semiconductor|semiconductors|gpu|gpus|foundry|wafer|accelerator)\b/i, /(שבב|שבבים|מוליכים למחצה|מעבד|מאיץ|מאיצים)/],
    sectors: ["Semiconductors"],
    related: [
      { id: "semi_equipment", reason: "יצרניות השבבים קונות את מכונות הייצור מחברות הציוד." },
      { id: "ai", reason: "AI הוא כיום מנוע הביקוש הגדול לשבבים מתקדמים." },
      { id: "data_centers", reason: "מרכזי נתונים הם הלקוח המרכזי של מאיצים ושבבי שרתים." },
      { id: "geopolitics", reason: "מגבלות יצוא ומתיחות סין-טייוואן משפיעות ישירות על תעשיית השבבים." },
    ],
  },
  {
    id: "semi_equipment",
    label: "ציוד לייצור שבבים",
    description: "חברות שמוכרות מכונות וחומרים למפעלי שבבים.",
    patterns: [/\b(lithography|euv|semiconductor equipment|chip equipment|fab|fabs|wafer fab)\b/i, /(ליתוגרפיה|ציוד לייצור שבבים|מפעל שבבים|מפעלי שבבים)/],
    sectors: [],
    related: [
      { id: "semiconductors", reason: "הביקוש לציוד תלוי בהשקעות של יצרניות השבבים במפעלים חדשים." },
      { id: "geopolitics", reason: "מגבלות יצוא חלות גם על ציוד ייצור מתקדם." },
    ],
  },
  {
    id: "data_centers",
    label: "מרכזי נתונים",
    description: "בנייה, הפעלה וציוד של מרכזי נתונים.",
    patterns: [/\b(data center|data centers|data centre|hyperscaler|hyperscalers|server farm)\b/i, /(מרכז נתונים|מרכזי נתונים|חוות שרתים)/],
    sectors: [],
    related: [
      { id: "power_infrastructure", reason: "מרכזי נתונים צורכים כמויות חשמל גדולות, והביקוש לחשמל עולה בגללם." },
      { id: "semiconductors", reason: "מרכזי נתונים הם הקונים הגדולים של שבבי שרתים ומאיצים." },
      { id: "cloud", reason: "ספקי הענן הם הבעלים והמפעילים של רוב מרכזי הנתונים." },
      { id: "real_estate", reason: "מרכזי נתונים הם גם נכסי נדל״ן מניב." },
    ],
  },
  {
    id: "power_infrastructure",
    label: "תשתיות חשמל",
    description: "חברות חשמל, רשת, ייצור ואגירת אנרגיה.",
    patterns: [/\b(utility|utilities|power grid|electricity|power demand|grid|nuclear power|transmission)\b/i, /(חברת חשמל|חברות חשמל|רשת החשמל|ביקוש לחשמל|חשמל|כוח גרעיני)/],
    sectors: ["Utilities"],
    related: [
      { id: "data_centers", reason: "מרכזי נתונים הם מקור צמיחה חדש לביקוש לחשמל." },
      { id: "energy", reason: "ייצור חשמל תלוי במחירי גז, נפט ואנרגיה מתחדשת." },
      { id: "interest_rates", reason: "חברות תשתית ממונפות רגישות לשינויי ריבית." },
    ],
  },
  {
    id: "cloud",
    label: "ענן ותוכנה",
    description: "תוכנה כשירות ותשתיות ענן.",
    patterns: [/\b(cloud|saas|software|subscription software|azure|aws)\b/i, /(ענן|תוכנה|תוכנת)/],
    sectors: ["Technology", "Information Technology"],
    related: [
      { id: "ai", reason: "ספקי הענן מוכרים את רוב שירותי ה-AI ומשקיעים בו בכבדות." },
      { id: "cybersecurity", reason: "מעבר לענן מגדיל את הצורך באבטחת מידע." },
      { id: "data_centers", reason: "תשתית הענן יושבת במרכזי נתונים." },
    ],
  },
  {
    id: "cybersecurity",
    label: "סייבר ואבטחת מידע",
    description: "הגנה על רשתות, ענן, זהויות ומידע.",
    patterns: [/\b(cyber|cybersecurity|security breach|ransomware|hack|hacked|data breach)\b/i, /(סייבר|אבטחת מידע|מתקפת כופר|פריצה|דליפת מידע)/],
    sectors: [],
    related: [
      { id: "cloud", reason: "רוב פתרונות האבטחה החדשים נמכרים כשירות בענן." },
      { id: "defense", reason: "ממשלות וגופי ביטחון הם לקוחות גדולים של סייבר." },
      { id: "ai", reason: "AI משמש גם לתקיפה וגם להגנה." },
    ],
  },
  {
    id: "energy",
    label: "נפט, גז ואנרגיה",
    description: "הפקה, זיקוק ושינוע של נפט וגז.",
    patterns: [/\b(oil|crude|brent|wti|opec|natural gas|lng|refiner|refinery)\b/i, /(נפט|ברנט|אופ"ק|אופק|גז טבעי|זיקוק)/],
    sectors: ["Energy"],
    related: [
      { id: "geopolitics", reason: "מחירי הנפט מגיבים חזק להסלמות במזרח התיכון ובאזורי הפקה." },
      { id: "airlines", reason: "דלק הוא אחת ההוצאות הגדולות של חברות התעופה." },
      { id: "power_infrastructure", reason: "גז טבעי הוא דלק מרכזי לייצור חשמל." },
    ],
  },
  {
    id: "defense",
    label: "ביטחון ותעופה",
    description: "יצרני נשק, מערכות הגנה, תעופה וחלל.",
    patterns: [/\b(defense|defence|military|missile|nato|pentagon|weapons|aerospace)\b/i, /(ביטחון|צבא|טיל|טילים|נאט"ו|נאט״ו|פנטגון|תעופה וחלל)/],
    sectors: ["Defense", "Aerospace & Defense"],
    related: [
      { id: "geopolitics", reason: "תקציבי ביטחון עולים כשהמתיחות הגיאופוליטית עולה." },
      { id: "cybersecurity", reason: "סייבר הוא חלק גדל מתקציבי הביטחון." },
    ],
  },
  {
    id: "geopolitics",
    label: "גיאופוליטיקה",
    description: "מלחמות, סנקציות, מכסים ומגבלות סחר.",
    patterns: [/\b(war|sanction|sanctions|tariff|tariffs|export controls|conflict|escalation|geopolitical|embargo)\b/i, /(מלחמה|סנקציות|מכס|מכסים|מגבלות יצוא|עימות|הסלמה|מתיחות|אמברגו)/],
    sectors: [],
    related: [
      { id: "energy", reason: "עימותים באזורי הפקה משפיעים על מחירי הנפט והגז." },
      { id: "defense", reason: "מתיחות מגדילה הוצאות ביטחון." },
      { id: "semiconductors", reason: "מגבלות יצוא ומכסים פוגעים בשרשרת האספקה של שבבים." },
    ],
  },
  {
    id: "interest_rates",
    label: "ריבית ומאקרו",
    description: "הפד, אינפלציה, תעסוקה וצמיחה.",
    patterns: [/\b(fed|federal reserve|interest rate|rate cut|rate hike|inflation|cpi|jobs report|treasury|yields|recession)\b/i, /(הפד|ריבית|אינפלציה|מדד המחירים|דוח התעסוקה|אג"ח|תשואות|מיתון)/],
    sectors: [],
    related: [
      { id: "banks", reason: "רווחי הבנקים תלויים ישירות ברמת הריבית." },
      { id: "real_estate", reason: "נדל״ן רגיש מאוד לעלות המימון." },
      { id: "power_infrastructure", reason: "חברות תשתית ממונפות מושפעות מהריבית." },
    ],
  },
  {
    id: "banks",
    label: "בנקים ופיננסים",
    description: "בנקים, ביטוח וניהול השקעות.",
    patterns: [/\b(bank|banks|banking|lender|lenders|insurer|financials|credit card)\b/i, /(בנק|בנקים|בנקאות|ביטוח|אשראי)/],
    sectors: ["Financials", "Financial Services", "Banking"],
    related: [
      { id: "interest_rates", reason: "מרווח הריבית הוא מקור הרווח העיקרי של הבנקים." },
      { id: "real_estate", reason: "בנקים חשופים לנדל״ן דרך משכנתאות והלוואות." },
    ],
  },
  {
    id: "healthcare",
    label: "בריאות ותרופות",
    description: "תרופות, ביוטכנולוגיה, ציוד רפואי וביטוח בריאות.",
    patterns: [/\b(drug|drugs|pharma|biotech|fda|clinical trial|vaccine|obesity|glp-1|medical device)\b/i, /(תרופה|תרופות|ביוטכנולוגיה|ניסוי קליני|חיסון|השמנה|ציוד רפואי|FDA)/],
    sectors: ["Healthcare", "Health Care", "Pharmaceuticals", "Biotechnology"],
    related: [{ id: "ai", reason: "AI משמש יותר ויותר לגילוי תרופות ולאבחון." }],
  },
  {
    id: "consumer",
    label: "צריכה וקמעונאות",
    description: "קמעונאים, מותגים וצריכה פרטית.",
    patterns: [/\b(retail|retailer|consumer|shoppers|e-commerce|holiday sales|consumer spending)\b/i, /(קמעונאות|קמעונאי|צרכנים|צריכה|מסחר מקוון|מוצרי צריכה)/],
    sectors: ["Consumer", "Consumer Cyclical", "Consumer Defensive", "Retail"],
    related: [
      { id: "interest_rates", reason: "ריבית ואינפלציה משפיעות על כוח הקנייה של הצרכנים." },
      { id: "geopolitics", reason: "מכסים מייקרים מוצרי צריכה מיובאים." },
    ],
  },
  {
    id: "airlines",
    label: "תעופה ותיירות",
    description: "חברות תעופה, נסיעות ותיירות.",
    patterns: [/\b(airline|airlines|air travel|jet fuel|flights|travel demand)\b/i, /(חברת תעופה|חברות תעופה|טיסות|דלק סילוני|תיירות)/],
    sectors: ["Transportation", "Airlines"],
    related: [
      { id: "energy", reason: "מחיר הדלק הוא הוצאה מרכזית של חברות התעופה." },
      { id: "geopolitics", reason: "עימותים סוגרים נתיבי טיסה ופוגעים בביקוש." },
    ],
  },
  {
    id: "industrials",
    label: "תעשייה ומכונות",
    description: "יצרני מכונות, תשתיות ורכבות.",
    patterns: [/\b(industrial|industrials|machinery|manufacturing|infrastructure spending|railroad|construction equipment)\b/i, /(תעשייה|מכונות|ייצור תעשייתי|השקעות בתשתיות|רכבת|ציוד בנייה)/],
    sectors: ["Industrials"],
    related: [
      { id: "power_infrastructure", reason: "השקעות ברשת החשמל מזמינות ציוד תעשייתי." },
      { id: "materials", reason: "יצרנים תלויים במחירי מתכות וחומרי גלם." },
    ],
  },
  {
    id: "materials",
    label: "מתכות וחומרי גלם",
    description: "כרייה, מתכות וכימיקלים.",
    patterns: [/\b(copper|lithium|mining|miner|metals|steel|aluminum|gold)\b/i, /(נחושת|ליתיום|כרייה|מתכות|פלדה|אלומיניום|זהב)/],
    sectors: ["Materials", "Basic Materials"],
    related: [
      { id: "power_infrastructure", reason: "רשתות חשמל ואגירה צורכות הרבה נחושת וליתיום." },
      { id: "industrials", reason: "חומרי גלם הם התשומה של יצרני המכונות." },
    ],
  },
  {
    id: "real_estate",
    label: "נדל״ן",
    description: "קרנות ריט, נדל״ן מסחרי ומגורים.",
    patterns: [/\b(real estate|reit|reits|housing|mortgage|commercial property)\b/i, /(נדל"ן|נדל״ן|ריט|דיור|משכנתא|משכנתאות)/],
    sectors: ["Real Estate"],
    related: [
      { id: "interest_rates", reason: "עלות המימון קובעת במידה רבה את שווי הנדל״ן." },
      { id: "data_centers", reason: "חלק מקרנות הריט מחזיקות מרכזי נתונים." },
    ],
  },
  {
    id: "communication",
    label: "מדיה ותקשורת",
    description: "רשתות חברתיות, פרסום, סטרימינג ותקשורת.",
    patterns: [/\b(advertising|streaming|social media|telecom|media)\b/i, /(פרסום|סטרימינג|רשתות חברתיות|תקשורת|מדיה)/],
    sectors: ["Communication", "Communication Services", "Media"],
    related: [{ id: "ai", reason: "חברות המדיה הגדולות משקיעות בכבדות ב-AI לפרסום ולתוכן." }],
  },
];

export const TOPIC_BY_ID: Record<string, Topic> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

export function topicLabel(id: string): string {
  return TOPIC_BY_ID[id]?.label ?? id;
}

/**
 * Reference map from well-known tickers to the topics their business belongs to.
 * Business classification only, never prices or forecasts. Unknown tickers fall
 * back to the provider's sector via `topicsForSector`.
 */
export const COMPANY_TOPICS: Record<string, string[]> = {
  NVDA: ["semiconductors", "ai", "data_centers"],
  AMD: ["semiconductors", "ai", "data_centers"],
  AVGO: ["semiconductors", "ai", "data_centers"],
  TSM: ["semiconductors", "semi_equipment"],
  INTC: ["semiconductors"],
  QCOM: ["semiconductors"],
  MU: ["semiconductors", "data_centers"],
  ASML: ["semi_equipment", "semiconductors"],
  AMAT: ["semi_equipment", "semiconductors"],
  LRCX: ["semi_equipment", "semiconductors"],
  KLAC: ["semi_equipment", "semiconductors"],
  MSFT: ["cloud", "ai"],
  GOOGL: ["cloud", "ai", "communication"],
  GOOG: ["cloud", "ai", "communication"],
  AMZN: ["cloud", "consumer", "ai"],
  META: ["communication", "ai"],
  AAPL: ["consumer", "semiconductors"],
  ORCL: ["cloud", "data_centers"],
  CRM: ["cloud", "ai"],
  PLTR: ["ai", "defense"],
  CRWD: ["cybersecurity", "cloud"],
  PANW: ["cybersecurity"],
  FTNT: ["cybersecurity"],
  ZS: ["cybersecurity", "cloud"],
  CHKP: ["cybersecurity"],
  EQIX: ["data_centers", "real_estate"],
  DLR: ["data_centers", "real_estate"],
  VRT: ["data_centers", "power_infrastructure"],
  NEE: ["power_infrastructure"],
  CEG: ["power_infrastructure"],
  VST: ["power_infrastructure"],
  GEV: ["power_infrastructure", "industrials"],
  LMT: ["defense"],
  RTX: ["defense"],
  NOC: ["defense"],
  GD: ["defense"],
  XOM: ["energy"],
  CVX: ["energy"],
  JPM: ["banks"],
  BAC: ["banks"],
  GS: ["banks"],
  LLY: ["healthcare"],
  UNH: ["healthcare"],
  NVO: ["healthcare"],
  CAT: ["industrials"],
  DAL: ["airlines"],
  UAL: ["airlines"],
  TSLA: ["consumer", "ai"],
  // Fictional demo companies (Demo Mode only)
  "X-CHIP": ["semiconductors", "ai", "data_centers"],
  "X-AIML": ["ai", "cloud"],
  "X-SOFT": ["cloud", "cybersecurity"],
  "X-OIL": ["energy"],
  "X-DEF": ["defense"],
  "X-AERO": ["defense"],
  "X-BANK": ["banks"],
  "X-BIO": ["healthcare"],
  "X-RAIL": ["industrials"],
  "X-AIR": ["airlines"],
  "X-SHOP": ["consumer"],
  "X-GRID": ["power_infrastructure"],
  "X-MINE": ["materials"],
};

export function topicsForSector(sector: string | null | undefined): string[] {
  if (!sector) return [];
  return TOPICS.filter((t) => t.sectors.includes(sector)).map((t) => t.id);
}

export function topicsForSymbol(symbol: string, sector?: string | null): string[] {
  return COMPANY_TOPICS[symbol.toUpperCase()] ?? topicsForSector(sector);
}

/** Companies (from the reference map) that belong to a topic. */
export function companiesForTopic(topicId: string, opts: { demo: boolean }): string[] {
  return Object.entries(COMPANY_TOPICS)
    .filter(([sym, topics]) => topics.includes(topicId) && sym.startsWith("X-") === opts.demo)
    .sort((a, b) => a[1].indexOf(topicId) - b[1].indexOf(topicId))
    .map(([sym]) => sym);
}

/** Topics mentioned in a piece of text. */
export function detectTopics(text: string): string[] {
  return TOPICS.filter((t) => t.patterns.some((p) => p.test(text))).map((t) => t.id);
}

/**
 * Maps a free-text interest (a custom interest or a natural-language
 * description) to known topics. Deterministic keyword matching; returns
 * candidates that the user still has to confirm.
 */
export function topicsFromText(text: string): string[] {
  const found = new Set(detectTopics(text));
  for (const t of TOPICS) {
    if (text.includes(t.label) || text.toLowerCase().includes(t.id.replace("_", " "))) found.add(t.id);
  }
  return [...found];
}

/** Maps the old free-form preference strings ("AI", "Semiconductors", ...) to topic ids. */
export function legacyInterestToTopic(value: string): string | null {
  const v = value.trim().toLowerCase();
  const direct: Record<string, string> = {
    ai: "ai",
    "artificial intelligence": "ai",
    semiconductors: "semiconductors",
    chips: "semiconductors",
    energy: "energy",
    defense: "defense",
    financials: "banks",
    healthcare: "healthcare",
    technology: "cloud",
    utilities: "power_infrastructure",
    consumer: "consumer",
    industrials: "industrials",
    materials: "materials",
    "real estate": "real_estate",
    transportation: "airlines",
    communication: "communication",
  };
  if (direct[v]) return direct[v];
  if (TOPIC_BY_ID[v]) return v;
  const byText = topicsFromText(value);
  return byText[0] ?? null;
}
