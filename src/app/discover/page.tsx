import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePageAccess } from "@/lib/auth";
import { getUniverseReports, reportToScreenerRow } from "@/lib/services/stock-service";
import { coveredReports, visibleErrors } from "@/lib/services/coverage";
import { getProviders } from "@/lib/providers";
import { StockTable, type DiscoveryRow } from "@/components/stock/stock-table";
import { DemoBanner, Disclaimer, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "סינון מניות" };

export default function DiscoverPage() {
  return (
    <>
      <PageHeader
        title="סינון מניות"
        subtitle="מצאו מניות שכדאי לחקור. לחיצה על כותרת עמודה ממיינת לפיה. הציון עוזר לבחור מה לבדוק קודם, ואינו המלצה."
      />
      <Suspense fallback={<Skeleton className="h-[480px]" />}>
        <Content />
      </Suspense>
      <Disclaimer />
    </>
  );
}

async function Content() {
  await requirePageAccess();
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
