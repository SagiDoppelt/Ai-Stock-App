import "server-only";
import { getAccess } from "@/lib/auth";
import { isAdmin, type AccessStatus } from "@/lib/access";
import { getDb } from "@/lib/db/client";
import { listAccounts } from "@/lib/db/access-repo";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { fmtDateTime } from "@/lib/format";
import { AccessButtons } from "./access-buttons";

const GROUPS: { status: AccessStatus; title: string; empty: string }[] = [
  { status: "pending", title: "ממתינים לאישור", empty: "אין בקשות שממתינות." },
  { status: "approved", title: "מאושרים", empty: "אין משתמשים מאושרים." },
  { status: "rejected", title: "ללא גישה", empty: "לא נדחה אף חשבון." },
];

/** Settings section for approving accounts. Renders nothing for anyone but an admin. */
export async function UserManagement() {
  if (!(await getAccess())?.admin) return null;
  const accounts = await listAccounts(await getDb());
  return (
    <Card id="users" className="mb-4">
      <CardHeader title="ניהול משתמשים" subtitle="מי יכול להיכנס לאתר. שינוי נכנס לתוקף מיד. רק אתם רואים את החלק הזה." />
      <div className="space-y-5">
      {GROUPS.map(({ status, title, empty }) => {
        const rows = accounts.filter((a) => a.status === status);
        return (
          <div key={status}>
            <h3 className="text-sm font-semibold">
              {title} ({rows.length})
            </h3>
            {status === "pending" && rows.length ? <p className="mt-1 text-xs text-muted">האתר לא מאמת כתובות אימייל. לפני אישור, ודאו עם האדם שהוא זה שנרשם.</p> : null}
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
              <p className="mt-1 text-xs text-muted">{empty}</p>
            )}
          </div>
        );
      })}
      </div>
    </Card>
  );
}
