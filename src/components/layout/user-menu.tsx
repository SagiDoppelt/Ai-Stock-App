import Link from "next/link";
import { connection } from "next/server";
import { getAccess } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { countPending } from "@/lib/db/access-repo";
import { env } from "@/lib/config/env";
import { Badge } from "@/components/ui/primitives";
import { SignOutButton } from "./sign-out-button";

export async function UserMenu() {
  await connection();
  let user;
  try {
    user = (await getAccess())?.user;
  } catch (e) {
    console.error("[auth] session lookup failed", e);
    return <Badge tone="down" title="מסד הנתונים או מערכת ההתחברות לא זמינים">התחברות לא זמינה</Badge>;
  }
  if (!user)
    return (
      <Link href="/sign-in" className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-strong">
        התחברות
      </Link>
    );
  return (
    <div className="flex items-center gap-2">
      <span className="hidden max-w-[10rem] truncate text-xs text-muted md:inline" title={user.email}>
        {user.email}
      </span>
      <SignOutButton />
    </div>
  );
}

/** Link to the approvals page with the number of people waiting. Only admins get it. */
export async function AdminLink() {
  await connection();
  let pending: number;
  try {
    if (!(await getAccess())?.admin) return null;
    pending = await countPending(await getDb());
  } catch {
    // The user menu already reports an unavailable database.
    return null;
  }
  return (
    <Link href="/admin/users" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-text">
      ניהול משתמשים
      {pending ? (
        <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-white" aria-label={`${pending} ממתינים לאישור`}>
          {pending}
        </span>
      ) : null}
    </Link>
  );
}

export async function DataModeBadge() {
  await connection();
  return env.dataMode === "demo" ? (
    <Badge tone="warn" title="מוצגים נתונים בדיוניים לדוגמה. הגדר מפתחות API לנתונים אמיתיים.">
      מצב דמו
    </Badge>
  ) : (
    <Badge tone="up" title="מחובר לספקי נתוני השוק שהוגדרו">
      נתונים חיים
    </Badge>
  );
}
