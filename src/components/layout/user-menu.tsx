import Link from "next/link";
import { connection } from "next/server";
import { getAccess, seesSystemStatus } from "@/lib/auth";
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

/** Number of people waiting for approval, next to "settings" in the menu. Only admins get it. */
export async function PendingBadge() {
  await connection();
  let pending: number;
  try {
    if (!(await getAccess())?.admin) return null;
    pending = await countPending(await getDb());
  } catch {
    // The user menu already reports an unavailable database.
    return null;
  }
  return pending ? (
    <span className="rounded-full bg-accent/20 px-1.5 text-[10px] font-semibold text-accent" aria-label={`${pending} ממתינים לאישור`}>
      {pending}
    </span>
  ) : null;
}

/** Everyone is told when data is fictional. The "live data" status is for admins only. */
export async function DataModeBadge() {
  await connection();
  if (env.dataMode !== "demo" && !(await seesSystemStatus())) return null;
  return env.dataMode === "demo" ? (
    <Badge tone="warn" title="מוצגים נתונים בדיוניים לדוגמה.">
      מצב דמו
    </Badge>
  ) : (
    <Badge tone="up" title="מחובר לספקי נתוני השוק שהוגדרו">
      נתונים חיים
    </Badge>
  );
}
