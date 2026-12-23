import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { getPreferences } from "@/lib/db/repo";
import { configStatus } from "@/lib/config/env";
import { budgetStatus } from "@/lib/providers/request-budget";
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
  const budget = cfg.dataMode === "live" ? await budgetStatus().catch(() => null) : null;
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
      {budget ? (
        <div className="mt-3 space-y-1 border-t border-border pt-3 text-xs text-muted">
          {cfg.fmp ? (
            <p>
              מכסת FMP היום: נשארו <span className="tabular font-semibold text-text">{budget.fmp.remaining}</span> מתוך <span className="tabular">{budget.fmp.limit}</span> קריאות. מתאפסת ב-{budget.fmp.resetsAt}.
            </p>
          ) : null}
          {cfg.finnhub ? (
            <p>
              Finnhub: <span className="tabular">{budget.finnhub.usedLastMinute}</span> קריאות בדקה האחרונה, מתוך <span className="tabular">{budget.finnhub.limit}</span>.
            </p>
          ) : null}
        </div>
      ) : null}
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
