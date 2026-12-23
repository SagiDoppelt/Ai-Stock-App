import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { getOpportunities } from "@/lib/services/market-service";
import { OpportunityCard } from "@/components/stock/cards";
import { AiExplainButton } from "@/components/stock/actions";
import { Card, CardHeader, DemoBanner, Disclaimer, EmptyState, ErrorState, LoadingCards, PageHeader, cx } from "@/components/ui/primitives";
import type { OpportunityKind } from "@/lib/opportunities/engine";
import { fmtDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "הזדמנויות" };

const TABS: { id: "all" | OpportunityKind; label: string; description: string }[] = [
  { id: "all", label: "כל האותות", description: "כל רעיונות המחקר הפעילים, מהחזק לחלש." },
  { id: "earnings", label: "דוחות", description: "הפתעות ברווחים, האצה בהכנסות והרחבת מרווחים מתוך התוצאות המדווחות." },
  { id: "fundamental", label: "פונדמנטלי", description: "צמיחה צפויה בתמחור סביר (לפי הערכות אנליסטים)." },
  { id: "technical", label: "גרפים", description: "פריצות, תחתיות כפולות, חציות MACD, תיקונים במכירת יתר, זינוקי נפח ושבירות." },
  { id: "geopolitical", label: "גיאופוליטיקה ומאקרו", description: "חדשות שתואמות לנושאים מתועדים, ונבדקות מול תגובת הסקטור בפועל." },
];

export default function OpportunitiesPage(props: PageProps<"/opportunities">) {
  return (
    <>
      <PageHeader
        title="מכ״ם הזדמנויות"
        subtitle="רעיונות מחקר שזוהו בדוחות כספיים, בגרפי מחירים ובחדשות גיאופוליטיות ומאקרו. לכל רעיון מוצגים הכלל שהפעיל אותו, הראיות, המקורות והסיכונים. אלה נקודות פתיחה למחקר, לא המלצות קנייה או מכירה."
      />
      <Suspense fallback={<LoadingCards count={6} height="h-48" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
      <Disclaimer />
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const tab = (TABS.find((t) => t.id === sp.kind)?.id ?? "all") as (typeof TABS)[number]["id"];
  const direction = sp.direction === "potential_tailwind" || sp.direction === "potential_headwind" ? sp.direction : null;
  const { scan, newsError, dataErrors } = await getOpportunities();
  const list = scan.opportunities.filter((o) => (tab === "all" || o.kind === tab) && (!direction || o.direction === direction));
  const counts = Object.fromEntries(TABS.map((t) => [t.id, t.id === "all" ? scan.opportunities.length : scan.opportunities.filter((o) => o.kind === t.id).length]));
  const isDemo = scan.opportunities.some((o) => o.isDemo);
  const href = (k: string, d: string | null) => `/opportunities?${new URLSearchParams({ ...(k !== "all" ? { kind: k } : {}), ...(d ? { direction: d } : {}) })}`;
  return (
    <div className="space-y-4">
      {isDemo ? <DemoBanner /> : null}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="סוג האות">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={href(t.id, direction)}
            role="tab"
            aria-selected={tab === t.id}
            className={cx("rounded-lg border px-3 py-1.5 text-sm", tab === t.id ? "border-accent bg-accent/15 text-text" : "border-border text-muted hover:text-text")}
          >
            {t.label} <span className="tabular text-xs text-muted">({counts[t.id]})</span>
          </Link>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {[
          [null, "שני הכיוונים"],
          ["potential_tailwind", "▲ רוח גבית"],
          ["potential_headwind", "▼ רוח נגדית"],
        ].map(([d, label]) => (
          <Link key={label} href={href(tab, d)} className={cx("rounded-lg border px-2.5 py-1.5 text-xs", direction === d ? "border-accent text-text" : "border-border text-muted hover:text-text")}>
            {label}
          </Link>
        ))}
      </div>
      <p className="text-xs text-muted">
        {TABS.find((t) => t.id === tab)?.description} נסרקו {scan.scannedSymbols} מניות ו-{scan.scannedNews} ידיעות · {fmtDateTime(scan.generatedAt)}.
      </p>
      {newsError ? <ErrorState title="פיד החדשות לא זמין, ולכן ייתכן שחסרים אותות גיאופוליטיים" message={newsError} /> : null}
      {dataErrors.length ? <ErrorState title="חלק מנתוני השוק לא נטענו" message={dataErrors.join(" · ")} /> : null}
      {list.length === 0 ? (
        <EmptyState title="אין אותות שתואמים לסינון" description="אף כלל לא הופעל בקטגוריה הזו עם הנתונים הזמינים כרגע." />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {list.map((o) => (
            <div key={o.id}>
              <OpportunityCard o={o} />
              <div className="-mt-1 px-1">
                <AiExplainButton endpoint="/api/ai/explain" body={{ type: "opportunity", opportunityId: o.id }} label="הסבר את הרעיון" />
              </div>
            </div>
          ))}
        </div>
      )}
      <Card>
        <CardHeader title="איך האותות עובדים" />
        <ul className="list-disc space-y-1 ps-4 text-xs text-muted">
          <li>כל אות נוצר מכלל מתועד בקוד (אפשר לפתוח “הכלל והסיכונים” בכל כרטיס). שום דבר לא נוצר על ידי AI.</li>
          <li>עוצמת האות (0–100) מודדת כמה רחוק מעבר לסף הכלל הופעל. זו לא הסתברות לרווח.</li>
          <li>אותות גיאופוליטיים ממפים חדשות לנטיות היסטוריות של סקטורים, ומראים אם תנועת המחיר בפועל מאז הכתבה הראשונה מאשרת את הנושא או סותרת אותו.</li>
          <li>שמועות ודיווחים בנוסח “גורמים המעורים בפרטים” מסומנים כלא מאומתים ותורמים פחות לעוצמה.</li>
        </ul>
      </Card>
    </div>
  );
}
