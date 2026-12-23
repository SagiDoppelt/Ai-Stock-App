"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AssistantChat } from "./assistant-chat";

/** Floating "ask the assistant" button and its panel. Hidden on /assistant, which is the same chat in full size. */
export function AssistantLauncher() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (pathname === "/assistant") return null;
  return open ? (
    <section role="dialog" aria-label="העוזר שלי" className="fixed inset-x-2 bottom-2 z-50 flex h-[min(36rem,85dvh)] flex-col rounded-2xl border border-border bg-surface shadow-2xl sm:inset-x-auto sm:bottom-5 sm:end-5 sm:w-96">
      <div className="flex items-center gap-3 px-3 pt-3">
        <h2 className="font-semibold">העוזר שלי</h2>
        <Link href="/assistant" className="ms-auto text-xs text-muted hover:text-text" onClick={() => setOpen(false)}>
          מסך מלא
        </Link>
        <button type="button" aria-label="סגירת העוזר" className="px-1 text-muted hover:text-text" onClick={() => setOpen(false)}>
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {/* Reloads after signing in with the panel open. */}
        <AssistantChat key={pathname.startsWith("/sign-in") ? "signed-out" : "app"} variant="panel" />
      </div>
    </section>
  ) : (
    <button type="button" onClick={() => setOpen(true)} className="fixed bottom-5 end-5 z-40 rounded-full bg-accent px-4 py-3 text-sm font-medium text-white shadow-xl hover:bg-accent-strong">
      שאל את העוזר
    </button>
  );
}
