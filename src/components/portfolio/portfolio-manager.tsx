"use client";
/**
 * Portfolio UI: create/delete portfolios, add/edit/delete transactions,
 * holdings table, sector exposure and concentration. All writes go through
 * the authenticated API and the page is refreshed from the server.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PriceOnlyHolding } from "@/lib/calc/portfolio";
import type { PortfolioView } from "@/lib/services/user-service";
import { Badge, Card, CardHeader, Change, EmptyState, ErrorState, Stat, buttonClass, ghostButtonClass, inputClass } from "@/components/ui/primitives";
import { HoldingForm, type Tx } from "./holding-form";
import { fmtMoney, fmtNumber, fmtPct } from "@/lib/format";
import { sectorLabel } from "@/lib/news/classify";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.issues?.join("; ") || json.error || `הבקשה נכשלה (${res.status})`);
  return json;
}

export function PortfolioManager({ view, demoMode }: { view: PortfolioView; demoMode: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Tx | null>(null);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  if (!view.selected) {
    return (
      <Card>
        <CardHeader title="הוספת המניה הראשונה" subtitle="בוחרים מניה, מזינים באיזה מחיר קניתם, וזהו." />
        <HoldingForm
          initial={null}
          busy={busy}
          onSubmit={(tx) =>
            run(async () => {
              const { id } = await call("/api/portfolios", "POST", { name: "התיק שלי" });
              await call(`/api/portfolios/${id}/transactions`, "POST", tx);
            })
          }
        />
        {error ? <ErrorState title="לא ניתן היה להוסיף את המניה" message={error} /> : null}
      </Card>
    );
  }

  const pid = view.selected.id;
  const s = view.summary;
  const sized = view.transactions.filter((t) => t.quantity != null);

  function edit(t: Tx) {
    setEditing(t);
    document.getElementById("holding-form")?.scrollIntoView({ behavior: "smooth" });
  }
  function remove(t: { id: string; symbol: string }) {
    if (window.confirm(`להסיר את ${t.symbol} מהתיק?`)) run(() => call(`/api/portfolios/${pid}/transactions/${t.id}`, "DELETE"));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {view.portfolios.map((p) => (
          <Link key={p.id} href={`/portfolio?p=${p.id}`} className={`rounded-lg border px-3 py-1.5 text-sm ${p.id === pid ? "border-accent bg-accent/15" : "border-border text-muted hover:text-text"}`}>
            {p.name}
          </Link>
        ))}
        <details className="relative">
          <summary className={`${ghostButtonClass} cursor-pointer list-none`}>+ תיק חדש</summary>
          <div className="absolute z-20 mt-1 w-72 rounded-lg border border-border bg-surface p-3 shadow-xl">
            <CreatePortfolio onCreate={(name) => run(() => call("/api/portfolios", "POST", { name }))} busy={busy} />
          </div>
        </details>
        <button
          type="button"
          className={`${ghostButtonClass} ms-auto text-down`}
          disabled={busy}
          onClick={() => {
            if (window.confirm(`למחוק את התיק “${view.selected!.name}” ואת כל העסקאות שבו? אי אפשר לבטל את הפעולה.`))
              run(async () => {
                await call(`/api/portfolios/${pid}`, "DELETE");
                router.push("/portfolio");
              });
          }}
        >
          מחיקת התיק
        </button>
      </div>

      {error ? <ErrorState title="הפעולה נכשלה" message={error} /> : null}
      {view.priceError ? <ErrorState title="חלק מהמחירים לא זמינים" message={view.priceError} /> : null}

      <Card id="holding-form">
        <CardHeader title={editing ? `עריכת ${editing.symbol}` : "הוספת מניה"} subtitle={demoMode ? "מצב דמו: מחיר עדכני קיים רק לטיקרים שמתחילים ב-X- (למשל X-CHIP)." : undefined} />
        <HoldingForm
          key={editing?.id ?? `new-${view.transactions.length}`}
          initial={editing}
          busy={busy}
          onCancel={editing ? () => setEditing(null) : undefined}
          onSubmit={(tx) =>
            run(async () => {
              if (editing) await call(`/api/portfolios/${pid}/transactions/${editing.id}`, "PUT", tx);
              else await call(`/api/portfolios/${pid}/transactions`, "POST", tx);
              setEditing(null);
            })
          }
        />
      </Card>

      {s?.priceOnly.length ? <PriceOnlyHoldings rows={s.priceOnly} busy={busy} onEdit={(id) => edit(view.transactions.find((t) => t.id === id)!)} onRemove={remove} /> : null}

      {s && sized.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="שווי התיק" value={fmtMoney(s.totalMarketValue)} />
          <Stat label="עלות (פוזיציות פתוחות)" value={fmtMoney(s.totalCostBasis)} />
          <Stat label="רווח/הפסד לא ממומש" value={<span className={(s.unrealizedPnl ?? 0) >= 0 ? "text-up" : "text-down"}>{fmtMoney(s.unrealizedPnl)}</span>} />
          <Stat label="רווח/הפסד ממומש" value={<span className={s.realizedPnl >= 0 ? "text-up" : "text-down"}>{fmtMoney(s.realizedPnl)}</span>} />
          <Stat label="תשואה כוללת" value={fmtPct(s.totalReturnPct, 2, true)} />
          <Stat label="ריכוזיות (HHI)" value={fmtNumber(s.concentrationHHI)} hint={s.largestWeight != null ? `הפוזיציה הגדולה ${fmtPct(s.largestWeight)}` : undefined} />
        </div>
      ) : null}
      {s?.warnings.length ? (
        <div className="flex flex-wrap gap-1.5">
          {s.warnings.map((w) => (
            <Badge key={w} tone="warn">{w}</Badge>
          ))}
        </div>
      ) : null}

      {sized.length || !s?.priceOnly.length ? <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="אחזקות" subtitle="פוזיציות פתוחות (לפי FIFO)." />
          {!s || !s.positions.length ? (
            <EmptyState title="עוד אין מניות בתיק" description="הוסיפו מניה בטופס שלמעלה." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="py-1.5">סימול</th>
                    <th className="py-1.5 text-end">כמות</th>
                    <th className="py-1.5 text-end">עלות ממוצעת</th>
                    <th className="py-1.5 text-end">מחיר</th>
                    <th className="py-1.5 text-end">שווי</th>
                    <th className="py-1.5 text-end">לא ממומש</th>
                    <th className="py-1.5 text-end">משקל</th>
                  </tr>
                </thead>
                <tbody>
                  {s.positions.map((p) => (
                    <tr key={p.symbol} className="border-t border-border">
                      <td className="py-1.5">
                        <Link href={`/stocks/${encodeURIComponent(p.symbol)}`} className="font-mono font-semibold hover:text-accent">
                          {p.symbol}
                        </Link>
                        <div className="text-[11px] text-muted">{p.sector ? sectorLabel(p.sector) : "סקטור לא ידוע"}</div>
                      </td>
                      <td className="tabular py-1.5 text-end">{fmtNumber(p.quantity, 4).replace(/\.?0+$/, "")}</td>
                      <td className="tabular py-1.5 text-end">{fmtMoney(p.avgCost)}</td>
                      <td className="tabular py-1.5 text-end">{fmtMoney(p.price)}</td>
                      <td className="tabular py-1.5 text-end">{fmtMoney(p.marketValue)}</td>
                      <td className="py-1.5 text-end">
                        <span className={`tabular ${(p.unrealizedPnl ?? 0) >= 0 ? "text-up" : "text-down"}`}>{fmtMoney(p.unrealizedPnl)}</span>
                        <div className="text-[11px]">
                          <Change value={p.unrealizedPnlPct != null ? p.unrealizedPnlPct * 100 : null} />
                        </div>
                      </td>
                      <td className="tabular py-1.5 text-end">{fmtPct(p.weight)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="חשיפה לסקטורים" />
          {s?.sectorExposure.length ? (
            <ul className="space-y-2 text-sm">
              {s.sectorExposure.map((x) => (
                <li key={x.sector}>
                  <div className="flex justify-between text-xs">
                    <span>{sectorLabel(x.sector)}</span>
                    <span className="tabular">{fmtPct(x.weight)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded bg-surface-2">
                    <div className="h-full bg-accent" style={{ width: `${x.weight * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">אין פוזיציות עם מחיר.</p>
          )}
        </Card>
      </div> : null}

      {sized.length ? <Card>
        <CardHeader title="עסקאות" subtitle={`${view.transactions.length} עסקאות רשומות`} />
        {!view.transactions.length ? (
          <EmptyState title="עדיין אין עסקאות" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
                <tr>
                  <th className="py-1.5">תאריך</th>
                  <th className="py-1.5">סוג</th>
                  <th className="py-1.5">סימול</th>
                  <th className="py-1.5 text-end">כמות</th>
                  <th className="py-1.5 text-end">מחיר</th>
                  <th className="py-1.5 text-end">עמלה</th>
                  <th className="py-1.5">הערה</th>
                  <th className="py-1.5" />
                </tr>
              </thead>
              <tbody>
                {[...view.transactions].reverse().map((t) => (
                  <tr key={t.id} className="border-t border-border">
                    <td className="tabular py-1.5">{t.date}</td>
                    <td className="py-1.5">
                      <Badge tone={t.type === "buy" ? "up" : "down"}>{t.type === "buy" ? "קנייה" : "מכירה"}</Badge>
                    </td>
                    <td className="py-1.5 font-mono">{t.symbol}</td>
                    <td className="tabular py-1.5 text-end">{t.quantity ?? "לא צוינה"}</td>
                    <td className="tabular py-1.5 text-end">{fmtMoney(t.price)}</td>
                    <td className="tabular py-1.5 text-end">{fmtMoney(t.fee)}</td>
                    <td className="max-w-[12rem] truncate py-1.5 text-xs text-muted">{t.note}</td>
                    <td className="py-1.5 text-end">
                      <button type="button" className="text-xs text-accent hover:underline" onClick={() => edit(t)} disabled={busy}>
                        עריכה
                      </button>
                      <button
                        type="button"
                        className="ms-3 text-xs text-down hover:underline"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`למחוק את ה${t.type === "buy" ? "קנייה" : "מכירה"} של ${t.symbol} מתאריך ${t.date}?`)) run(() => call(`/api/portfolios/${pid}/transactions/${t.id}`, "DELETE"));
                        }}
                      >
                        מחיקה
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card> : null}
    </div>
  );
}

function CreatePortfolio({ onCreate, busy }: { onCreate: (name: string) => void; busy: boolean }) {
  const [name, setName] = useState("התיק שלי");
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onCreate(name.trim());
      }}
    >
      <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="שם התיק" />
      <button type="submit" className={buttonClass} disabled={busy}>
        יצירה
      </button>
    </form>
  );
}

/** Stocks added with a purchase price only: no share count, so only the percent change is known. */
function PriceOnlyHoldings({ rows, busy, onEdit, onRemove }: { rows: PriceOnlyHolding[]; busy: boolean; onEdit: (id: string) => void; onRemove: (row: PriceOnlyHolding) => void }) {
  return (
    <Card>
      <CardHeader title="המניות שלי" subtitle="רווח או הפסד באחוזים מאז הקנייה. כדי לראות גם שווי ורווח בדולרים, אפשר להוסיף כמות." />
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="price-only-holdings">
          <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
            <tr>
              <th className="py-1.5">מניה</th>
              <th className="py-1.5 text-end">מחיר קנייה</th>
              <th className="py-1.5 text-end">מחיר עכשיו</th>
              <th className="py-1.5 text-end">רווח/הפסד</th>
              <th className="py-1.5" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="py-1.5">
                  <Link href={`/stocks/${encodeURIComponent(r.symbol)}`} className="font-mono font-semibold hover:text-accent">
                    {r.symbol}
                  </Link>
                  {r.sector ? <div className="text-[11px] text-muted">{sectorLabel(r.sector)}</div> : null}
                </td>
                <td className="tabular py-1.5 text-end">{fmtMoney(r.buyPrice)}</td>
                <td className="tabular py-1.5 text-end">{r.price != null ? fmtMoney(r.price) : "אין מחיר כרגע"}</td>
                <td className="py-1.5 text-end">{r.changePct != null ? <Change value={r.changePct * 100} /> : null}</td>
                <td className="py-1.5 text-end">
                  <button type="button" className="text-xs text-accent hover:underline" onClick={() => onEdit(r.id)} disabled={busy}>
                    עריכה
                  </button>
                  <button type="button" className="ms-3 text-xs text-down hover:underline" onClick={() => onRemove(r)} disabled={busy}>
                    הסרה
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
