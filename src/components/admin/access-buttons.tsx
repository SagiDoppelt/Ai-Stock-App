"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AccessStatus } from "@/lib/access";
import { buttonClass, ghostButtonClass } from "@/components/ui/primitives";

export function AccessButtons({ id, name, status }: { id: string; name: string; status: AccessStatus }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const decide = (next: "approved" | "rejected") =>
    start(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next }),
        });
        if (!res.ok) return setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "הפעולה נכשלה.");
        router.refresh();
      } catch {
        setError("אין חיבור לשרת. נסו שוב.");
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== "approved" ? (
        <button type="button" className={buttonClass} disabled={busy} onClick={() => decide("approved")} aria-label={`אישור ${name}`}>
          אישור
        </button>
      ) : null}
      {status !== "rejected" ? (
        <button type="button" className={ghostButtonClass} disabled={busy} onClick={() => decide("rejected")} aria-label={`${status === "approved" ? "ביטול גישה" : "דחייה"} ${name}`}>
          {status === "approved" ? "ביטול גישה" : "דחייה"}
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="w-full text-xs text-down">
          {error}
        </p>
      ) : null}
    </div>
  );
}
