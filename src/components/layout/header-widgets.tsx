"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { marketStatus, type MarketStatus } from "@/lib/market/calendar";
import { cx } from "@/components/ui/primitives";

/** Market session indicator, computed on the client in America/New_York time. */
export function MarketStatusBadge() {
  const [status, setStatus] = useState<MarketStatus | null>(null);
  useEffect(() => {
    const tick = () => setStatus(marketStatus(new Date()));
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  if (!status) return <span className="hidden h-6 w-32 sm:inline-block" />;
  const color = status.phase === "regular" ? "bg-up" : status.phase === "closed" ? "bg-muted" : "bg-warn";
  return (
    <span className="hidden items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px] text-muted sm:inline-flex" title={`שעון ניו יורק ${status.nyTime}`}>
      <span className={cx("h-1.5 w-1.5 rounded-full", color)} aria-hidden />
      {status.label} · {status.nyTime} (ניו יורק)
    </span>
  );
}

function subscribeTheme(cb: () => void) {
  window.addEventListener("themechange", cb);
  return () => window.removeEventListener("themechange", cb);
}
const themeSnapshot = () => (document.documentElement.classList.contains("light") ? "light" : "dark");

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, themeSnapshot, () => null);
  function toggle() {
    const next = theme === "light" ? "dark" : "light";
    document.documentElement.classList.toggle("light", next === "light");
    localStorage.setItem("theme", next);
    window.dispatchEvent(new Event("themechange"));
  }
  return (
    <button type="button" onClick={toggle} className="rounded-lg border border-border p-2 text-muted hover:text-text" aria-label="מעבר בין מצב בהיר לכהה" title="החלפת ערכת צבעים">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
        {theme === "light" ? <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" /> : <path d="M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6L4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 7a5 5 0 100 10 5 5 0 000-10z" />}
      </svg>
    </button>
  );
}
