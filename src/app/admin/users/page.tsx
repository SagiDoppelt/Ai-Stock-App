import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getAccess } from "@/lib/auth";
import { isAdmin, type AccessStatus } from "@/lib/access";
import { getDb } from "@/lib/db/client";
import { listAccounts } from "@/lib/db/access-repo";
import { Badge, Card, CardHeader, PageHeader, Skeleton } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/format";
import { AccessButtons } from "./access-buttons";

export const metadata: Metadata = { title: "ניהול משתמשים" };

export default function UsersPage() {
  return (
    <>
      <PageHeader title="ניהול משתמשים" subtitle="מי יכול להיכנס לאתר. שינוי נכנס לתוקף מיד." />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Users />
      </Suspense>
    </>
  );
}

const GROUPS: { status: AccessStatus; title: string; empty: string }[] = [
  { status: "pending", title: "ממתינים לאישור", empty: "אין בקשות שממתינות." },
  { status: "approved", title: "מאושרים", empty: "אין משתמשים מאושרים." },
  { status: "rejected", title: "ללא גישה", empty: "לא נדחה אף חשבון." },
];

async function Users() {
  await connection();
  // The same answer for everyone else, so the page does not reveal that it exists.
  if (!(await getAccess())?.admin) notFound();
  const accounts = await listAccounts(await getDb());
  return (
    <div className="space-y-4">
      {GROUPS.map(({ status, title, empty }) => {
        const rows = accounts.filter((a) => a.status === status);
        return (
          <Card key={status}>
            <CardHeader title={`${title} (${rows.length})`} subtitle={status === "pending" ? "האתר לא מאמת כתובות אימייל. לפני אישור, ודאו עם האדם שהוא זה שנרשם." : undefined} />
            {rows.length ? (
              <ul className="divide-y divide-border" data-testid={`accounts-${status}`}>
                {rows.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium">{a.name.slice(0, 80)}</p>
                      <p className="break-all text-xs text-muted">
                        <bdi>{a.email}</bdi>
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">נרשם: {fmtDateTime(a.createdAt.toISOString())}</p>
                    </div>
                    {isAdmin(a, a.status) ? <Badge tone="accent">מנהל</Badge> : <AccessButtons id={a.id} name={a.name.slice(0, 80)} status={a.status} />}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">{empty}</p>
            )}
          </Card>
        );
      })}
    </div>
  );
}
