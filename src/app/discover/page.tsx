import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getUniverseReports, reportToScreenerRow } from "@/lib/services/stock-service";
import { coveredReports, visibleErrors } from "@/lib/services/coverage";
import { getProviders } from "@/lib/providers";
import { StockTable, type DiscoveryRow } from "@/components/stock/stock-table";
import { Card, CardHeader, DemoBanner, Disclaimer, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { SCORE_WEIGHTS } from "@/lib/calc/scoring";

export const metadata: Metadata = { title: "סינון מניות" };

export default function DiscoverPage() {
  return (
    <>
      <PageHeader
        title="סינון מניות"
        subtitle="מצא מניות שכדאי לחקור. אפשר למיין לפי כל עמודה, וערכים חסרים תמיד מופיעים בסוף. ציון המחקר שקוף ומותאם לכיסוי הנתונים, כך שנתונים חסרים יכולים רק להוריד אותו."
      />
      <Suspense fallback={<Skeleton className="h-[480px]" />}>
        <Content />
      </Suspense>
      <Card className="mt-4">
        <CardHeader title="איך ציון המחקר עובד" />
        <ul className="list-disc space-y-1 ps-4 text-xs text-muted">
          <li>
            חמש קטגוריות במשקלים: צמיחה {SCORE_WEIGHTS.growth * 100}%, תמחור {SCORE_WEIGHTS.valuation * 100}%, איתנות פיננסית {SCORE_WEIGHTS.financial_health * 100}%, מומנטום טכני{" "}
            {SCORE_WEIGHTS.technical_momentum * 100}%, קונצנזוס אנליסטים {SCORE_WEIGHTS.analyst_consensus * 100}%.
          </li>
          <li>כל קטגוריה מקבלת 0–100 לפי כללים לינאריים על הנתונים שלה (מוצגים בכל עמוד מניה).</li>
          <li>הציון הכולל = ממוצע משוקלל של הקטגוריות שיש להן נתונים × כיסוי הנתונים. מתחת ל-50% כיסוי הסטטוס הוא “אין מספיק נתונים”.</li>
          <li>הציון מדרג מניות להמשך מחקר. הוא לא חוזה תשואות ואינו המלצה.</li>
        </ul>
      </Card>
      <Disclaimer />
    </>
  );
}

async function Content() {
  await connection();
  const reports = coveredReports(await getUniverseReports());
  const rows: DiscoveryRow[] = reports
    .filter((r) => !r.notFound)
    .map((r) => ({
      ...reportToScreenerRow(r),
      score: r.score.overall,
      status: r.score.status,
      coverage: r.score.coverage,
      missing: r.score.categories.filter((c) => c.score == null).map((c) => c.label),
    }));
  const errors = visibleErrors(reports.flatMap((r) => [r.quote, r.metrics, r.candles]));
  return (
    <div className="space-y-3">
      {getProviders().mode === "demo" ? <DemoBanner /> : null}
      {errors.length ? <ErrorState title="חלק מהנתונים לא נטענו" message={errors.slice(0, 3).join(" · ")} /> : null}
      <StockTable rows={rows} />
    </div>
  );
}
