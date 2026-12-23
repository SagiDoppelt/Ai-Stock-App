import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { chartableUniverse, getStockReport, getUniverseReports, normalizeSymbol } from "@/lib/services/stock-service";
import { notInPlan, visibleErrors } from "@/lib/services/coverage";
import { PatternsSection, PriceSection, TechnicalSection, VolumeSection } from "@/components/stock/analysis-sections";
import { SymbolPicker } from "@/components/stock/symbol-picker";
import { Badge, Card, CardHeader, Change, DemoBanner, Disclaimer, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { fmtNumber } from "@/lib/format";
import { getProviders } from "@/lib/providers";

export const metadata: Metadata = { title: "ניתוח טכני" };

export default function TechnicalPage(props: PageProps<"/technical">) {
  return (
    <>
      <PageHeader title="ניתוח טכני" subtitle="גרפים אינטראקטיביים, RSI / MACD / CCI שמחושבים בקוד, זיהוי תבניות לפי כללים וניתוח מחזורי מסחר." />
      <Suspense fallback={<Skeleton className="h-[520px]" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
      <Disclaimer />
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const raw = Array.isArray(sp.symbol) ? sp.symbol[0] : sp.symbol;
  const symbol = raw ? normalizeSymbol(raw) : null;
  return (
    <div className="space-y-4">
      {getProviders().mode === "demo" ? <DemoBanner /> : null}
      <SymbolPicker action="/technical" current={symbol} suggestions={await chartableUniverse()} />
      {symbol ? <SymbolTechnicals symbol={symbol} /> : <Overview />}
    </div>
  );
}

async function Overview() {
  const reports = (await getUniverseReports()).filter((r) => !r.notFound && !notInPlan(r.candles));
  const historyErrors = visibleErrors(reports.map((r) => r.candles));
  if (!reports.length) return null;
  return (
    <Card>
      <CardHeader title="סקירה טכנית של המניות במעקב" subtitle="בחרו מניה כדי לראות את הגרף המלא ולוח האינדיקטורים." />
      {historyErrors.length ? <ErrorState title="חלק מהגרפים והמדדים לא נטענו" message={historyErrors.join(" · ")} /> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-sm">
          <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className="py-1.5">מניה</th>
              <th className="py-1.5 text-end">יומי</th>
              <th className="py-1.5 text-end">RSI</th>
              <th className="py-1.5">MACD</th>
              <th className="py-1.5">תבניות שזוהו</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => (
              <tr key={r.symbol} className="border-t border-border">
                <td className="py-1.5">
                  <Link href={`/technical?symbol=${encodeURIComponent(r.symbol)}`} className="font-mono font-semibold hover:text-accent">
                    {r.symbol}
                  </Link>
                </td>
                <td className="py-1.5 text-end"><Change value={r.quote.data?.changePercent} /></td>
                <td className="tabular py-1.5 text-end">{fmtNumber(r.indicators[0]?.value, 0)}</td>
                <td className="py-1.5 text-xs">{r.indicators[1]?.signal && r.indicators[1].value != null ? SIGNAL_HE[r.indicators[1].signal] ?? r.indicators[1].signal : "—"}</td>
                <td className="py-1.5">
                  <span className="flex flex-wrap gap-1">
                    {r.patterns.filter((p) => p.detected && p.id !== "support_resistance").map((p) => (
                      <Badge key={p.id} tone={p.id === "downtrend" ? "down" : "accent"}>{p.name}</Badge>
                    ))}
                    {!r.patterns.some((p) => p.detected && p.id !== "support_resistance") ? <span className="text-xs text-muted">—</span> : null}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const SIGNAL_HE: Record<string, string> = { bullish: "חיובי", bearish: "שלילי", neutral: "ניטרלי" };

async function SymbolTechnicals({ symbol }: { symbol: string }) {
  const r = await getStockReport(symbol);
  if (r.notFound) return <EmptyState title={`אין נתונים עבור ${symbol}`} description="בדקו את הסימול. במצב דמו קיימים רק סימולים שמתחילים ב-X-." />;
  if (notInPlan(r.candles))
    return (
      <EmptyState
        title={`אין ניתוח טכני ל-${symbol}`}
        action={<Link href={`/stocks/${encodeURIComponent(symbol)}`} className="text-sm text-accent hover:underline">לעמוד המניה</Link>}
      />
    );
  return (
    <div className="space-y-4">
      <PriceSection r={r} />
      <TechnicalSection r={r} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <PatternsSection r={r} />
        <VolumeSection r={r} />
      </div>
    </div>
  );
}
