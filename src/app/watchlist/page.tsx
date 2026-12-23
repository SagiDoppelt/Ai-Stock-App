import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getWatchlistsWithQuotes } from "@/lib/services/user-service";
import { getProviders } from "@/lib/providers";
import { WatchlistManager } from "@/components/portfolio/watchlist-manager";
import { ButtonLink, DemoBanner, Disclaimer, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "רשימת מעקב" };

export default function WatchlistPage() {
  return (
    <>
      <PageHeader title="רשימת מעקב" subtitle="נהלו כמה רשימות של מניות למעקב, עם שינוי המחיר היומי וקישורים מהירים לניתוח." />
      <Suspense fallback={<Skeleton className="h-80" />}>
        <Content />
      </Suspense>
      <Disclaimer />
    </>
  );
}

async function Content() {
  await connection();
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return <ErrorState title="מסד הנתונים לא זמין" message="לא ניתן לטעון את רשימות המעקב כי החיבור למסד הנתונים נכשל." />;
  }
  if (!user) return <EmptyState title="התחברו כדי להשתמש ברשימות מעקב" action={<ButtonLink href="/sign-in?next=/watchlist">התחברות</ButtonLink>} />;
  const data = await getWatchlistsWithQuotes(user.id);
  return (
    <>
      {getProviders().mode === "demo" ? <DemoBanner /> : null}
      <WatchlistManager data={JSON.parse(JSON.stringify(data))} />
    </>
  );
}
