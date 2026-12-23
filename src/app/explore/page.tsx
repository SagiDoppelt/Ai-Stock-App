import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { getProviders } from "@/lib/providers";
import { refreshContent } from "@/lib/services/content-service";
import { TOPICS, TOPIC_BY_ID, companiesForTopic, topicLabel } from "@/lib/personalization/topics";
import { SECTORS, sectorLabel } from "@/lib/news/classify";
import { FeedItem, type FeedEntry } from "@/components/feed/feed-item";
import { TopicPicker } from "@/components/feed/topic-actions";
import { Card, CardHeader, DemoBanner, EmptyState, PageHeader, Skeleton, buttonClass, inputClass } from "@/components/ui/primitives";
import type { ContentItem } from "@/lib/content/model";
import type { Vote } from "@/lib/personalization/learning";

export const metadata: Metadata = { title: "גילוי" };

export default function ExplorePage(props: PageProps<"/explore">) {
  return (
    <>
      <PageHeader title="גילוי" subtitle="חפשו חברות, עברו על נושאים ותעשיות, וקראו חדשות ודוחות אחרונים." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const q = one(sp.q)?.trim().slice(0, 40) ?? "";
  const topicId = one(sp.topic);
  const topic = topicId ? TOPIC_BY_ID[topicId] : undefined;
  const p = getProviders();
  const demo = p.mode === "demo";
  const user = await getSessionUser().catch(() => null);
  const db = await getDb();
  await refreshContent([]).catch(() => null);
  const [items, votes, interests] = await Promise.all([
    prepo.listRecentContent(db, { days: 30, isDemo: demo, limit: 300 }),
    user ? prepo.getFeedbackMap(db, user.id) : Promise.resolve({} as Record<string, Vote>),
    user ? prepo.listInterests(db, user.id) : Promise.resolve([]),
  ]);
  const results = q ? await p.market.search(q).catch(() => []) : [];
  const entry = (item: ContentItem, reason: string): FeedEntry => JSON.parse(JSON.stringify({ item, reasons: [reason], slot: "personal", vote: votes[item.id] ?? null }));

  return (
    <div className="space-y-4">
      {demo ? <DemoBanner /> : null}
      <Card>
        <form method="get" className="flex gap-2" role="search">
          <input name="q" defaultValue={q} placeholder={demo ? "חיפוש חברה או טיקר, למשל X-CHIP" : "חיפוש חברה או טיקר, למשל NVDA"} className={inputClass} aria-label="חיפוש חברה" />
          <button type="submit" className={buttonClass}>
            חיפוש
          </button>
        </form>
        {q ? (
          results.length ? (
            <ul className="mt-3 divide-y divide-border text-sm">
              {results.slice(0, 10).map((r) => (
                <li key={r.symbol} className="flex items-center justify-between py-2">
                  <Link href={`/stocks/${encodeURIComponent(r.symbol)}`} className="hover:text-accent">
                    <span className="font-mono font-semibold">{r.symbol}</span> <span className="text-muted">{r.name}</span>
                  </Link>
                  <span className="text-xs text-muted">{r.exchange}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">לא נמצאו חברות עבור &quot;{q}&quot;.</p>
          )
        ) : null}
      </Card>

      {topic ? (
        <TopicView topicId={topic.id} items={items} entry={entry} demo={demo} canVote={Boolean(user)} followedId={interests.find((i) => i.kind === "topic" && i.value === topic.id)?.id} />
      ) : (
        <>
          <section>
            <h2 className="mb-2 text-lg font-semibold">נושאים להשקעה</h2>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {TOPICS.map((t) => {
                const count = items.filter((i) => i.topics.includes(t.id)).length;
                return (
                  <li key={t.id}>
                    <Link href={`/explore?topic=${t.id}`} className="block h-full rounded-xl border border-border bg-surface p-4 hover:border-accent/50">
                      <p className="font-medium">{t.label}</p>
                      <p className="mt-1 text-xs text-muted">{t.description}</p>
                      <p className="mt-2 text-[11px] text-muted">{count ? `${count} פריטים אחרונים` : "אין פריטים אחרונים"}</p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader title="חדשות אחרונות" subtitle="מכל המקורות, לפי זמן פרסום." />
              {items.filter((i) => i.kind === "news").length ? (
                <ul className="space-y-3">
                  {items
                    .filter((i) => i.kind === "news")
                    .slice(0, 8)
                    .map((i) => (
                      <FeedItem key={i.id} compact canVote={Boolean(user)} entry={entry(i, i.topics.length ? `בנושא: ${i.topics.map(topicLabel).join(", ")}` : "חדשה כללית מהשוק")} />
                    ))}
                </ul>
              ) : (
                <EmptyState title="אין חדשות זמינות" />
              )}
            </Card>
            <div className="space-y-4">
              <Card>
                <CardHeader title="דוחות ועדכוני חברות" subtitle="דיווחים רשמיים, דוחות רבעוניים ותנועות מחיר חריגות." />
                <ReportsList items={items.filter((i) => i.kind !== "news").slice(0, 8)} />
              </Card>
              <Card>
                <CardHeader title="תעשיות" subtitle="סינון מניות לפי סקטור (כלי מתקדם)." />
                <div className="flex flex-wrap gap-1.5">
                  {SECTORS.map((s) => (
                    <Link key={s} href={`/discover?sector=${encodeURIComponent(s)}`} className="rounded-md bg-surface-2 px-2 py-1 text-xs hover:text-accent">
                      {sectorLabel(s)}
                    </Link>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ReportsList({ items }: { items: ContentItem[] }) {
  if (!items.length) return <p className="text-xs text-muted">אין כרגע דוחות או עדכונים. הם מופיעים כשיש מניות בתיק או כשספקי הנתונים מחזירים דיווחים.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {items.map((i) => (
        <li key={i.id}>
          {i.url ? (
            <a href={i.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
              {i.title}
            </a>
          ) : (
            <Link href={`/stocks/${encodeURIComponent(i.symbols[0] ?? "")}`} className="hover:text-accent">
              {i.title}
            </Link>
          )}
          <span className="block text-[11px] text-muted">
            {i.source}
            {i.isDemo ? " · דמו" : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

function TopicView({
  topicId,
  items,
  entry,
  demo,
  canVote,
  followedId,
}: {
  topicId: string;
  items: ContentItem[];
  entry: (i: ContentItem, r: string) => FeedEntry;
  demo: boolean;
  canVote: boolean;
  followedId?: string;
}) {
  const t = TOPIC_BY_ID[topicId];
  const companies = companiesForTopic(topicId, { demo });
  const related = items.filter((i) => i.topics.includes(topicId)).slice(0, 12);
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="space-y-4 xl:col-span-2">
        <Card>
          <Link href="/explore" className="text-xs text-accent hover:underline">
            → כל הנושאים
          </Link>
          <h2 className="mt-1 text-xl font-semibold">{t.label}</h2>
          <p className="mt-1 text-sm text-muted">{t.description}</p>
          {canVote ? (
            <div className="mt-3">
              <TopicPicker topics={[{ id: t.id, label: followedId ? "עוקב אחרי הנושא" : "מעקב אחרי הנושא" }]} selected={followedId ? { [t.id]: followedId } : {}} />
            </div>
          ) : null}
        </Card>
        <section>
          <h3 className="mb-2 font-semibold">פריטים אחרונים בנושא</h3>
          {related.length ? (
            <ul className="space-y-3">
              {related.map((i) => (
                <FeedItem key={i.id} canVote={canVote} entry={entry(i, `בנושא ${t.label}`)} />
              ))}
            </ul>
          ) : (
            <EmptyState title="אין פריטים אחרונים בנושא הזה" />
          )}
        </section>
      </div>
      <div className="space-y-4">
        <Card>
          <CardHeader title="חברות בתחום" subtitle={demo ? "חברות בדיוניות של מצב הדמו." : "דוגמאות לחברות שזה תחום הפעילות שלהן. לא המלצה."} />
          {companies.length ? (
            <ul className="flex flex-wrap gap-2">
              {companies.map((c) => (
                <li key={c}>
                  <Link href={`/stocks/${encodeURIComponent(c)}`} className="rounded-md bg-surface-2 px-2 py-1 font-mono text-xs hover:text-accent">
                    {c}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">אין עדיין חברות ממופות לנושא הזה.</p>
          )}
        </Card>
        <Card>
          <CardHeader title="נושאים קשורים" />
          <ul className="space-y-2.5 text-sm">
            {t.related.map((r) => (
              <li key={r.id}>
                <Link href={`/explore?topic=${r.id}`} className="font-medium hover:text-accent">
                  {topicLabel(r.id)}
                </Link>
                <p className="text-xs text-muted">{r.reason}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
