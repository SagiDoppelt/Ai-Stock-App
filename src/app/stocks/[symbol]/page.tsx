import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { visibleError } from "@/lib/services/coverage";
import { getStockReport, normalizeSymbol } from "@/lib/services/stock-service";
import { getProviders } from "@/lib/providers";
import {
  GrowthSection,
  KeyMetricsSection,
  PatternsSection,
  PriceSection, hasPriceHistory,
  SegmentsSection,
  StatementsSection,
  TechnicalSection,
  VolumeSection,
} from "@/components/stock/analysis-sections";
import { AnalystRatingCard, NewsCard, OpportunityCard, ResearchConclusionCard } from "@/components/stock/cards";
import { AiExplainButton, WatchButton } from "@/components/stock/actions";
import { Badge, ButtonLink, Card, CardHeader, Change, DataFreshness, DemoBanner, Disclaimer, EmptyState, ErrorState, LoadingCards, Skeleton } from "@/components/ui/primitives";
import { fmtMoney, fmtSigned } from "@/lib/format";
import { sectorLabel } from "@/lib/news/classify";

export async function generateMetadata(props: PageProps<"/stocks/[symbol]">): Promise<Metadata> {
  const { symbol } = await props.params;
  return { title: decodeURIComponent(symbol).toUpperCase() };
}

export default function StockPage(props: PageProps<"/stocks/[symbol]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-16" />
          <Skeleton className="h-96" />
          <LoadingCards />
        </div>
      }
    >
      <StockContent params={props.params} />
    </Suspense>
  );
}

