import { PriceOnlyList } from "@/components/portfolio/price-only-list";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getIndices, getMarketNews, getOpportunities, getUpcomingEarnings, sectorMoves } from "@/lib/services/market-service";
import { getSessionUser } from "@/lib/auth";
import { getPortfolioView, getWatchlistsWithQuotes } from "@/lib/services/user-service";
import { getProviders } from "@/lib/providers";
import { coveredReports } from "@/lib/services/coverage";
import { reportToScreenerRow } from "@/lib/services/stock-service";
import { MarketIndexCard, NewsCard, OpportunityCard } from "@/components/stock/cards";
import { Badge, ButtonLink, Card, CardHeader, Change, DemoBanner, Disclaimer, EmptyState, ErrorState, LoadingCards, PageHeader, Skeleton, Stat } from "@/components/ui/primitives";
import { fmtMoney, fmtPct, fmtDate, ltr } from "@/lib/format";
import { marketStatus } from "@/lib/market/calendar";
import { CATEGORY_LABELS, sectorLabel } from "@/lib/news/classify";
import { SCORE_STATUS_LABELS } from "@/lib/calc/scoring";

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="סקירת שוק" subtitle="מדדים, תקציר יומי, חדשות חמות ורעיונות למחקר. תצוגה מתקדמת." />
      <Suspense fallback={null}>
        <DemoNotice />
      </Suspense>
      <Suspense fallback={<LoadingCards />}>
        <MarketOverview />
      </Suspense>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          <Suspense fallback={<Skeleton className="h-64" />}>
            <MarketBrief />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-72" />}>
            <StocksToResearch />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-96" />}>
            <BreakingNews />
          </Suspense>
        </div>
        <div className="flex flex-col gap-4">
          <Suspense fallback={<Skeleton className="h-60" />}>
            <PortfolioSnapshot />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-60" />}>
            <WatchlistWidget />
          </Suspense>
        </div>
      </div>
      <Disclaimer />
    </>
  );
}

async function DemoNotice() {
  await connection();
  return getProviders().mode === "demo" ? <DemoBanner /> : null;
}

async function MarketOverview() {
  await connection();
  const ix = await getIndices();
  if (ix.error) return <ErrorState title="נתוני המדדים לא זמינים" message={ix.error} />;
  if (!ix.data.length) return null;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="סקירת שוק">
      {ix.data.map((q) => (
        <MarketIndexCard key={q.symbol} q={q} />
      ))}
    </div>
  );
}

