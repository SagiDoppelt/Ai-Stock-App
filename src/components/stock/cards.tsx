import Link from "next/link";
import type { AnalystConsensus, IndexQuote, NewsItem } from "@/lib/types/market";
import type { Opportunity } from "@/lib/opportunities/engine";
import type { ResearchScore } from "@/lib/calc/scoring";
import { Badge, Card, CardHeader, Change, DataFreshness, cx } from "@/components/ui/primitives";
import { Sparkline } from "@/components/charts/svg-charts";
import { fmtDateTime, fmtMoney, fmtNumber, fmtPct, fmtSigned } from "@/lib/format";
import { CATEGORY_LABELS, RELIABILITY_LABELS, sectorLabel } from "@/lib/news/classify";
import { SCORE_STATUS_LABELS } from "@/lib/calc/scoring";

export function MarketIndexCard({ q }: { q: IndexQuote }) {
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted">{q.name}</p>
          <p className="tabular text-xl font-semibold">{fmtNumber(q.price)}</p>
        </div>
        <Sparkline values={q.sparkline} />
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Change value={q.changePercent} />
        <span className="tabular text-xs text-muted">{fmtSigned(q.change)}</span>
      </div>
      <DataFreshness meta={q.meta} />
    </Card>
  );
}

const kindLabel: Record<Opportunity["kind"], string> = {
  earnings: "דוחות",
  fundamental: "פונדמנטלי",
  technical: "גרף",
  geopolitical: "גיאופוליטיקה / מאקרו",
};

