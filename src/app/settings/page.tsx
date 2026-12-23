import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { getPreferences } from "@/lib/db/repo";
import { configStatus } from "@/lib/config/env";
import { SettingsForm } from "@/components/portfolio/settings-form";
import { Badge, ButtonLink, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "הגדרות" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="הגדרות" subtitle="תחומי עניין, סקטורים ומניות מועדפים, והעדפות תצוגה ודוחות. נשמר בחשבון שלכם." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  await connection();
  const cfg = configStatus();
  const integrations = (
    <Card className="mt-4">
      <CardHeader title="חיבורי נתונים" subtitle="מוגדרים בשרת דרך משתני סביבה. המפתחות אף פעם לא מוצגים." />
      <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <li className="flex justify-between">מצב נתונים <Badge tone={cfg.dataMode === "demo" ? "warn" : "up"}>{cfg.dataMode === "demo" ? "דמו" : "חי"}</Badge></li>
        <li className="flex justify-between">Finnhub (מחירים, חדשות, דירוגים) <Badge tone={cfg.finnhub ? "up" : "neutral"}>{cfg.finnhub ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">Financial Modeling Prep (היסטוריה, דוחות כספיים) <Badge tone={cfg.fmp ? "up" : "neutral"}>{cfg.fmp ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">SEC EDGAR (דיווחים לרשות) <Badge tone={cfg.secEdgar ? "up" : "neutral"}>{cfg.secEdgar ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">AI ({cfg.aiProvider} · {cfg.aiModel}) <Badge tone={cfg.ai ? "up" : "neutral"}>{cfg.ai ? "מחובר" : "חסר"}</Badge></li>
        <li className="flex justify-between">מסד נתונים <Badge>{cfg.database}</Badge></li>
        <li className="flex justify-between">דוחות מתוזמנים (CRON_SECRET) <Badge tone={cfg.cron ? "up" : "neutral"}>{cfg.cron ? "מוגדר" : "חסר"}</Badge></li>
      </ul>
    </Card>
  );
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return (
      <>
        <ErrorState title="מסד הנתונים לא זמין" message="לא ניתן לטעון את ההעדפות כי החיבור למסד הנתונים נכשל." />
        {integrations}
      </>
    );
  }
  if (!user)
    return (
      <>
        <EmptyState title="התחברו כדי לשמור העדפות" action={<ButtonLink href="/sign-in?next=/settings">התחברות</ButtonLink>} />
        {integrations}
      </>
    );
  const prefs = await getPreferences(await getDb(), user.id);
  return (
    <>
      <SettingsForm initial={prefs} />
      {integrations}
    </>
  );
}
