"use client";
/** Sortable, filterable stock table for Discovery. */
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ScreenerRow } from "@/lib/types/market";
import { fmtCompact, fmtMoney, fmtNumber, fmtPct } from "@/lib/format";
import { Change, inputClass } from "@/components/ui/primitives";
import { sectorLabel } from "@/lib/news/classify";
import { SCORE_STATUS_LABELS, type ResearchScore } from "@/lib/calc/scoring";

export interface DiscoveryRow extends ScreenerRow {
  score: number | null;
  status: string;
  coverage: number;
  missing: string[];
}

type Key = keyof Pick<
  DiscoveryRow,
  "symbol" | "sector" | "price" | "changePercent" | "marketCap" | "revenueGrowth" | "epsGrowth" | "forwardPE" | "debtToEquity" | "rsi14" | "analystBuyRatio" | "score"
>;

const COLS: { key: Key; label: string; numeric?: boolean; render: (r: DiscoveryRow) => React.ReactNode; title?: string }[] = [
  { key: "symbol", label: "מניה", render: (r) => <><Link href={`/stocks/${encodeURIComponent(r.symbol)}`} className="font-mono font-semibold hover:text-accent">{r.symbol}</Link><div className="max-w-[11rem] truncate text-[11px] text-muted">{r.name}</div></> },
  { key: "sector", label: "סקטור", render: (r) => <span className="text-xs">{r.sector ? sectorLabel(r.sector) : "—"}</span> },
  { key: "price", label: "מחיר", numeric: true, render: (r) => fmtMoney(r.price) },
  { key: "changePercent", label: "יומי", numeric: true, render: (r) => <Change value={r.changePercent} /> },
  { key: "marketCap", label: "שווי שוק", numeric: true, render: (r) => fmtCompact(r.marketCap) },
  { key: "revenueGrowth", label: "צמיחת הכנסות", numeric: true, title: "צמיחת הכנסות ב-12 החודשים האחרונים (מדווח)", render: (r) => fmtPct(r.revenueGrowth) },
  { key: "epsGrowth", label: "צמיחת EPS", numeric: true, title: "צמיחת הרווח למניה ב-12 החודשים האחרונים (מדווח)", render: (r) => fmtPct(r.epsGrowth) },
  { key: "forwardPE", label: "מכפיל עתידי", numeric: true, render: (r) => fmtNumber(r.forwardPE, 1) },
  { key: "debtToEquity", label: "חוב/הון", numeric: true, render: (r) => fmtNumber(r.debtToEquity) },
  { key: "rsi14", label: "RSI", numeric: true, render: (r) => <span>{fmtNumber(r.rsi14, 0)}{r.aboveSma50 != null ? <span className="ms-1 text-[10px] text-muted">{r.aboveSma50 ? ">SMA50" : "<SMA50"}</span> : null}</span> },
  { key: "analystBuyRatio", label: "% המלצות קנייה", numeric: true, title: "שיעור דירוגי קנייה וקנייה חזקה (אנליסטים חיצוניים)", render: (r) => fmtPct(r.analystBuyRatio, 0) },
  { key: "score", label: "ציון", numeric: true, title: "ציון המחקר של StockScope (מותאם לכיסוי הנתונים)", render: (r) => <span title={`${SCORE_STATUS_LABELS[r.status as ResearchScore["status"]] ?? r.status} · כיסוי ${Math.round(r.coverage * 100)}%${r.missing.length ? ` · חסר: ${r.missing.join(", ")}` : ""}`}><span className="font-semibold">{r.score ?? "—"}</span><div className="text-[10px] text-muted">{Math.round(r.coverage * 100)}% נתונים</div></span> },
];

export function StockTable({ rows }: { rows: DiscoveryRow[] }) {
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "score", dir: -1 });
  const [q, setQ] = useState("");
  const [sector, setSector] = useState("");
  const sectors = useMemo(() => [...new Set(rows.map((r) => r.sector).filter(Boolean))].sort() as string[], [rows]);
  const view = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows
      .filter((r) => (!term || r.symbol.toLowerCase().includes(term) || r.name.toLowerCase().includes(term)) && (!sector || r.sector === sector))
      .sort((a, b) => {
        const av = a[sort.key];
        const bv = b[sort.key];
        if (av == null && bv == null) return 0;
        if (av == null) return 1; // missing values always last
        if (bv == null) return -1;
        return (av < bv ? -1 : av > bv ? 1 : 0) * sort.dir;
      });
  }, [rows, q, sector, sort]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className={`${inputClass} max-w-xs`} placeholder="סינון לפי סימול או שם" value={q} onChange={(e) => setQ(e.target.value)} aria-label="סינון מניות" />
        <select className={`${inputClass} max-w-[12rem]`} value={sector} onChange={(e) => setSector(e.target.value)} aria-label="סקטור">
          <option value="">כל הסקטורים</option>
          {sectors.map((s) => (
            <option key={s} value={s}>{sectorLabel(s)}</option>
          ))}
        </select>
        <span className="self-center text-xs text-muted">{view.length} מתוך {rows.length} מניות</span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-surface-2/60 text-[11px] uppercase tracking-wide text-muted">
            <tr>
              {COLS.map((c) => (
                <th key={c.key} className={`px-2 py-2 ${c.numeric ? "text-end" : "text-start"}`} title={c.title} aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 uppercase hover:text-text"
                    onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : c.numeric ? -1 : 1 }))}
                  >
                    {c.label}
                    {sort.key === c.key ? <span aria-hidden>{sort.dir === 1 ? "▲" : "▼"}</span> : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r) => (
              <tr key={r.symbol} className="border-t border-border hover:bg-surface-2/40">
                {COLS.map((c) => (
                  <td key={c.key} className={`tabular px-2 py-2 ${c.numeric ? "text-end" : ""}`}>
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
            {view.length === 0 ? (
              <tr>
                <td colSpan={COLS.length} className="px-2 py-6 text-center text-sm text-muted">
                  אין מניות שתואמות לסינון.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
