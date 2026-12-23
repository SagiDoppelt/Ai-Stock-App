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
      <PageHeader title="התיק שלי" subtitle="כאן רואים איך המניות שלכם מתקדמות מאז הקנייה. האפליקציה לא מבצעת מסחר." />
      <Suspense fallback={<Skeleton className="h-[480px]" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
      <p className="mt-4 text-xs text-muted">כל הסכומים בדולרים. דיבידנדים לא נכללים, ואחרי פיצול מניה צריך לעדכן ידנית את הכמות והמחיר.</p>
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
