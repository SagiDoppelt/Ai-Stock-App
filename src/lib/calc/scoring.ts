/**
 * Transparent research score.
 *
 * Five categories, each scored 0–100 from documented, piecewise-linear rules.
 * The overall score is the weighted average of the categories that have
 * data, BUT it is then multiplied by the data coverage ratio so missing data
 * can only pull the score down, never up. This prevents a stock with one
 * strong metric and nothing else from looking attractive.
 *
 * The score ranks stocks for *further research*. It is not a buy/sell
 * recommendation and does not predict returns.
 */

export interface ScoreInputs {
  revenueGrowth: number | null; // fraction (forward CAGR preferred, else TTM)
  epsGrowth: number | null;
  forwardPE: number | null;
  debtToEquity: number | null;
  operatingMargin: number | null;
  rsi14: number | null;
  priceVsSma50: number | null; // close / SMA50 - 1
  priceVsSma200: number | null;
  analystBuyRatio: number | null; // (strongBuy+buy)/total, 0..1
  analystCount: number | null;
}

export type CategoryId = "growth" | "valuation" | "financial_health" | "technical_momentum" | "analyst_consensus";

export interface CategoryScore {
  id: CategoryId;
  label: string;
  weight: number;
  score: number | null; // 0..100, null if no data
  inputsUsed: string[];
  inputsMissing: string[];
  formula: string;
}

export interface ResearchScore {
  overall: number | null;
  rawWeighted: number | null;
  coverage: number; // 0..1 share of weighted categories with data
  categories: CategoryScore[];
  status: "Attractive for Further Research" | "Neutral" | "Elevated Risk" | "Insufficient Data";
  reasons: string[];
}

/** Linear map of x from [x0,x1] to [0,100], clamped. Works for descending ranges too. */
export function scale(x: number, x0: number, x1: number): number {
  const t = (x - x0) / (x1 - x0);
  return Math.max(0, Math.min(100, t * 100));
}

function avgDefined(parts: (number | null)[]): number | null {
  const d = parts.filter((p): p is number => p != null);
  return d.length ? d.reduce((a, b) => a + b, 0) / d.length : null;
}

export const SCORE_WEIGHTS: Record<CategoryId, number> = {
  growth: 0.3,
  valuation: 0.2,
  financial_health: 0.2,
  technical_momentum: 0.15,
  analyst_consensus: 0.15,
};

