import type { Metadata } from "next";
import { Suspense } from "react";
import { getSessionUser, requirePageAccess } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { getPreferences } from "@/lib/db/repo";
import { Connections } from "@/components/admin/connections";
import { UserManagement } from "@/components/admin/user-management";
import { SettingsForm } from "@/components/portfolio/settings-form";
import { ButtonLink, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";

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
  await requirePageAccess();
  let user;
  try {
    user = await getSessionUser();
  } catch {
    return <ErrorState title="מסד הנתונים לא זמין" message="לא ניתן לטעון את ההעדפות כי החיבור למסד הנתונים נכשל." />;
  }
  if (!user) return <EmptyState title="התחברו כדי לשמור העדפות" action={<ButtonLink href="/sign-in?next=/settings">התחברות</ButtonLink>} />;
  const prefs = await getPreferences(await getDb(), user.id);
  return (
    <>
      <UserManagement />
      <SettingsForm initial={prefs} />
      <Connections />
      <Card className="mt-4">
        <CardHeader title="החשבון שלי" />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <dt className="text-muted">אימייל</dt>
          <dd dir="ltr" className="break-all text-end">{user.email}</dd>
          <dt className="text-muted">מזהה חשבון</dt>
          <dd dir="ltr" className="break-all text-end font-mono">{user.id}</dd>
        </dl>
      </Card>
    </>
  );
}
