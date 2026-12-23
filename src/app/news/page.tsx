import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { getMarketNews } from "@/lib/services/market-service";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { getPreferences } from "@/lib/db/repo";
import { NewsCard } from "@/components/stock/cards";
import { AiExplainButton } from "@/components/stock/actions";
import { DemoBanner, Disclaimer, EmptyState, ErrorState, LoadingCards, PageHeader, cx } from "@/components/ui/primitives";
import { CATEGORY_LABELS, SECTORS, sectorLabel } from "@/lib/news/classify";
import type { NewsCategory, NewsItem } from "@/lib/types/market";

export const metadata: Metadata = { title: "חדשות שוק" };

const CATEGORIES: NewsCategory[] = ["geopolitics", "mergers_acquisitions", "index_changes", "earnings", "macro", "company", "other"];
const BROAD: NewsCategory[] = ["geopolitics", "macro"];

export default function NewsPage(props: PageProps<"/news">) {
  return (
    <>
      <PageHeader
        title="חדשות שוק"
        subtitle="כותרות מממשקי חדשות מורשים, מסווגות לפי קטגוריה, סקטורים מושפעים ואמינות (מקור רשמי, דווח בתקשורת, או לא מאומת / ספקולטיבי). תחומי העניין שלך בהגדרות קובעים את סדר הפיד, וחדשות גיאופוליטיות ומאקרו כלל-שוקיות תמיד מוצגות. חדשות מספקים אמיתיים מגיעות באנגלית, ואפשר לקבל ניתוח בעברית בכפתור ה-AI."
      />
      <Suspense fallback={<LoadingCards count={6} height="h-32" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
      <Disclaimer />
    </>
  );
}

async function interestsForUser(): Promise<string[]> {
  try {
    const user = await getSessionUser();
    if (!user) return [];
    const prefs = await getPreferences(await getDb(), user.id);
    return [...prefs.interests, ...prefs.favoriteSectors, ...prefs.favoriteSymbols];
  } catch {
    return [];
  }
}

function relevance(n: NewsItem, interests: string[]) {
  const set = new Set(interests.map((s) => s.toLowerCase()));
  let score = 0;
  if (n.sectors.some((s) => set.has(s.toLowerCase()))) score += 2;
  if (n.relatedSymbols.some((s) => set.has(s.toLowerCase()))) score += 3;
  if (BROAD.includes(n.category)) score += 1;
  return score;
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const category = CATEGORIES.includes(sp.category as NewsCategory) ? (sp.category as NewsCategory) : null;
  const sector = SECTORS.includes(sp.sector as (typeof SECTORS)[number]) ? (sp.sector as string) : null;
  const [news, interests] = await Promise.all([getMarketNews(), interestsForUser()]);
  let items = news.data.filter((n) => (!category || n.category === category) && (!sector || n.sectors.includes(sector)));
  if (interests.length && !category && !sector) items = [...items].sort((a, b) => relevance(b, interests) - relevance(a, interests) || (a.publishedAt < b.publishedAt ? 1 : -1));
  const href = (c: string | null, s: string | null) => `/news?${new URLSearchParams({ ...(c ? { category: c } : {}), ...(s ? { sector: s } : {}) })}`;
  return (
    <div className="space-y-3">
      {news.data.some((n) => n.meta.isDemo) ? <DemoBanner /> : null}
      <div className="flex flex-wrap gap-1.5" aria-label="סינון לפי קטגוריה">
        <Link href={href(null, sector)} className={cx("rounded-lg border px-2.5 py-1 text-xs", !category ? "border-accent bg-accent/15" : "border-border text-muted hover:text-text")}>
          הכול
        </Link>
        {CATEGORIES.map((c) => (
          <Link key={c} href={href(c, sector)} className={cx("rounded-lg border px-2.5 py-1 text-xs", category === c ? "border-accent bg-accent/15" : "border-border text-muted hover:text-text")}>
            {CATEGORY_LABELS[c]} <span className="text-muted">({news.data.filter((n) => n.category === c).length})</span>
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-label="סינון לפי סקטור">
        <Link href={href(category, null)} className={cx("rounded-md border px-2 py-0.5 text-[11px]", !sector ? "border-accent" : "border-border text-muted hover:text-text")}>
          כל הסקטורים
        </Link>
        {SECTORS.map((s) => (
          <Link key={s} href={href(category, s)} className={cx("rounded-md border px-2 py-0.5 text-[11px]", sector === s ? "border-accent" : "border-border text-muted hover:text-text")}>
            {sectorLabel(s)}
          </Link>
        ))}
      </div>
      {interests.length && !category && !sector ? <p className="text-xs text-muted">מסודר לפי תחומי העניין שלך: {interests.slice(0, 8).map((x) => sectorLabel(x)).join(", ")}.</p> : null}
      {news.error ? <ErrorState title="החדשות לא זמינות" message={news.error} /> : null}
      {!news.error && !items.length ? <EmptyState title="אין חדשות שתואמות לסינון" /> : null}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {items.slice(0, 60).map((n) => (
          <NewsCard key={n.id} n={n} explain={<AiExplainButton endpoint="/api/ai/explain" body={{ type: "news", newsId: n.id }} label="ניתוח ההשפעה" />} />
        ))}
      </div>
    </div>
  );
}
