import { PriceOnlyList } from "@/components/portfolio/price-only-list";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getFeed } from "@/lib/services/personalization-service";
import { getPortfolioView } from "@/lib/services/user-service";
import { getProviders } from "@/lib/providers";
import { TOPICS } from "@/lib/personalization/topics";
import { FeedItem, type FeedEntry } from "@/components/feed/feed-item";
import { TopicPicker, TopicSuggestionList } from "@/components/feed/topic-actions";
import { ButtonLink, Card, CardHeader, Change, DemoBanner, Disclaimer, EmptyState, ErrorState, Skeleton } from "@/components/ui/primitives";
import { fmtMoney, fmtPct } from "@/lib/format";
import type { RankedItem } from "@/lib/personalization/ranking";

export const metadata: Metadata = { title: "בשבילך" };

export default function HomePage() {
  return (
    <>
      <Suspense fallback={<Skeleton className="h-[600px]" />}>
        <Home />
      </Suspense>
      <Disclaimer />
    </>
  );
}

const toEntry = (r: RankedItem): FeedEntry => JSON.parse(JSON.stringify({ item: r.item, reasons: r.reasons, slot: r.slot, vote: r.vote }));

async function Home() {
  await connection();
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return <ErrorState title="מסד הנתונים לא זמין" message="לא ניתן לטעון את החשבון כי החיבור למסד הנתונים נכשל." />;
  }
  const demo = getProviders().mode === "demo";
  if (!user) return <Welcome demo={demo} />;

  const [feed, portfolio] = await Promise.all([getFeed(user.id), getPortfolioView(user.id)]);
  const firstName = user.name?.split(" ")[0];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{firstName ? `שלום ${firstName}` : "בשבילך"}</h1>
        <p className="mt-1 text-sm text-muted">התיק שלך, העדכונים שחשובים לך והחדשות שמתאימות לתחומי העניין שלך. כל סימון כן/לא משפר את מה שיוצג בהמשך.</p>
      </header>
      {demo ? <DemoBanner /> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <PortfolioSummaryCard view={portfolio} />
        {!feed.hasInterests ? (
          <Card className="lg:col-span-2">
            <CardHeader title="מה מעניין אותך?" subtitle="בחרו כמה נושאים כדי שהפיד יתאים לכם. אפשר לשנות בכל רגע בעמוד תחומי העניין." />
            <TopicPicker topics={TOPICS.map((t) => ({ id: t.id, label: t.label }))} selected={{}} />
          </Card>
        ) : (
          <Card className="lg:col-span-2">
            <CardHeader title="אולי יעניין אותך גם" subtitle="נושאים קרובים למה שבחרת ולמה שיש בתיק. שום נושא לא נוסף בלי אישור שלך." />
            <TopicSuggestionList suggestions={feed.suggestions.slice(0, 2).map((s) => ({ topicId: s.topicId, label: s.label, reason: s.reason }))} />
          </Card>
        )}
      </div>

      {feed.important.length ? (
        <section aria-labelledby="important-h">
          <h2 id="important-h" className="mb-2 text-lg font-semibold">
            עדכונים חשובים על התיק שלך
          </h2>
          <ul className="space-y-3">
            {feed.important.map((r) => (
              <FeedItem key={r.item.id} entry={toEntry(r)} />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <section aria-labelledby="feed-h" className="xl:col-span-2">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 id="feed-h" className="text-lg font-semibold">
              הפיד שלך
            </h2>
            <Link href="/interests" className="text-xs text-accent hover:underline">
              כוונון ההעדפות
            </Link>
          </div>
          {feed.refreshErrors.length ? <p className="mb-2 text-xs text-warn">חלק ממקורות התוכן לא היו זמינים ברענון האחרון: {feed.refreshErrors.slice(0, 2).join(" · ")}</p> : null}
          {feed.feed.length ? (
            <ul className="space-y-3" data-testid="feed">
              {feed.feed.map((r) => (
                <FeedItem key={r.item.id} entry={toEntry(r)} />
              ))}
            </ul>
          ) : (
            <EmptyState title="אין עדיין תוכן להצגה" description={demo ? "במצב דמו מוצגות חדשות לדוגמה בלבד." : "לא התקבלו חדשות מספקי הנתונים. בדקו את הגדרות החיבור בעמוד ההגדרות."} />
          )}
        </section>

        <aside className="space-y-4">
          {feed.hasInterests && feed.suggestions.length > 2 ? (
            <Card>
              <CardHeader title="עוד נושאים לגלות" />
              <TopicSuggestionList suggestions={feed.suggestions.slice(2).map((s) => ({ topicId: s.topicId, label: s.label, reason: s.reason }))} />
            </Card>
          ) : null}
          <Card>
            <CardHeader title="חברות שכדאי לבדוק" subtitle="לפי הנושאים שלך והמניות שבתיק. זו לא המלצת קנייה, רק כיוון למחקר." />
            {feed.companies.length ? (
              <ul className="space-y-2 text-sm" data-testid="company-suggestions">
                {feed.companies.map((c) => (
                  <li key={c.symbol} className="flex items-start justify-between gap-3">
                    <Link href={`/stocks/${encodeURIComponent(c.symbol)}`} className="font-mono font-semibold hover:text-accent">
                      {c.symbol}
                    </Link>
                    <span className="text-end text-xs text-muted">{c.reason}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">הוסיפו תחומי עניין או מניות לתיק כדי לקבל הצעות.</p>
            )}
            <div className="mt-3">
              <ButtonLink href="/explore" variant="ghost">
                לגילוי נושאים וחברות
              </ButtonLink>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function PortfolioSummaryCard({ view }: { view: Awaited<ReturnType<typeof getPortfolioView>> }) {
  const s = view.summary;
  if (!view.selected || !s || (!s.positions.length && !s.priceOnly.length)) {
    return (
      <Card>
        <CardHeader title="התיק שלי" />
        <p className="text-sm text-muted">עוד אין אחזקות. הוסיפו את המניות שלכם כדי לקבל עדכונים עליהן.</p>
        <div className="mt-3">
          <ButtonLink href="/portfolio">הוספת אחזקות</ButtonLink>
        </div>
      </Card>
    );
  }
  const open = s.positions.filter((p) => p.quantity > 0);
  const missing = open.filter((p) => p.price == null).map((p) => p.symbol);
  return (
    <Card>
      <CardHeader title="התיק שלי" subtitle={view.selected.name} action={<ButtonLink href="/portfolio" variant="ghost">לתיק</ButtonLink>} />
      <PriceOnlyList rows={s.priceOnly} />
      {open.length ? <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted">שווי נוכחי</dt>
          <dd className="tabular text-lg font-semibold">{fmtMoney(s.totalMarketValue)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">רווח/הפסד לא ממומש</dt>
          <dd className="tabular text-lg font-semibold">{fmtMoney(s.unrealizedPnl)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">תשואה כוללת</dt>
          <dd>
            <Change value={s.totalReturnPct != null ? s.totalReturnPct * 100 : null} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">אחזקות</dt>
          <dd className="tabular">{open.length}</dd>
        </div>
      </dl> : null}
      {s.largestWeight != null ? <p className="mt-2 text-xs text-muted">הפוזיציה הגדולה: {fmtPct(s.largestWeight)} מהתיק</p> : null}
      {missing.length ? <p className="mt-2 text-xs text-warn">אין מחיר עדכני עבור {missing.join(", ")}, ולכן השווי שלהן לא נכלל.</p> : null}
    </Card>
  );
}

function Welcome({ demo }: { demo: boolean }) {
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-6">
      {demo ? <DemoBanner /> : null}
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight">מלווה ההשקעות האישי שלך</h1>
        <p className="mx-auto mt-3 max-w-xl text-muted">
          מנהלים את התיק, בוחרים מה מעניין אתכם, ומקבלים חדשות, דוחות ועדכונים שרלוונטיים רק לכם. ככל שתסמנו מה רלוונטי, הפיד ילמד וישתפר.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <ButtonLink href="/sign-in">התחברות או הרשמה</ButtonLink>
          <ButtonLink href="/explore" variant="ghost">
            לגלות נושאים
          </ButtonLink>
        </div>
      </div>
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ["1", "התיק שלי", "מוסיפים את המניות שלכם ורואים שווי, רווח והפסד."],
          ["2", "תחומי עניין", "בוחרים נושאים כמו AI, שבבים או אנרגיה, או מתארים במילים."],
          ["3", "פיד שלומד", "מסמנים כן/לא על כל פריט, והדירוג מתעדכן לפי זה."],
        ].map(([n, t, d]) => (
          <li key={n} className="rounded-xl border border-border bg-surface p-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-sm font-semibold text-accent">{n}</span>
            <p className="mt-2 font-medium">{t}</p>
            <p className="mt-1 text-sm text-muted">{d}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