export function computeResearchScore(i: ScoreInputs): ResearchScore {
  const cats: CategoryScore[] = [];
  const track = (
    id: CategoryId,
    label: string,
    formula: string,
    parts: { name: string; value: number | null; score: (v: number) => number }[],
  ) => {
    const used = parts.filter((p) => p.value != null);
    const score = avgDefined(used.map((p) => p.score(p.value as number)));
    cats.push({
      id,
      label,
      weight: SCORE_WEIGHTS[id],
      score: score == null ? null : Math.round(score),
      inputsUsed: used.map((p) => p.name),
      inputsMissing: parts.filter((p) => p.value == null).map((p) => p.name),
      formula,
    });
  };

  track("growth", "צמיחה", "צמיחת הכנסות: 0% → 0, 30% → 100. צמיחת EPS: ‏0% → 0, 30% → 100. ממוצע של הרכיבים הזמינים.", [
    { name: "צמיחת הכנסות", value: i.revenueGrowth, score: (v) => scale(v, 0, 0.3) },
    { name: "צמיחת EPS", value: i.epsGrowth, score: (v) => scale(v, 0, 0.3) },
  ]);
  track("valuation", "תמחור", "מכפיל רווח עתידי: 10 → 100, 40 → 0 (מכפיל שלילי מקבל 0).", [
    { name: "מכפיל רווח עתידי", value: i.forwardPE, score: (v) => (v <= 0 ? 0 : scale(v, 40, 10)) },
  ]);
  track(
    "financial_health",
    "איתנות פיננסית",
    "חוב להון: 0 → 100, 2 → 0. מרווח תפעולי: 0% → 0, 30% → 100. ממוצע של הרכיבים הזמינים.",
    [
      { name: "חוב להון", value: i.debtToEquity, score: (v) => scale(v, 2, 0) },
      { name: "מרווח תפעולי", value: i.operatingMargin, score: (v) => scale(v, 0, 0.3) },
    ],
  );
  track(
    "technical_momentum",
    "מומנטום טכני",
    "מחיר מול SMA50: ‏10%- → 0, ‏10%+ → 100. מחיר מול SMA200: ‏20%- → 0, ‏20%+ → 100. RSI: ‏50–65 → 100, יורד לינארית ל-0 ב-30 וב-85.",
    [
      { name: "מחיר מול SMA50", value: i.priceVsSma50, score: (v) => scale(v, -0.1, 0.1) },
      { name: "מחיר מול SMA200", value: i.priceVsSma200, score: (v) => scale(v, -0.2, 0.2) },
      {
        name: "RSI (14)",
        value: i.rsi14,
        score: (v) => (v < 50 ? scale(v, 30, 50) : v <= 65 ? 100 : scale(v, 85, 65)),
      },
    ],
  );
  const analystOk = i.analystBuyRatio != null && (i.analystCount ?? 0) >= 3;
  track(
    "analyst_consensus",
    "קונצנזוס אנליסטים",
    "שיעור דירוגי קנייה וקנייה חזקה: 20% → 0, 80% → 100. נדרשים לפחות 3 אנליסטים.",
    [{ name: "שיעור דירוגי קנייה (3 אנליסטים לפחות)", value: analystOk ? i.analystBuyRatio : null, score: (v) => scale(v, 0.2, 0.8) }],
  );

  const withData = cats.filter((c) => c.score != null);
  const coverage = withData.reduce((a, c) => a + c.weight, 0);
  const rawWeighted = coverage > 0 ? withData.reduce((a, c) => a + (c.score as number) * c.weight, 0) / coverage : null;
  const overall = rawWeighted == null ? null : Math.round(rawWeighted * coverage);

  const reasons: string[] = [];
  let status: ResearchScore["status"];
  if (coverage < 0.5 || overall == null) {
    status = "Insufficient Data";
    reasons.push(`רק ל-${Math.round(coverage * 100)}% ממודל הניקוד יש נתונים.`);
  } else {
    const health = cats.find((c) => c.id === "financial_health")?.score;
    const mom = cats.find((c) => c.id === "technical_momentum")?.score;
    if ((health != null && health < 25) || (mom != null && mom < 15)) status = "Elevated Risk";
    else if (overall >= 60) status = "Attractive for Further Research";
    else status = "Neutral";
    for (const c of withData) {
      if ((c.score as number) >= 70) reasons.push(`${c.label}: חזק (${c.score}/100).`);
      else if ((c.score as number) <= 30) reasons.push(`${c.label}: חלש (${c.score}/100).`);
    }
    if (health != null && health < 25) reasons.push("מדדי המאזן והרווחיות חלשים.");
    if (mom != null && mom < 15) reasons.push("המחיר במגמת ירידה בולטת.");
    if (coverage < 1) reasons.push(`הציון מוכפל בכיסוי הנתונים (${Math.round(coverage * 100)}%).`);
  }
  return { overall, rawWeighted: rawWeighted == null ? null : Math.round(rawWeighted), coverage, categories: cats, status, reasons };
}

/** Hebrew display names for score statuses (the status values stay stable identifiers). */
export const SCORE_STATUS_LABELS: Record<ResearchScore["status"], string> = {
  "Attractive for Further Research": "מעניינת להמשך מחקר",
  Neutral: "ניטרלית",
  "Elevated Risk": "סיכון מוגבר",
  "Insufficient Data": "אין מספיק נתונים",
};
