import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { getSessionUser } from "@/lib/auth";
import type { ReportContent } from "@/lib/reports/generator";
import { GenerateReportButtons } from "@/components/portfolio/generate-report";
import { SafeMarkdown } from "@/components/stock/actions";
import { AiInsight } from "@/components/ai-insight";
import { parseInsight } from "@/lib/ai/insight";
import { Badge, Card, CardHeader, Change, Disclaimer, EmptyState, ErrorState, PageHeader, Skeleton, cx } from "@/components/ui/primitives";
import { fmtDateTime, fmtNumber } from "@/lib/format";
import { marketStatus } from "@/lib/market/calendar";
import { CATEGORY_LABELS, sectorLabel } from "@/lib/news/classify";
import type { NewsCategory } from "@/lib/types/market";

export const metadata: Metadata = { title: "דוחות שוק" };

export default function ReportsPage(props: PageProps<"/reports">) {
  return (
    <>
      <PageHeader
        title="דוחות שוק"
        subtitle="סיכומים לפני פתיחת המסחר בבורסה האמריקאית ואחרי סגירתו."
      />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
      <Disclaimer />
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const status = marketStatus(new Date());
  let reports, user;
  try {
    const db = await getDb();
    [reports, user] = await Promise.all([repo.listReports(db, 30), getSessionUser()]);
  } catch {
    return <ErrorState title="מסד הנתונים לא זמין" message="לא ניתן לטעון את הדוחות השמורים." />;
  }
  const selected = reports.find((r) => r.id === sp.id) ?? reports[0] ?? null;
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
      <div className="space-y-3">
        <Card>
          <CardHeader title="מצב המסחר" subtitle={`${status.label} · ${status.nyTime} שעון ניו יורק · ${status.nyDate}`} />
          {user ? <GenerateReportButtons /> : <p className="text-xs text-muted"><Link href="/sign-in?next=/reports" className="text-accent hover:underline">התחברו</Link> כדי ליצור דוח לפי בקשה.</p>}
          <p className="mt-3 text-[11px] text-muted">הרצות מתוזמנות: לפני הפתיחה בין 08:00 ל-09:29 שעון ניו יורק, ואחרי הסגירה החל מ-30 דקות אחרי סיום המסחר, בימי מסחר בלבד.</p>
        </Card>
        <Card>
          <CardHeader title="ארכיון" />
          {!reports.length ? <p className="text-xs text-muted">אין עדיין דוחות.</p> : null}
          <ul className="space-y-1">
            {reports.map((r) => (
              <li key={r.id}>
                <Link href={`/reports?id=${r.id}`} className={cx("block rounded-md px-2 py-1.5 text-xs", selected?.id === r.id ? "bg-accent/15 text-text" : "text-muted hover:bg-surface-2 hover:text-text")}>
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <div className="xl:col-span-3">
        {selected ? <ReportView report={selected} /> : <EmptyState title="עדיין לא נוצרו דוחות" description="צרו דוח עכשיו, או הגדירו את התזמון (ראו DEPLOYMENT.md)." />}
      </div>
    </div>
  );
}

function ReportView({ report }: { report: Awaited<ReturnType<typeof repo.listReports>>[number] }) {
  const c = report.content as ReportContent;
  const insight = report.aiNarrative ? parseInsight(report.aiNarrative) : null;
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold">{report.title}</h2>
          {report.isDemo ? <Badge tone="warn">נתוני דמו</Badge> : null}
          <span className="text-xs text-muted">נוצר {fmtDateTime(c.generatedAt)}</span>
        </div>
        {c.gaps.length ? (
          <ul className="mt-2 list-disc ps-4 text-xs text-warn">
            {c.gaps.map((g) => <li key={g}>{g}</li>)}
          </ul>
        ) : null}
      </Card>
      <Card>
        <CardHeader title="סיכום AI" subtitle={report.aiModel ? `נכתב על ידי ${report.aiModel} על סמך החלקים שלמטה` : undefined} />
        {insight ? <AiInsight insight={insight} /> : report.aiNarrative ? <SafeMarkdown text={report.aiNarrative} /> : <p className="text-xs text-muted">אין סיכום AI: לא הוגדר מפתח לספק AI כשהדוח נוצר. כל החלקים שלמטה עדיין מלאים.</p>}
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {c.indices.length ? <Card>
          <CardHeader title="מדדים" />
          <ul className="space-y-1 text-sm">
            {c.indices.map((i) => (
              <li key={i.name} className="flex justify-between">
                <span>{i.name}</span>
                <span className="flex gap-3"><span className="tabular">{fmtNumber(i.price)}</span><Change value={i.changePercent} /></span>
              </li>
            ))}
          </ul>
        </Card> : null}
        {c.sectors.length ? <Card>
          <CardHeader title="סקטורים (מניות במעקב)" />
          <ul className="space-y-1 text-sm">
            {c.sectors.map((s) => (
              <li key={s.sector} className="flex justify-between"><span>{sectorLabel(s.sector)} <span className="text-xs text-muted">({s.count})</span></span><Change value={s.avgChange} /></li>
            ))}
          </ul>
        </Card> : null}
        {c.movers.length ? <Card>
          <CardHeader title="תנועות בולטות" />
          <ul className="space-y-1 text-sm">
            {c.movers.map((m) => (
              <li key={m.symbol} className="flex justify-between"><Link href={`/stocks/${encodeURIComponent(m.symbol)}`} className="font-mono hover:text-accent">{m.symbol}</Link><Change value={m.changePercent} /></li>
            ))}
          </ul>
        </Card> : null}
        <Card>
          <CardHeader title="דוחות כספיים ומה לעקוב אחריו" />
          <ul className="list-disc space-y-1 ps-4 text-sm">
            {c.watchNext.length ? c.watchNext.map((w) => <li key={w}>{w}</li>) : <li className="text-muted">אין אירועים מתוכננים בנתונים הזמינים.</li>}
          </ul>
        </Card>
      </div>
      {c.headlines.length ? <Card>
        <CardHeader title="כותרות מרכזיות" />
        <ul className="space-y-2 text-sm">
          {c.headlines.map((h) => (
            <li key={h.headline}>
              <Badge tone="accent">{CATEGORY_LABELS[h.category as NewsCategory] ?? h.category}</Badge> {h.url ? <a href={h.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{h.headline}</a> : h.headline}
              <span className="text-xs text-muted"> — {h.source}, {fmtDateTime(h.publishedAt)}{h.reliability === "unverified" ? " · לא מאומת" : ""}</span>
            </li>
          ))}
        </ul>
      </Card> : null}
      {c.opportunities.length ? <Card>
        <CardHeader title="אותות הזדמנות בזמן הדוח" />
        <ul className="space-y-1 text-sm">
          {c.opportunities.map((o) => (
            <li key={o.title} className="flex justify-between gap-3"><span>{o.title}</span><span className="tabular text-xs text-muted">{o.strength}/100</span></li>
          ))}
        </ul>
      </Card> : null}
    </div>
  );
}