export function OpportunityCard({ o, compact = false }: { o: Opportunity; compact?: boolean }) {
  const tone = o.direction === "potential_tailwind" ? "up" : o.direction === "potential_headwind" ? "down" : "warn";
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="accent">{kindLabel[o.kind]}</Badge>
        <Badge tone={tone}>{o.direction === "potential_tailwind" ? "▲ רוח גבית אפשרית" : o.direction === "potential_headwind" ? "▼ רוח נגדית אפשרית" : "◆ השפעה מעורבת"}</Badge>
        {o.isDemo ? <Badge tone="warn">דמו</Badge> : null}
        <span className="ms-auto text-[11px] text-muted" title="עוצמת הטריגר לפי כללים, לא הסתברות">
          עוצמת האות <span className="tabular font-semibold text-text">{o.strength}</span>/100
        </span>
      </div>
      <h3 className="text-sm font-semibold leading-snug">
        {o.symbol ? (
          <Link href={`/stocks/${encodeURIComponent(o.symbol)}`} className="hover:text-accent">
            {o.title}
          </Link>
        ) : (
          o.title
        )}
      </h3>
      {!compact ? (
        <>
          <ul className="space-y-1 text-xs">
            {o.evidence.map((e, i) => (
              <li key={i} className="flex flex-col gap-0.5 rounded-md bg-surface-2/60 px-2 py-1">
                <span className="text-muted">{e.label}</span>
                {e.url ? (
                  <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-text underline decoration-border underline-offset-2 hover:text-accent">
                    {e.value}
                  </a>
                ) : (
                  <span className="tabular">{e.value}</span>
                )}
              </li>
            ))}
          </ul>
          {o.relatedSymbols.length && !o.symbol ? (
            <p className="text-xs text-muted">
              מניות קשורות:{" "}
              {o.relatedSymbols.map((s, i) => (
                <span key={s}>
                  {i ? ", " : ""}
                  <Link className="font-mono text-text hover:text-accent" href={`/stocks/${encodeURIComponent(s)}`}>
                    {s}
                  </Link>
                </span>
              ))}
            </p>
          ) : null}
          <details className="text-xs text-muted">
            <summary className="cursor-pointer select-none hover:text-text">הכלל והסיכונים</summary>
            <p className="mt-1">
              <span className="font-medium text-text">הכלל:</span> {o.rule}
            </p>
            <ul className="mt-1 list-disc ps-4">
              {o.risks.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </Card>
  );
}

export function NewsCard({ n, explain }: { n: NewsItem; explain?: React.ReactNode }) {
  return (
    <article className="rounded-lg border border-border bg-surface p-3">
      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
        <Badge tone="accent">{CATEGORY_LABELS[n.category]}</Badge>
        <Badge tone={n.reliability === "unverified" ? "warn" : n.reliability === "official_filing" ? "up" : "neutral"}>{RELIABILITY_LABELS[n.reliability]}</Badge>
        {n.meta.isDemo ? <Badge tone="warn">תרחיש דמו</Badge> : null}
        <span className="text-muted">
          {n.source} · {fmtDateTime(n.publishedAt)}
        </span>
      </div>
      <h3 className="text-sm font-semibold leading-snug">
        {n.url ? (
          <a href={n.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">
            {n.headline}
          </a>
        ) : (
          n.headline
        )}
      </h3>
      {n.summary ? <p className="mt-1 line-clamp-3 text-xs text-muted">{n.summary}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        {n.relatedSymbols.slice(0, 6).map((s) => (
          <Link key={s} href={`/stocks/${encodeURIComponent(s)}`} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono hover:text-accent">
            {s}
          </Link>
        ))}
        {n.sectors.slice(0, 4).map((s) => (
          <span key={s} className="rounded border border-border px-1.5 py-0.5 text-muted">
            {sectorLabel(s)}
          </span>
        ))}
        {n.url ? (
          <a href={n.url} target="_blank" rel="noopener noreferrer" className="ms-auto text-accent hover:underline">
            לכתבה המקורית ↗
          </a>
        ) : null}
      </div>
      {explain}
    </article>
  );
}

const statusTone: Record<ResearchScore["status"], "up" | "neutral" | "down" | "warn"> = {
  "Attractive for Further Research": "up",
  Neutral: "neutral",
  "Elevated Risk": "down",
  "Insufficient Data": "warn",
};

export function ResearchConclusionCard({ score }: { score: ResearchScore }) {
  return (
    <Card>
      <CardHeader
        title="מסקנת המחקר"
        subtitle="סיכום מבוסס כללים של הנתונים שלמטה. לא המלצה."
        action={<Badge tone={statusTone[score.status]}>{SCORE_STATUS_LABELS[score.status]}</Badge>}
      />
      <div className="flex items-end gap-3">
        <p className="tabular text-4xl font-semibold">{score.overall ?? "—"}</p>
        <p className="pb-1 text-xs text-muted">
          / 100 ציון מחקר · כיסוי נתונים {Math.round(score.coverage * 100)}%
          {score.rawWeighted != null && score.coverage < 1 ? ` (ציון לפני התאמה לכיסוי: ${score.rawWeighted})` : ""}
        </p>
      </div>
      <ul className="mt-2 list-disc space-y-0.5 ps-4 text-xs text-muted">
        {score.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {score.categories.map((c) => (
          <div key={c.id} className="rounded-lg border border-border p-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">
                {c.label} <span className="text-muted">({Math.round(c.weight * 100)}%)</span>
              </span>
              <span className="tabular font-semibold">{c.score ?? "לא זמין"}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded bg-surface-2" aria-hidden>
              <div className={cx("h-full rounded", (c.score ?? 0) >= 60 ? "bg-up" : (c.score ?? 0) >= 35 ? "bg-warn" : "bg-down")} style={{ width: `${c.score ?? 0}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-muted">{c.formula}</p>
            {c.inputsMissing.length ? <p className="mt-0.5 text-[11px] text-warn">חסר: {c.inputsMissing.join(", ")}</p> : null}
          </div>
        ))}
      </div>
    </Card>
  );
}

export function AnalystRatingCard({ c, price }: { c: AnalystConsensus | null; price: number | null }) {
  if (!c) return null;
  const total = c.strongBuy + c.buy + c.hold + c.sell + c.strongSell;
  const rows: [string, number, string][] = [
    ["קנייה חזקה", c.strongBuy, "bg-up"],
    ["קנייה", c.buy, "bg-up/60"],
    ["החזקה", c.hold, "bg-muted"],
    ["מכירה", c.sell, "bg-down/60"],
    ["מכירה חזקה", c.strongSell, "bg-down"],
  ];
  return (
    <div>
      <p className="mb-2 text-[11px] text-muted">מקור: {c.attribution}. אלה דעות של אנליסטים חיצוניים, לא המלצה של StockScope.</p>
      <div className="space-y-1">
        {rows.map(([label, n, color]) => (
          <div key={label} className="flex items-center gap-2 text-xs">
            <span className="w-20 text-muted">{label}</span>
            <div className="h-2 flex-1 overflow-hidden rounded bg-surface-2">
              <div className={cx("h-full", color)} style={{ width: total ? `${(n / total) * 100}%` : 0 }} />
            </div>
            <span className="tabular w-6 text-end">{n}</span>
          </div>
        ))}
      </div>
      {c.targetMean != null ? (
        <p className="mt-2 text-xs">
          מחיר יעד ממוצע <span className="tabular font-semibold">{fmtMoney(c.targetMean)}</span>
          <span className="text-muted">
            {" "}
            (טווח {fmtMoney(c.targetLow)}–{fmtMoney(c.targetHigh)})
            {price ? ` · ${fmtPct((c.targetMean - price) / price, 1, true)} מול המחיר הנוכחי` : ""}
          </span>
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted">אין מחיר יעד ממוצע זמין.</p>
      )}
      <DataFreshness meta={c.meta} className="mt-2" />
    </div>
  );
}
