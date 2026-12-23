import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getStockReport, getUniverseReports, normalizeSymbol, reportToScreenerRow } from "@/lib/services/stock-service";
import { DEFAULT_FILTERS, defaultGrowthBasis, epsGrowthFor, missingDataReasons, revenueGrowthFor, screen, screenerFiltersSchema } from "@/lib/calc/screener";
import { GrowthSection, KeyMetricsSection, SegmentsSection, StatementsSection } from "@/components/stock/analysis-sections";
import { coveredReports, visibleError, visibleErrors } from "@/lib/services/coverage";
import { SymbolPicker } from "@/components/stock/symbol-picker";
import { Badge, Card, CardHeader, DemoBanner, Disclaimer, EmptyState, ErrorState, PageHeader, Skeleton, buttonClass, ghostButtonClass, inputClass } from "@/components/ui/primitives";
import { fmtMoney, fmtNumber, fmtPct } from "@/lib/format";
import { getProviders } from "@/lib/providers";
import { sectorLabel } from "@/lib/news/classify";

export const metadata: Metadata = { title: "ניתוח פונדמנטלי" };

export default function FundamentalsPage(props: PageProps<"/fundamentals">) {
  return (
    <>
      <PageHeader
        title="ניתוח פונדמנטלי"
        subtitle="סננו את המניות במעקב לפי צמיחה, מינוף ותמחור, ואז צללו לדוחות הכספיים, לתחזיות ולמגזרי הפעילות של כל מניה."
      />
      <Suspense fallback={<Skeleton className="h-[520px]" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
      <Disclaimer />
    </>
  );
}

const pctParam = (v: string | undefined) => (v === undefined ? undefined : v === "" ? null : Number(v) / 100);

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])) as Record<string, string | undefined>;
  const reports = coveredReports(await getUniverseReports()).filter((r) => !r.notFound);
  const rows = reports.map(reportToScreenerRow);
  const autoBasis = defaultGrowthBasis(rows);
  const estimatesError = visibleErrors(reports.map((r) => r.estimates))[0];
  const parsed = screenerFiltersSchema.safeParse({
    minEpsCagr: pctParam(sp.minEps),
    minRevenueCagr: pctParam(sp.minRev),
    maxDebtToEquity: sp.maxDe === undefined ? undefined : sp.maxDe === "" ? null : sp.maxDe,
    maxForwardPE: sp.maxPe === undefined ? undefined : sp.maxPe === "" ? null : sp.maxPe,
    sector: sp.sector || null,
    growthBasis: sp.basis === "ttm" || sp.basis === "forward" ? sp.basis : autoBasis,
  });
  const filters = parsed.success ? parsed.data : { ...DEFAULT_FILTERS, growthBasis: autoBasis };
  const symbol = sp.symbol ? normalizeSymbol(sp.symbol) : null;
  const results = screen(rows, filters);
  const passing = results.filter((r) => r.passes);
  const sectors = [...new Set(rows.map((r) => r.sector).filter(Boolean))].sort() as string[];
  const gaps = missingDataReasons(
    reports.map((r) => ({ symbol: r.symbol, metricsError: visibleError(r.metrics), estimatesError: visibleError(r.estimates) })),
    filters.growthBasis);
  const pct = (v: number | null) => (v == null ? "" : String(Math.round(v * 1000) / 10));

  return (
    <div className="space-y-4">
      {getProviders().mode === "demo" ? <DemoBanner /> : null}
      <Card>
        <CardHeader title="סורק מניות" subtitle="ברירות מחדל: צמיחת EPS שנתית > 10%, צמיחת הכנסות שנתית > 20%, חוב להון < 1, מכפיל רווח עתידי < 30, אופק תחזית מועדף 5 שנים. השאירו שדה ריק כדי לבטל את הסינון שלו." />
        {!parsed.success ? <ErrorState title="ערכי סינון לא תקינים, הוחלו ברירות המחדל" message={parsed.error.issues.map((i) => i.message).join("; ")} /> : null}
        <form method="get" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-7">
          <label className="text-xs text-muted">
            צמיחת EPS שנתית מינימלית (%)
            <input name="minEps" type="number" step="0.1" defaultValue={pct(filters.minEpsCagr)} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            צמיחת הכנסות שנתית מינימלית (%)
            <input name="minRev" type="number" step="0.1" defaultValue={pct(filters.minRevenueCagr)} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            חוב להון מקסימלי
            <input name="maxDe" type="number" step="0.1" min="0" defaultValue={filters.maxDebtToEquity ?? ""} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            מכפיל רווח עתידי מקסימלי
            <input name="maxPe" type="number" step="1" min="0" defaultValue={filters.maxForwardPE ?? ""} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            בסיס הצמיחה
            <select name="basis" defaultValue={filters.growthBasis} className={`${inputClass} mt-1`}>
              <option value="forward">צמיחה שנתית צפויה (הערכות אנליסטים)</option>
              <option value="ttm">צמיחה מדווחת ב-12 החודשים האחרונים</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            סקטור
            <select name="sector" defaultValue={filters.sector ?? ""} className={`${inputClass} mt-1`}>
              <option value="">הכול</option>
              {sectors.map((s) => (
                <option key={s} value={s}>{sectorLabel(s)}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className={buttonClass}>
              החל
            </button>
            <Link href="/fundamentals" className={ghostButtonClass}>
              איפוס
            </Link>
          </div>
        </form>
        <p className="mt-3 text-xs text-muted">
          {passing.length} מתוך {rows.length} מניות עוברות את הסינון. מניה שחסרים לה נתונים לסינון פעיל לא עוברת, והשדה החסר מוצג.
          {filters.growthBasis === "forward" ? " הצמיחה הצפויה מבוססת על קונצנזוס אנליסטים עד 5 שנים קדימה, ומוצג האופק שזמין בפועל." : ""}
        </p>
        {autoBasis === "ttm" && estimatesError ? (
          <p className="mt-1 text-xs text-warn">תחזיות אנליסטים לא זמינות, ולכן ברירת המחדל היא צמיחה מדווחת ב-12 החודשים האחרונים. {estimatesError}</p>
        ) : null}
        {gaps.map((g) => (
          <p key={g.label + g.reason} className="mt-1 text-xs text-warn">
            {g.label} עבור <span dir="ltr">{g.symbols.join(", ")}</span>: {g.reason}
          </p>
        ))}
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
              <tr>
                <th className="py-1.5">מניה</th>
                <th className="py-1.5 text-end">מחיר</th>
                <th className="py-1.5 text-end">צמיחת הכנסות</th>
                <th className="py-1.5 text-end">צמיחת EPS</th>
                <th className="py-1.5 text-end">אופק</th>
                <th className="py-1.5 text-end">חוב/הון</th>
                <th className="py-1.5 text-end">מכפיל עתידי</th>
                <th className="py-1.5">תוצאה</th>
              </tr>
            </thead>
            <tbody>
              {results
                .sort((a, b) => Number(b.passes) - Number(a.passes) || a.failed.length + a.missing.length - (b.failed.length + b.missing.length))
                .map(({ row, passes, failed, missing }) => (
                  <tr key={row.symbol} className="border-t border-border">
                    <td className="py-1.5">
                      <Link href={`/fundamentals?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v != null) as [string, string][]), symbol: row.symbol })}#analysis`} className="font-mono font-semibold hover:text-accent">
                        {row.symbol}
                      </Link>
                      <span className="ms-2 text-xs text-muted">{sectorLabel(row.sector)}</span>
                    </td>
                    <td className="tabular py-1.5 text-end">{fmtMoney(row.price)}</td>
                    <td className="tabular py-1.5 text-end">{fmtPct(revenueGrowthFor(row, filters.growthBasis))}</td>
                    <td className="tabular py-1.5 text-end">{fmtPct(epsGrowthFor(row, filters.growthBasis))}</td>
                    <td className="tabular py-1.5 text-end text-xs text-muted">{filters.growthBasis === "forward" ? (row.forecastHorizonYears ? `${row.forecastHorizonYears} שנים` : "—") : "TTM"}</td>
                    <td className="tabular py-1.5 text-end">{fmtNumber(row.debtToEquity)}</td>
                    <td className="tabular py-1.5 text-end">{fmtNumber(row.forwardPE, 1)}</td>
                    <td className="py-1.5 text-xs">
                      {passes ? (
                        <Badge tone="up">✓ עוברת</Badge>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {failed.map((f) => (
                            <Badge key={f} tone="down">✗ {f}</Badge>
                          ))}
                          {missing.map((f) => (
                            <Badge key={f} tone="warn">? חסר: {f}</Badge>
                          ))}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          {passing.length === 0 ? <div className="mt-3"><EmptyState title="אף מניה לא עוברת את כל המסננים" description="הקלו על אחד המסננים או החליפו את בסיס הצמיחה." /></div> : null}
        </div>
      </Card>

      <div id="analysis" className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <h2 className="text-lg font-semibold">{symbol ? `נתונים פונדמנטליים: ${symbol}` : "נתונים פונדמנטליים של החברה"}</h2>
        <SymbolPicker action="/fundamentals#analysis" current={symbol} suggestions={rows.map((r) => r.symbol)} />
      </div>
      {symbol ? <SymbolFundamentals symbol={symbol} /> : <EmptyState title="בחרו מניה כדי לראות דוחות, תחזיות ומגזרים" description="לחצו על סימול בסורק או הקלידו אחד למעלה." />}
    </div>
  );
}

async function SymbolFundamentals({ symbol }: { symbol: string }) {
  const r = await getStockReport(symbol);
  if (r.notFound) return <EmptyState title={`אין נתונים עבור ${symbol}`} />;
  return (
    <div className="space-y-4">
      <KeyMetricsSection r={r} />
      <GrowthSection r={r} />
      <StatementsSection r={r} />
      <SegmentsSection r={r} />
      <p className="text-xs">
        <Link href={`/stocks/${encodeURIComponent(symbol)}`} className="text-accent hover:underline">
          ← לדוח המלא של {symbol}
        </Link>
      </p>
    </div>
  );
}
