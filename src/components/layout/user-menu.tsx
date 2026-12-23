import Link from "next/link";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { env } from "@/lib/config/env";
import { Badge } from "@/components/ui/primitives";
import { SignOutButton } from "./sign-out-button";

export async function UserMenu() {
  await connection();
  let user = null;
  try {
    user = await getSessionUser();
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
