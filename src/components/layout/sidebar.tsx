"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { cx } from "@/components/ui/primitives";

const ICONS = {
  home: "M3 12l9-9 9 9M5 10v10h14V10",
  portfolio: "M3 7h18v13H3zM8 7V4h8v3",
  explore: "M12 2a10 10 0 100 20 10 10 0 000-20zM16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z",
  interests: "M12 21s-7-4.4-9.3-9A5.5 5.5 0 0112 6a5.5 5.5 0 019.3 6c-2.3 4.6-9.3 9-9.3 9z",
};

/** The four main sections of the app. */
export const NAV = [
  { href: "/", label: "בשבילך", icon: ICONS.home },
  { href: "/portfolio", label: "התיק שלי", icon: ICONS.portfolio },
  { href: "/explore", label: "גילוי", icon: ICONS.explore },
  { href: "/interests", label: "תחומי העניין שלי", icon: ICONS.interests },
];

/** Advanced research tools: still available, kept out of the main navigation. */
export const ADVANCED_NAV = [
  { href: "/market", label: "סקירת שוק" },
  { href: "/opportunities", label: "הזדמנויות" },
  { href: "/news", label: "חדשות שוק" },
  { href: "/discover", label: "סינון מניות" },
  { href: "/fundamentals", label: "ניתוח פונדמנטלי" },
  { href: "/technical", label: "ניתוח טכני" },
  { href: "/reports", label: "דוחות שוק" },
  { href: "/watchlist", label: "רשימת מעקב" },
  { href: "/settings", label: "הגדרות" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** usePathname() is request data; keep it inside Suspense with a static fallback (no active state). */
function NavList({ onNavigate, badge }: { onNavigate?: () => void; badge?: ReactNode }) {
  return (
    <Suspense fallback={<NavLinks pathname={null} onNavigate={onNavigate} badge={badge} />}>
      <ActiveNav onNavigate={onNavigate} badge={badge} />
    </Suspense>
  );
}

function ActiveNav({ onNavigate, badge }: { onNavigate?: () => void; badge?: ReactNode }) {
  return <NavLinks pathname={usePathname()} onNavigate={onNavigate} badge={badge} />;
}

/** `badge` is shown next to "settings", and next to the group title while the group is closed. */
function NavLinks({ pathname, onNavigate, badge }: { pathname: string | null; onNavigate?: () => void; badge?: ReactNode }) {
  return (
    <nav aria-label="ניווט ראשי" className="flex flex-col gap-0.5">
      {NAV.map((item) => {
        const active = pathname != null && isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[15px] transition-colors",
              active ? "bg-accent/15 font-medium text-text" : "text-muted hover:bg-surface-2 hover:text-text",
            )}
          >
            <svg viewBox="0 0 24 24" className={cx("h-4 w-4 shrink-0", active ? "text-accent" : "")} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={item.icon} />
            </svg>
            {item.label}
          </Link>
        );
      })}
      <details className="group mt-3" open={pathname != null && ADVANCED_NAV.some((i) => isActive(pathname, i.href))}>
        <summary className="cursor-pointer list-none rounded-lg px-3 py-2 text-xs text-muted hover:text-text">
          <span className="inline-block transition-transform group-open:rotate-90">‹</span> כלים מתקדמים <span className="ms-1 group-open:hidden">{badge}</span>
        </summary>
        <div className="mt-0.5 flex flex-col gap-0.5 border-s border-border ms-4 ps-2">
          {ADVANCED_NAV.map((item) => {
            const active = pathname != null && isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cx("rounded-md px-2 py-1.5 text-xs transition-colors", active ? "bg-accent/15 text-text" : "text-muted hover:bg-surface-2 hover:text-text")}
              >
                {item.label} {item.href === "/settings" ? badge : null}
              </Link>
            );
          })}
        </div>
      </details>
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 px-3 py-1">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-indigo-600 text-xs font-bold text-white">S</span>
      <span className="text-sm font-semibold tracking-tight">
        StockScope <span className="text-accent">AI</span>
      </span>
    </Link>
  );
}

/** Hides navigation and tools on the waiting page, where none of them can be used. */
export function AppOnly({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={children}>
      <AppOnlyInner>{children}</AppOnlyInner>
    </Suspense>
  );
}

function AppOnlyInner({ children }: { children: ReactNode }) {
  return usePathname() === "/access" ? null : children;
}

export function Sidebar({ badge }: { badge?: ReactNode }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-4 border-e border-border bg-surface/60 p-3 lg:flex">
      <Brand />
      <NavList badge={badge} />
      <p className="mt-auto px-3 text-[10px] leading-snug text-muted">כלי מחקר בלבד. לא ייעוץ השקעות.</p>
    </aside>
  );
}

export function MobileNav({ badge }: { badge?: ReactNode }) {
  return (
    <Suspense fallback={<MobileNavInner pathname={null} badge={badge} />}>
      <MobileNavWithPath badge={badge} />
    </Suspense>
  );
}

function MobileNavWithPath({ badge }: { badge?: ReactNode }) {
  const pathname = usePathname();
  // Remount on navigation so the menu closes.
  return <MobileNavInner key={pathname} pathname={pathname} badge={badge} />;
}

function MobileNavInner({ pathname, badge }: { pathname: string | null; badge?: ReactNode }) {
  const [open, setOpen] = useState(false);
  void pathname;
  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="mobile-nav"
        className="rounded-lg border border-border p-2 text-muted hover:text-text"
        aria-label={open ? "סגור תפריט" : "פתח תפריט"}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} />
        </svg>
      </button>
      {open ? (
        <div id="mobile-nav" className="fixed inset-x-0 top-14 z-40 border-b border-border bg-surface p-3 shadow-xl">
          <NavList onNavigate={() => setOpen(false)} badge={badge} />
        </div>
      ) : null}
    </div>
  );
}
