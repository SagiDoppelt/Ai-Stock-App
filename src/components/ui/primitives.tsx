/**
 * Design-system primitives (server-safe, no hooks).
 */
import type { ReactNode } from "react";
import Link from "next/link";
import type { DataMeta } from "@/lib/types/market";
import { changeTone, fmtChangePct, fmtDateTime } from "@/lib/format";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("rounded-xl border border-border bg-surface p-4 shadow-sm", className)}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold tracking-wide text-text">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-3xl text-sm text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

type Tone = "neutral" | "up" | "down" | "warn" | "accent";
const toneClass: Record<Tone, string> = {
  neutral: "border-border bg-surface-2 text-muted",
  up: "border-up/30 bg-up/10 text-up",
  down: "border-down/30 bg-down/10 text-down",
  warn: "border-warn/30 bg-warn/10 text-warn",
  accent: "border-accent/30 bg-accent/10 text-accent",
};

export function Badge({ children, tone = "neutral", title }: { children: ReactNode; tone?: Tone; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium", toneClass[tone])}>
      {children}
    </span>
  );
}

/** Green/red change with an explicit sign and arrow so color is never the only cue. */
export function Change({ value, className, suffix }: { value: number | null | undefined; className?: string; suffix?: string }) {
  const tone = changeTone(value);
  const arrow = tone === "up" ? "▲" : tone === "down" ? "▼" : "■";
  return (
    <span className={cx("tabular inline-flex items-center gap-1", tone === "up" && "text-up", tone === "down" && "text-down", tone === "flat" && "text-muted", className)}>
      <span aria-hidden className="text-[0.7em]">
        {arrow}
      </span>
      {fmtChangePct(value)}
      {suffix}
    </span>
  );
}

const freshnessLabel: Record<DataMeta["freshness"], string> = {
  realtime: "זמן אמת",
  delayed: "בעיכוב",
  end_of_day: "סוף יום",
  demo: "נתוני דמו",
  unknown: "טריות לא ידועה",
};

export function DataFreshness({ meta, className }: { meta: DataMeta | null | undefined; className?: string }) {
  if (!meta) return null;
  const tone: Tone = meta.isDemo ? "warn" : meta.freshness === "realtime" ? "up" : "neutral";
  return (
    <span className={cx("inline-flex flex-wrap items-center gap-1.5 text-[11px] text-muted", className)}>
      <Badge tone={tone}>{freshnessLabel[meta.freshness]}</Badge>
      <span>
        {meta.source === "demo" ? "מקור: דמו" : meta.source}
        {meta.asOf ? ` · ${fmtDateTime(meta.asOf)}` : ""}
      </span>
    </span>
  );
}

export function DemoBanner() {
  return (
    <div role="note" className="mb-4 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
      <strong>מצב דמו: נתונים לדוגמה.</strong> החברות, המחירים, הדוחות הכספיים, מספרי האנליסטים והחדשות שמוצגים כאן בדיוניים ונוצרו
      להדגמה בלבד. הטיקרים מתחילים ב-“X-”. כדי לראות נתוני שוק אמיתיים, הוסף מפתחות של ספקי נתונים בהגדרות הסביבה.
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton rounded-md", className)} aria-hidden />;
}

export function LoadingCards({ count = 4, height = "h-28" }: { count?: number; height?: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-label="טוען">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className={height} />
      ))}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-4 py-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="mt-1 max-w-md text-xs text-muted">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ title = "הנתונים לא זמינים", message }: { title?: string; message: string }) {
  return (
    <div role="alert" className="rounded-lg border border-down/30 bg-down/5 px-3 py-2 text-xs">
      <p className="font-medium text-down">{title}</p>
      <p className="mt-0.5 text-muted">{message}</p>
    </div>
  );
}

export function Stat({ label, value, hint, children }: { label: string; value?: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2/50 p-3">
      <p className="text-[11px] uppercase tracking-wide text-muted">{label}</p>
      <div className="tabular mt-1 text-base font-semibold">{value ?? children}</div>
      {hint ? <p className="mt-0.5 text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function ButtonLink({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "ghost" }) {
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
        variant === "primary" ? "bg-accent text-white hover:bg-accent-strong" : "border border-border text-text hover:bg-surface-2",
      )}
    >
      {children}
    </Link>
  );
}

export const buttonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50";
export const ghostButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50";
/** 16px text on phones: iPhone zooms the page when a smaller field gets focus. */
export const inputClass =
  "w-full rounded-lg border border-border bg-surface-2 px-3 py-1.5 text-base sm:text-sm text-text placeholder:text-muted focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent";

export function Disclaimer() {
  return (
    <p className="mt-8 border-t border-border pt-3 text-[11px] leading-relaxed text-muted">
      StockScope AI הוא כלי מחקר. שום דבר כאן אינו ייעוץ השקעות או המלצה לקנות או למכור נייר ערך. הציונים וה“הזדמנויות” הם סינונים
      מבוססי כללים על הנתונים הזמינים, ואינם חוזים תשואות. דירוגי אנליסטים מיוחסים למקור שלהם.
    </p>
  );
}
