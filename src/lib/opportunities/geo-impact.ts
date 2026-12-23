/**
 * Geopolitical / macro theme map.
 *
 * Each theme links a type of event (matched by keywords in news) to sectors
 * that have *historically tended* to react to it. These are hypotheses to
 * research, not predictions: the engine always pairs a theme with the
 * observed price reaction of the affected sector so the user can see
 * whether the market is actually confirming it.
 */
import type { Sector } from "@/lib/news/classify";

export type ImpactDirection = "potential_tailwind" | "potential_headwind" | "mixed";

export interface ThemeImpact {
  sector: Sector;
  direction: ImpactDirection;
  rationale: string;
}

export interface GeoTheme {
  id: string;
  name: string;
  pattern: RegExp;
  /** Hebrew keywords (no \b: JS word boundaries only work for ASCII letters). */
  patternHe: RegExp;
  impacts: ThemeImpact[];
  risks: string[];
}

export const GEO_THEMES: GeoTheme[] = [
  {
    id: "middle_east_escalation",
    name: "הסלמה במזרח התיכון / סיכון לאספקת נפט",
    patternHe: /(איראן|ישראל|עזה|חות׳ים|חותים|הים האדום|הורמוז|סעודיה|המזרח התיכון).*(תקיפ|מתקפ|הסלמ|טיל|מלחמ|עימות|מתיחות)|(תקיפ|מתקפ|הסלמ|טיל|מלחמ|עימות|מתיחות).*(איראן|ישראל|עזה|חות׳ים|חותים|הים האדום|הורמוז|המזרח התיכון)/,
    pattern: /\b(iran|israel|gaza|houthi|red sea|strait of hormuz|saudi|middle east)\b.*\b(attack|strike|escalat\w*|missile|war|conflict|tension)|\b(attack|strike|escalat\w*|missile|war|conflict|tension)\b.*\b(iran|israel|gaza|houthi|red sea|strait of hormuz|middle east)\b/i,
    impacts: [
      { sector: "Energy", direction: "potential_tailwind", rationale: "היסטורית, סיכון לשיבוש באספקה העלה את מחירי הנפט ואת מרווחי היצרנים." },
      { sector: "Defense", direction: "potential_tailwind", rationale: "עימות נוטה להעלות ציפיות לרכש ביטחוני." },
      { sector: "Transportation", direction: "potential_headwind", rationale: "עלויות דלק גבוהות ושינוי נתיבי שיט לוחצים על חברות תעופה ולוגיסטיקה." },
    ],
    risks: ["הסלמות דועכות לעיתים מהר, וזינוק במחירי האנרגיה יכול להתהפך כשיש רגיעה.", "מחירי נפט גבוהים עלולים לפגוע בביקוש."],
  },
  {
    id: "russia_ukraine",
    name: "התפתחויות במלחמת רוסיה–אוקראינה",
    patternHe: /(רוסי|אוקראינ|הקרמלין|מוסקבה|קייב)/,
    pattern: /\b(russia\w*|ukrain\w*|kremlin|moscow|kyiv)\b/i,
    impacts: [
      { sector: "Defense", direction: "potential_tailwind", rationale: "תקציבי התחמשות באירופה ובארה״ב." },
      { sector: "Energy", direction: "mixed", rationale: "סנקציות אנרגיה משפיעות על אספקת הגז והנפט העולמית. שיחות שלום יכולות להפוך את המגמה." },
      { sector: "Materials", direction: "mixed", rationale: "אספקת סחורות (מתכות, דשנים, תבואה) רגישה לעימות." },
    ],
    risks: ["כותרות על הפסקת אש או שלום יכולות להפוך את התנועות בביטחון ובאנרגיה."],
  },
  {
    id: "defense_spending",
    name: "הגדלת תקציבי ביטחון",
    patternHe: /(תקציב(י)? (ה)?ביטחון|הוצאות ביטחון|הוצאה צבאית|נאט״ו|התחמשות|רכש ביטחוני)/,
    pattern: /\b(defen[cs]e (budget|spending)|military spending|nato (target|spending|summit)|rearm\w*|procurement)\b/i,
    impacts: [{ sector: "Defense", direction: "potential_tailwind", rationale: "הגדלת תקציבים מתורגמת לצבר הזמנות רב-שנתי." }],
    risks: ["הצעות תקציב עלולות לא לעבור, והעיתוי של הענקת חוזים לא ודאי."],
  },
  {
    id: "chip_export_controls",
    name: "מגבלות יצוא שבבים / הגבלות טכנולוגיה על סין",
    patternHe: /(מגבלות יצוא|הגבלות יצוא|איסור יצוא|רשימה השחורה|הגבלות על שבבים|איסור על שבבים)/,
    pattern: /\b(export controls?|export (ban|restriction\w*)|entity list|chip (ban|restriction\w*))\b/i,
    impacts: [
      { sector: "Semiconductors", direction: "potential_headwind", rationale: "חברות עם חשיפת הכנסות לסין עלולות לאבד מכירות." },
      { sector: "AI", direction: "mixed", rationale: "ההגבלות יכולות לצמצם שווקים אבל לתמוך בספקים מקומיים." },
    ],
    risks: ["רישיונות ופטורים ניתנים לעיתים קרובות בהמשך.", "ההשפעה תלויה מאוד בחלק ההכנסות מסין של כל חברה."],
  },
  {
    id: "taiwan_tension",
    name: "מתיחות במצר טייוואן",
    patternHe: /(טייוואן).*(תרגיל|מתיחות|מצור|צבא|פלישה)|(מצר טייוואן)/,
    pattern: /\b(taiwan)\b.*\b(drill\w*|tension|blockade|military|invasion)|\b(taiwan strait)\b/i,
    impacts: [{ sector: "Semiconductors", direction: "potential_headwind", rationale: "רוב ייצור השבבים המתקדמים מרוכז בטייוואן." }],
    risks: ["השוק נוטה להתעלם מתרגילים צבאיים שלא מובילים להסלמה."],
  },
  {
    id: "tariffs",
    name: "מכסים חדשים / מלחמת סחר",
    patternHe: /(מכס|מלחמת סחר|תגמול)/,
    pattern: /\b(tariff\w*|trade war|import dut(y|ies)|retaliat\w*)\b/i,
    impacts: [
      { sector: "Consumer", direction: "potential_headwind", rationale: "יבואנים וקמעונאים מתמודדים עם עלויות גבוהות יותר." },
      { sector: "Industrials", direction: "mixed", rationale: "יצרנים מקומיים עשויים להרוויח, ויצואנים עלולים להיפגע מצעדי תגמול." },
      { sector: "Materials", direction: "mixed", rationale: "מכסים על פלדה ואלומיניום עוזרים ליצרנים מקומיים ופוגעים בצרכנים." },
    ],
    risks: ["מכסים נדחים לעיתים קרובות, מופחתים במשא ומתן או מקבלים פטורים."],
  },
  {
    id: "de_escalation",
    name: "הפסקת אש / רגיעה",
    patternHe: /(הפסקת אש|הסכם שלום|שיחות שלום|הפוגה|רגיעה|הורדת מתיחות)/,
    pattern: /\b(ceasefire|peace (deal|talks|agreement)|truce|de-?escalat\w*)\b/i,
    impacts: [
      { sector: "Energy", direction: "potential_headwind", rationale: "פרמיית הסיכון במחירי הנפט נוטה להתפוגג." },
      { sector: "Defense", direction: "potential_headwind", rationale: "הדחיפות של רכש ביטחוני עשויה לרדת." },
      { sector: "Transportation", direction: "potential_tailwind", rationale: "עלויות דלק נמוכות יותר וחזרה לנתיבים רגילים." },
    ],
    risks: ["הפסקות אש קורסות לעיתים קרובות."],
  },
  {
    id: "rate_cuts",
    name: "הורדת ריבית / בנק מרכזי יוני",
    patternHe: /(הורדת ריבית|הורדת הריבית|מוריד את הריבית|יוני|מחזור הקלות)/,
    pattern: /\b(rate cut\w*|cuts? (interest )?rates|dovish|easing cycle)\b/i,
    impacts: [
      { sector: "Real Estate", direction: "potential_tailwind", rationale: "עלויות מימון נמוכות תומכות בשווי נכסים." },
      { sector: "Utilities", direction: "potential_tailwind", rationale: "סקטורים שנסחרים כתחליף לאג״ח נהנים מירידת תשואות." },
      { sector: "Technology", direction: "potential_tailwind", rationale: "שווי של חברות צמיחה רגיש לריבית." },
    ],
    risks: ["הורדות ריבית בגלל כלכלה נחלשת יכולות לפגוע ברווחים יותר משהן עוזרות לשווי."],
  },
  {
    id: "rate_hikes",
    name: "העלאת ריבית / בנק מרכזי ניצי",
    patternHe: /(העלאת ריבית|העלאת הריבית|מעלה את הריבית|ניצי|גבוהה לאורך זמן)/,
    pattern: /\b(rate hike\w*|raises? (interest )?rates|hawkish|higher for longer)\b/i,
    impacts: [
      { sector: "Financials", direction: "mixed", rationale: "מרווחי ריבית רחבים יותר מול סיכון אשראי גבוה יותר." },
      { sector: "Technology", direction: "potential_headwind", rationale: "שיעורי היוון גבוהים מכבידים על שווי חברות צמיחה." },
      { sector: "Real Estate", direction: "potential_headwind", rationale: "עלויות מימון גבוהות יותר." },
    ],
    risks: ["העלאות שכבר היו צפויות בדרך כלל כבר מתומחרות."],
  },
  {
    id: "ai_capex",
    name: "השקעות בתשתיות AI",
    patternHe: /(מרכז(י)? נתונים|השקעות (ב)?(תשתיות )?AI|ענקיות הענן|ביקוש ל-?GPU|הזמנות GPU)/,
    pattern: /\b(data cent(er|re)s?|ai (capex|spending|infrastructure)|hyperscaler\w*|gpu (demand|orders))\b/i,
    impacts: [
      { sector: "Semiconductors", direction: "potential_tailwind", rationale: "ביקוש למאיצים, זיכרון ושבבי תקשורת." },
      { sector: "Utilities", direction: "potential_tailwind", rationale: "מרכזי נתונים מגדילים את הביקוש לחשמל." },
      { sector: "AI", direction: "potential_tailwind", rationale: "נהנים ישירים מבניית תשתיות מחשוב ל-AI." },
    ],
    risks: ["מחזורי השקעה יכולים להתהפך אם המונטיזציה של AI תאכזב.", "ייתכן שהשווי כבר משקף את הציפיות."],
  },
];

export function matchThemes(text: string): GeoTheme[] {
  return GEO_THEMES.filter((t) => t.pattern.test(text) || t.patternHe.test(text));
}
