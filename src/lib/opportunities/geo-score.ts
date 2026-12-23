/**
 * Strength of a geopolitical signal, 0-100. News alone can never reach more
 * than 50; the rest depends on whether the sector really moved as expected.
 *
 *  news    (0..30)   30 * W / (W + 4)   W = matching articles, speculative ones count as half
 *  direct  (0..20)   20 * D / (D + 2)   D = same, only articles that mention the sector itself
 *  market (-30..50)  sector move minus the other tracked stocks, in percentage points:
 *                    +10 per point in the expected direction, -6 per point against it,
 *                    0 below one point, without price data, or for a mixed impact
 */
import type { ImpactDirection } from "./geo-impact";

export interface GeoScoreInput {
  newsWeight: number;
  directWeight: number;
  direction: ImpactDirection;
  /** Sector change minus market change (0.01 = one percentage point); null when unknown. */
  relativeMove: number | null;
}

export interface GeoScore {
  total: number;
  news: number;
  direct: number;
  market: number;
  confirmation: "confirming" | "contradicting" | "inconclusive";
}

const NEUTRAL_BAND = 0.01;

export function geoScore({ newsWeight, directWeight, direction, relativeMove }: GeoScoreInput): GeoScore {
  const news = Math.round((30 * newsWeight) / (newsWeight + 4));
  const direct = Math.round((20 * directWeight) / (directWeight + 2));
  const expected = relativeMove == null || direction === "mixed" ? 0 : direction === "potential_tailwind" ? relativeMove : -relativeMove;
  const points = expected * 100;
  const confirmation = Math.abs(expected) < NEUTRAL_BAND ? "inconclusive" : expected > 0 ? "confirming" : "contradicting";
  const market = confirmation === "inconclusive" ? 0 : Math.round(expected > 0 ? Math.min(50, points * 10) : Math.max(-30, points * 6));
  return { total: Math.max(0, news + direct + market), news, direct, market, confirmation };
}

export const GEO_SCORE_RULE =
  "עוצמה (0–100) = חדשות (עד 30, כל כתבה נוספת מוסיפה פחות) + כתבות שמזכירות את הסקטור עצמו (עד 20) + תגובת השוק (בין 30- ל-50+). כתבה ספקולטיבית נספרת כחצי. תגובת השוק היא תנועת הסקטור פחות תנועת שאר המניות במעקב: 10+ לכל נקודת אחוז בכיוון הצפוי, 6- לכל נקודת אחוז נגדו, ו-0 כשהפער קטן מנקודת אחוז, כשאין נתוני מחיר או כשההשפעה מעורבת.";
