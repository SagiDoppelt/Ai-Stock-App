"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ghostButtonClass } from "@/components/ui/primitives";

export function GenerateReportButtons() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  async function gen(kind: "pre_market" | "post_market") {
    setBusy(kind);
    setMsg(null);
    const res = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }) });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setMsg(json.error ?? "יצירת הדוח נכשלה");
    setMsg(json.aiIncluded ? "הדוח נוצר, כולל סיכום בעזרת AI." : `הדוח נוצר${json.aiError ? ` (הסיכום בעזרת AI נכשל: ${json.aiError})` : " (לא הוגדר מפתח AI)"}.`);
    router.refresh();
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ghostButtonClass} disabled={!!busy} onClick={() => gen("pre_market")}>{busy === "pre_market" ? "יוצר…" : "יצירת דוח טרום פתיחה"}</button>
        <button type="button" className={ghostButtonClass} disabled={!!busy} onClick={() => gen("post_market")}>{busy === "post_market" ? "יוצר…" : "יצירת דוח אחרי סגירה"}</button>
      </div>
      {msg ? <p role="status" className="text-xs text-muted">{msg}</p> : null}
    </div>
  );
}
