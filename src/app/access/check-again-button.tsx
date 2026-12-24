"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { buttonClass } from "@/components/ui/primitives";

/** Reloads the page; it redirects into the app once the account is approved. */
export function CheckAgainButton() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <button type="button" className={buttonClass} disabled={busy} onClick={() => start(() => router.refresh())}>
      {busy ? "בודק…" : "בדיקה שוב"}
    </button>
  );
}
