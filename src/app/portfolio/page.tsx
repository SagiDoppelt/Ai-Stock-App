import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPortfolioView } from "@/lib/services/user-service";
import { getProviders } from "@/lib/providers";
import { PortfolioManager } from "@/components/portfolio/portfolio-manager";
import { ButtonLink, Card, CardHeader, DemoBanner, Disclaimer, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { getHoldingUpdates } from "@/lib/services/personalization-service";
import { FeedItem } from "@/components/feed/feed-item";

export const metadata: Metadata = { title: "התיק שלי" };

export default function PortfolioPage(props: PageProps<"/portfolio">) {
  return (
    <>
      <PageHeader title="התיק שלי" subtitle="מעקב אחר האחזקות לפי העסקאות שהזנתם. השווי מחושב לפי המחירים העדכניים הזמינים, ולא מתבצע שום מסחר." />
      <Suspense fallback={<Skeleton className="h-[480px]" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
      <Card className="mt-4">
        <CardHeader title="שיטת החישוב ומגבלות" />
        <ul className="list-disc space-y-1 ps-4 text-xs text-muted">
          <li>בסיס עלות: FIFO (נכנס ראשון, יוצא ראשון). כל מכירה מנכה קודם את המנות הפתוחות הוותיקות ביותר. רווח/הפסד ממומש = תמורת המכירה פחות עמלות פחות עלות המנות שנמכרו.</li>
          <li>עמלות מתווספות לעלות הקניות ומנוכות מתמורת המכירות.</li>
          <li>תשואה כוללת = (רווח/הפסד לא ממומש + ממומש) ÷ סך כל הסכום שהושקע אי פעם בקניות (קירוב פשוט משוקלל לפי כסף, לא לפי זמן).</li>
          <li>דיבידנדים לא נכללים. פיצולי מניות לא מותאמים אוטומטית, לכן הזינו כמויות ומחירים מותאמים לפיצול.</li>
          <li>כל הערכים בדולר אמריקאי, בלי המרת מטבע. הריכוזיות מחושבת לפי מדד הרפינדל-הירשמן של משקלי הפוזיציות.</li>
        </ul>
      </Card>
      <Disclaimer />
    </>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return <ErrorState title="מסד הנתונים לא זמין" message="לא ניתן לטעון את נתוני התיק כי החיבור למסד הנתונים נכשל." />;
  }
  if (!user) return <EmptyState title="התחברו כדי לנהל את התיק שלכם" description="התיקים פרטיים ונשמרים לכל משתמש בנפרד." action={<ButtonLink href="/sign-in?next=/portfolio">התחברות</ButtonLink>} />;
  const sp = await searchParams;
  const view = await getPortfolioView(user.id, typeof sp.p === "string" ? sp.p : null);
  return (
    <>
      {getProviders().mode === "demo" ? <DemoBanner /> : null}
      <PortfolioManager view={JSON.parse(JSON.stringify(view))} demoMode={getProviders().mode === "demo"} />
      <Suspense fallback={<Skeleton className="mt-4 h-40" />}>
        <HoldingUpdates userId={user.id} />
      </Suspense>
    </>
  );
}

async function HoldingUpdates({ userId }: { userId: string }) {
  const { holdings, items } = await getHoldingUpdates(userId);
  if (!holdings.length) return null;
  return (
    <Card className="mt-4">
      <CardHeader title="עדכונים על החברות בתיק" subtitle={`חדשות, דיווחים רשמיים ואירועים על ${holdings.join(", ")}, מסודרים לפי חשיבות.`} />
      {items.length ? (
        <ul className="space-y-3">
          {items.map(({ item, vote }) => (
            <FeedItem key={item.id} compact entry={JSON.parse(JSON.stringify({ item, reasons: [`קשור ל-${item.symbols.filter((s) => holdings.includes(s)).join(", ")} שבתיק שלך`], slot: item.importance >= 0.7 ? "holding_update" : "personal", vote }))} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">לא נמצאו עדכונים אחרונים על המניות בתיק. {getProviders().mode === "demo" ? "במצב דמו יש עדכונים רק לטיקרים שמתחילים ב-X-." : ""}</p>
      )}
    </Card>
  );
}