async function StockContent({ params }: { params: Promise<{ symbol: string }> }) {
  await connection();
  const raw = (await params).symbol;
  const symbol = normalizeSymbol(raw);
  const mode = getProviders().mode;
  if (!symbol)
    return <EmptyState title="טיקר לא תקין" description={`“${decodeURIComponent(raw)}” אינו סימול מניה תקין.`} action={<ButtonLink href="/discover">לסינון מניות</ButtonLink>} />;
  const r = await getStockReport(symbol);
  if (r.notFound)
    return (
      <EmptyState
        title={`לא נמצאו נתונים עבור ${symbol}`}
        description={
          mode === "demo"
            ? "מצב הדמו כולל רק חברות בדיוניות שהטיקר שלהן מתחיל ב-“X-” (למשל X-CHIP). כדי לחקור טיקרים אמיתיים, הגדר מפתחות של ספקי נתונים."
            : "בדוק את סימול המניה. נתמכות רק מניות שנסחרות בארה״ב."
        }
        action={<ButtonLink href="/discover">לסינון מניות</ButtonLink>}
      />
    );
  const q = r.quote.data;
  const p = r.profile.data;
  const consensusError = visibleError(r.consensus);
  const earningsError = visibleError(r.earnings);
  return (
    <div className="space-y-4">
      {r.mode === "demo" ? <DemoBanner /> : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{p?.name ?? symbol}</h1>
            <Badge>{symbol}</Badge>
            {p?.exchange ? <Badge>{p.exchange}</Badge> : null}
            {p?.sector ? <Badge tone="accent">{sectorLabel(p.sector)}</Badge> : null}
          </div>
          {q ? (
            <div className="mt-1 flex flex-wrap items-baseline gap-3">
              <span className="tabular text-3xl font-semibold">{fmtMoney(q.price)}</span>
              <span className="tabular text-sm text-muted">{fmtSigned(q.change)}</span>
              <Change value={q.changePercent} className="text-sm" />
              <DataFreshness meta={q.meta} />
            </div>
          ) : (
            <ErrorState title="הציטוט לא זמין" message={r.quote.error ?? "לא התקבל ציטוט."} />
          )}
          {p?.description ? <p className="mt-2 max-w-3xl text-sm text-muted">{p.description}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <WatchButton symbol={symbol} />
          <ButtonLink href={`/fundamentals?symbol=${encodeURIComponent(symbol)}`} variant="ghost">
            ניתוח פונדמנטלי
          </ButtonLink>
          {hasPriceHistory(r) ? (
            <ButtonLink href={`/technical?symbol=${encodeURIComponent(symbol)}`} variant="ghost">
              ניתוח טכני
            </ButtonLink>
          ) : null}
        </div>
      </div>

      {hasPriceHistory(r) ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <PriceSection r={r} />
          </div>
          <ResearchConclusionCard score={r.score} />
        </div>
      ) : (
        <ResearchConclusionCard score={r.score} />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="חוזקות" subtitle="מתוך קטגוריות הניקוד והתבניות שזוהו." />
          {r.strengths.length ? (
            <ul className="list-disc space-y-1 ps-4 text-sm">{r.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
          ) : (
            <p className="text-sm text-muted">אף קטגוריה לא קיבלה 70 ומעלה ולא זוהתה תבנית חיובית.</p>
          )}
        </Card>
        <Card>
          <CardHeader title="סיכונים" subtitle="קטגוריות חלשות ומינוף." />
          {r.risks.length ? (
            <ul className="list-disc space-y-1 ps-4 text-sm">{r.risks.map((s) => <li key={s}>{s}</li>)}</ul>
          ) : (
            <p className="text-sm text-muted">אין דגלי סיכון לפי הכללים. זה לא אומר שהמניה בסיכון נמוך.</p>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="סיכום מחקר בעזרת AI" subtitle="אופציונלי. נכתב רק מהנתונים שבעמוד הזה, והמספרים מגיעים מקוד דטרמיניסטי." />
        <AiExplainButton endpoint="/api/ai/explain" body={{ type: "stock", symbol }} label="יצירת סיכום מחקר בעזרת AI" />
      </Card>

      {r.opportunities.length ? (
        <div>
          <h2 className="mb-2 text-sm font-semibold">אותות פעילים עבור {symbol}</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {r.opportunities.map((o) => <OpportunityCard key={o.id} o={o} />)}
          </div>
        </div>
      ) : null}

      <KeyMetricsSection r={r} />
      <GrowthSection r={r} />
      <StatementsSection r={r} />
      <SegmentsSection r={r} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {consensusError || r.consensus.data ? <Card>
          <CardHeader title="דירוגי אנליסטים ומחירי יעד" />
          {consensusError ? <ErrorState message={consensusError} /> : null}
          <AnalystRatingCard c={r.consensus.data} price={q?.price ?? null} />
        </Card> : null}
        {earningsError || r.earnings.data.length ? <Card>
          <CardHeader title="היסטוריית דוחות רבעוניים" subtitle="רווח למניה מדווח מול תחזית הקונצנזוס." />
          {earningsError ? <ErrorState message={earningsError} /> : null}
          {r.earnings.data.length ? (
            <table className="w-full text-xs">
              <thead className="text-start text-muted">
                <tr>
                  <th className="py-1">תאריך</th>
                  <th className="py-1 text-end">תחזית EPS</th>
                  <th className="py-1 text-end">EPS בפועל</th>
                  <th className="py-1 text-end">הפתעה</th>
                </tr>
              </thead>
              <tbody>
                {[...r.earnings.data].reverse().slice(0, 8).map((e) => {
                  const s = e.epsActual != null && e.epsEstimate ? (e.epsActual - e.epsEstimate) / Math.abs(e.epsEstimate) : null;
                  return (
                    <tr key={e.date} className="border-t border-border">
                      <td className="py-1">{e.date}</td>
                      <td className="tabular py-1 text-end">{fmtMoney(e.epsEstimate)}</td>
                      <td className="tabular py-1 text-end">{fmtMoney(e.epsActual)}</td>
                      <td className="py-1 text-end">{s != null ? <Change value={s * 100} /> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
        </Card> : null}
      </div>

      <TechnicalSection r={r} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <PatternsSection r={r} />
        <VolumeSection r={r} />
      </div>

      <Card>
        <CardHeader title={`חדשות על ${symbol}`} subtitle="30 הימים האחרונים." action={<Link href="/news" className="text-xs text-accent hover:underline">לכל חדשות השוק</Link>} />
        {r.news.error ? <ErrorState message={r.news.error} /> : null}
        {!r.news.error && !r.news.data.length ? <EmptyState title="אין חדשות אחרונות" /> : null}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {r.news.data.slice(0, 8).map((n) => <NewsCard key={n.id} n={n} />)}
        </div>
      </Card>
      <Disclaimer />
    </div>
  );
}
