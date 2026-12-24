import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getAccess } from "@/lib/auth";
import { Card, Skeleton } from "@/components/ui/primitives";
import { CheckAgainButton } from "./check-again-button";

export const metadata: Metadata = { title: "גישה לאתר" };

export default function AccessPage() {
  return (
    <div className="mx-auto mt-8 max-w-md">
      <Suspense fallback={<Skeleton className="h-48" />}>
        <Status />
      </Suspense>
    </div>
  );
}

async function Status() {
  await connection();
  const access = await getAccess();
  if (!access) redirect("/sign-in");
  if (access.allowed) redirect("/");
  if (access.status === "rejected")
    return (
      <Card>
        <h1 className="text-lg font-semibold">אין לחשבון הזה גישה</h1>
        <p className="mt-2 text-sm text-muted">בעל האתר לא אישר את החשבון, או ביטל את הגישה שלו. אם לדעתכם זו טעות, פנו לבעל האתר.</p>
      </Card>
    );
  return (
    <Card>
      <h1 className="text-lg font-semibold">החשבון נוצר וממתין לאישור</h1>
      <p className="mt-2 text-sm text-muted">בעל האתר צריך לאשר אתכם לפני שאפשר להיכנס. לא נשלחת הודעה כשזה קורה, אז בדקו שוב מאוחר יותר.</p>
      <p className="mt-3 text-sm">
        נרשמתם עם <span dir="ltr" className="break-all">{access.user.email}</span>
      </p>
      <div className="mt-4">
        <CheckAgainButton />
      </div>
      <p className="mt-4 text-[11px] text-muted">
        מזהה חשבון: <span dir="ltr" className="break-all font-mono">{access.user.id}</span>
      </p>
    </Card>
  );
}