async function MarketBrief() {
  await connection();
  const status = marketStatus(new Date());
  const [ix, news, opp, earnings] = await Promise.all([getIndices(), getMarketNews(), getOpportunities(), getUpcomingEarnings(5)]);
  const sectors = sectorMoves(opp.reports);
  const up = ix.data.filter((i) => i.changePercent > 0).length;
  const important = news.data.filter((n) => ["geopolitics", "macro", "earnings", "mergers_acquisitions"].includes(n.category)).slice(0, 4);
  return (
    <Card>
      <CardHeader
        title="תקציר השוק היומי"
        subtitle={`נבנה מנתוני הספקים · ${status.label} · ${fmtDate(status.nyDate)}`}
        action={<ButtonLink href="/reports" variant="ghost">לדוחות המלאים</ButtonLink>}
      />
      {ix.error && news.error ? (
        <ErrorState message="אין כרגע מספיק נתונים כדי לבנות תקציר." />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            {ix.data.length ? (
              <>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">מה קרה</h3>
              <p className="mb-3 text-sm">
                {up} מתוך {ix.data.length} המדדים המרכזיים בעלייה.{" "}
                {ix.data.map((i, k) => (
                  <span key={i.symbol}>
                    {k ? ", " : ""}
                    {i.name.replace(/ \(.*\)/, "")} <Change value={i.changePercent} />
                  </span>
                ))}
                .
              </p>
              </>
            ) : null}
            {sectors.length ? (
              <>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">סקטורים בולטים (מניות במעקב)</h3>
              <ul className="space-y-0.5 text-sm">
                {[...sectors.slice(0, 2), ...sectors.slice(-2)]
                  .filter((s, i, a) => a.findIndex((x) => x.sector === s.sector) === i)
                  .map((s) => (
                    <li key={s.sector} className="flex justify-between">
                      <span>{sectorLabel(s.sector)}</span>
                      <Change value={s.avgChange} />
                    </li>
                  ))}
              </ul>
              </>
            ) : null}
          </div>
          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">אירועים משמעותיים</h3>
            {important.length ? (
              <ul className="space-y-1 text-sm">
                {important.map((n) => (
                  <li key={n.id} className="leading-snug">
                    <Badge tone="accent">{CATEGORY_LABELS[n.category]}</Badge> {n.headline}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{news.error ?? "לא נמצאו אירועים משמעותיים בחדשות האחרונות."}</p>
            )}
            <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">בקרוב</h3>
            {earnings.data.length ? (
              <p className="text-sm">
                דוחות רבעוניים: {earnings.data.slice(0, 6).map((e) => `${ltr(e.symbol)} (${fmtDate(e.date)})`).join(", ")}
              </p>
            ) : (
              <p className="text-sm text-muted">{earnings.error ?? "אין דוחות רבעוניים בימים הקרובים בנתונים הזמינים."}</p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

async function StocksToResearch() {
  await connection();
  const { scan, reports } = await getOpportunities();
  const ranked = coveredReports(reports)
    .filter((r) => r.score.overall != null)
    .sort((a, b) => (b.score.overall ?? 0) - (a.score.overall ?? 0))
    .slice(0, 6);
  return (
    <Card>
      <CardHeader
        title="מניות למחקר"
        subtitle="מדורגות לפי ציון המחקר השקוף והאותות הפעילים. אלה לא המלצות קנייה."
        action={<ButtonLink href="/discover" variant="ghost">לסינון מניות</ButtonLink>}
      />
      {ranked.length === 0 ? (
        <EmptyState title="לא ניתן היה לדרג אף מניה" description="ספקי הנתונים החזירו מעט מדי נתונים לחישוב ציונים." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
              <tr>
                <th className="py-1.5 pe-2">מניה</th>
                <th className="py-1.5 pe-2 text-end">מחיר</th>
                <th className="py-1.5 pe-2 text-end">יומי</th>
                <th className="py-1.5 pe-2 text-end">ציון</th>
                <th className="py-1.5">למה נבחרה</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => {
                const row = reportToScreenerRow(r);
                const signal = scan.opportunities.find((o) => o.symbol === r.symbol && o.direction === "potential_tailwind");
                return (
                  <tr key={r.symbol} className="border-t border-border">
                    <td className="py-2 pe-2">
                      <Link href={`/stocks/${encodeURIComponent(r.symbol)}`} className="font-mono font-semibold hover:text-accent">
                        {r.symbol}
                      </Link>
                      <div className="max-w-[12rem] truncate text-xs text-muted">{row.name}</div>
                    </td>
                    <td className="tabular py-2 pe-2 text-end">{fmtMoney(row.price)}</td>
                    <td className="py-2 pe-2 text-end">
                      <Change value={row.changePercent} />
                    </td>
                    <td className="py-2 pe-2 text-end">
                      <span className="tabular font-semibold">{r.score.overall}</span>
                      <div className="text-[10px] text-muted">{SCORE_STATUS_LABELS[r.score.status]}</div>
                    </td>
                    <td className="py-2 text-xs text-muted">{signal?.title ?? r.score.reasons[0] ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {scan.opportunities.length ? (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">אותות ההזדמנות המובילים</h3>
            <Link href="/opportunities" className="text-xs text-accent hover:underline">
              לכל {scan.opportunities.length} האותות ←
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {scan.opportunities.slice(0, 4).map((o) => (
              <OpportunityCard key={o.id} o={o} compact />
            ))}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

async function BreakingNews() {
  await connection();
  const news = await getMarketNews();
  return (
    <Card>
      <CardHeader title="חדשות חמות" subtitle="הכותרות הפיננסיות האחרונות, מסווגות לפי קטגוריה ואמינות." action={<ButtonLink href="/news" variant="ghost">לכל החדשות</ButtonLink>} />
      {news.error ? <ErrorState title="החדשות לא זמינות" message={news.error} /> : null}
      {!news.error && !news.data.length ? <EmptyState title="אין חדשות זמינות" /> : null}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {news.data.slice(0, 6).map((n) => (
          <NewsCard key={n.id} n={n} />
        ))}
      </div>
    </Card>
  );
}

async function PortfolioSnapshot() {
  await connection();
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return (
      <Card>
        <CardHeader title="תמונת מצב של התיק" />
        <ErrorState message="אין גישה למסד הנתונים, ולכן אי אפשר לטעון את נתוני התיק." />
      </Card>
    );
  }
  if (!user)
    return (
      <Card>
        <CardHeader title="תמונת מצב של התיק" />
        <EmptyState title="התחבר כדי לעקוב אחרי התיק שלך" description="נתוני התיק פרטיים ונשמרים לכל משתמש בנפרד." action={<ButtonLink href="/sign-in?next=/portfolio">התחברות</ButtonLink>} />
      </Card>
    );
  const view = await getPortfolioView(user.id);
  if (!view.selected)
    return (
      <Card>
        <CardHeader title="תמונת מצב של התיק" />
        <EmptyState title="עדיין אין תיק" description="הוסיפו את המניה הראשונה: רק שם ומחיר קנייה." action={<ButtonLink href="/portfolio">הוספת מניה</ButtonLink>} />
      </Card>
    );
  const s = view.summary;
  return (
    <Card>
      <CardHeader title="תמונת מצב של התיק" subtitle={view.selected.name} action={<ButtonLink href="/portfolio" variant="ghost">פתיחה</ButtonLink>} />
      {s ? (
        <>
          <PriceOnlyList rows={s.priceOnly} />
          {s.positions.length || !s.priceOnly.length ? <><div className="grid grid-cols-2 gap-2">
            <Stat label="שווי" value={fmtMoney(s.totalMarketValue)} />
            <Stat label="רווח/הפסד לא ממומש" value={<span className={(s.unrealizedPnl ?? 0) >= 0 ? "text-up" : "text-down"}>{fmtMoney(s.unrealizedPnl)}</span>} />
            <Stat label="תשואה כוללת" value={fmtPct(s.totalReturnPct, 2, true)} />
            <Stat label="רווח/הפסד ממומש" value={fmtMoney(s.realizedPnl)} />
          </div>
          <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">האחזקות הגדולות</h3>
          <ul className="space-y-1 text-sm">
            {s.positions.slice(0, 4).map((p) => (
              <li key={p.symbol} className="flex justify-between">
                <span className="font-mono">{p.symbol}</span>
                <span className="tabular text-muted">{fmtPct(p.weight)}</span>
              </li>
            ))}
          </ul>
          <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">חשיפה לסקטורים</h3>
          <ul className="space-y-1 text-sm">
            {s.sectorExposure.slice(0, 4).map((x) => (
              <li key={x.sector} className="flex justify-between">
                <span>{sectorLabel(x.sector)}</span>
                <span className="tabular text-muted">{fmtPct(x.weight)}</span>
              </li>
            ))}
          </ul></> : null}
        </>
      ) : (
        <ErrorState message={view.priceError ?? "לא ניתן היה לחשב את שווי התיק."} />
      )}
    </Card>
  );
}

async function WatchlistWidget() {
  await connection();
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return null;
  }
  if (!user)
    return (
      <Card>
        <CardHeader title="רשימת מעקב" />
        <EmptyState title="התחבר כדי לנהל רשימת מעקב" action={<ButtonLink href="/sign-in?next=/watchlist">התחברות</ButtonLink>} />
      </Card>
    );
  const { lists, quotes } = await getWatchlistsWithQuotes(user.id);
  const items = lists.flatMap((l) => l.items);
  return (
    <Card>
      <CardHeader title="רשימת מעקב" action={<ButtonLink href="/watchlist" variant="ghost">ניהול</ButtonLink>} />
      {!items.length ? (
        <EmptyState title="רשימת המעקב ריקה" description="לחץ על “+ רשימת מעקב” בעמוד של מניה, או הוסף סימולים בעמוד רשימת המעקב." />
      ) : (
        <ul className="divide-y divide-border text-sm">
          {items.slice(0, 8).map((i) => (
            <li key={i.id} className="flex items-center justify-between py-1.5">
              <Link href={`/stocks/${encodeURIComponent(i.symbol)}`} className="font-mono font-semibold hover:text-accent">
                {i.symbol}
              </Link>
              <span className="flex items-center gap-3">
                <span className="tabular">{fmtMoney(quotes[i.symbol]?.price)}</span>
                <Change value={quotes[i.symbol]?.changePercent} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
