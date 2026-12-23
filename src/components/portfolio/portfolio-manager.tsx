"use client";
/**
 * Portfolio UI: create/delete portfolios, add/edit/delete transactions,
 * holdings table, sector exposure and concentration. All writes go through
 * the authenticated API and the page is refreshed from the server.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PortfolioView } from "@/lib/services/user-service";
import { Badge, Card, CardHeader, Change, EmptyState, ErrorState, Stat, buttonClass, ghostButtonClass, inputClass } from "@/components/ui/primitives";
import { fmtMoney, fmtNumber, fmtPct } from "@/lib/format";
import { sectorLabel } from "@/lib/news/classify";

type Tx = PortfolioView["transactions"][number];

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
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!view.selected) {
    return (
      <Card>
        <EmptyState title="עדיין אין לך תיק" description="צור תיק ואז תעד בו את עסקאות הקנייה והמכירה שלך." />
        <CreatePortfolio onCreate={(name) => run(() => call("/api/portfolios", "POST", { name }))} busy={busy} />
        {error ? <ErrorState title="לא ניתן היה ליצור את התיק" message={error} /> : null}
      </Card>
    );
  }

  const pid = view.selected.id;
  const s = view.summary;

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

      {s ? (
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

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="אחזקות" subtitle="פוזיציות פתוחות (לפי FIFO)." />
          {!s || !s.positions.length ? (
            <EmptyState title="אין פוזיציות פתוחות" description="הוסף עסקת קנייה בטופס שלמטה." />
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
      </div>

      <Card>
        <CardHeader title={editing ? "עריכת עסקה" : "הוספת עסקה"} subtitle={demoMode ? "מצב דמו: השתמש בטיקרים שמתחילים ב-X- (למשל X-CHIP) כדי שיהיה מחיר לפוזיציות." : "השתמש בטיקר של הבורסה. הזן כמויות מותאמות לפיצולים."} />
        <TransactionForm
          key={editing?.id ?? "new"}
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

      <Card>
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
                    <td className="tabular py-1.5 text-end">{t.quantity}</td>
                    <td className="tabular py-1.5 text-end">{fmtMoney(t.price)}</td>
                    <td className="tabular py-1.5 text-end">{fmtMoney(t.fee)}</td>
                    <td className="max-w-[12rem] truncate py-1.5 text-xs text-muted">{t.note}</td>
                    <td className="py-1.5 text-end">
                      <button type="button" className="text-xs text-accent hover:underline" onClick={() => setEditing(t)} disabled={busy}>
                        עריכה
                      </button>
                      <button
                        type="button"
                        className="ms-3 text-xs text-down hover:underline"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`למחוק את ה${t.type === "buy" ? "קנייה" : "מכירה"} של ${t.quantity} ${t.symbol} מתאריך ${t.date}?`)) run(() => call(`/api/portfolios/${pid}/transactions/${t.id}`, "DELETE"));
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
      </Card>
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

function TransactionForm({ initial, onSubmit, onCancel, busy }: { initial: Tx | null; onSubmit: (tx: Record<string, unknown>) => void; onCancel?: () => void; busy: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form
      className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onSubmit({
          symbol: String(fd.get("symbol")).trim().toUpperCase(),
          type: fd.get("type"),
          quantity: Number(fd.get("quantity")),
          price: Number(fd.get("price")),
          fee: Number(fd.get("fee") || 0),
          date: fd.get("date"),
          note: String(fd.get("note") || "") || null,
        });
      }}
    >
      <label className="text-xs text-muted">
        סוג
        <select name="type" defaultValue={initial?.type ?? "buy"} className={`${inputClass} mt-1`}>
          <option value="buy">קנייה</option>
          <option value="sell">מכירה</option>
        </select>
      </label>
      <label className="text-xs text-muted">
        סימול
        <input name="symbol" required defaultValue={initial?.symbol ?? ""} maxLength={10} className={`${inputClass} mt-1 uppercase`} />
      </label>
      <label className="text-xs text-muted">
        כמות
        <input name="quantity" type="number" step="any" min="0" required defaultValue={initial?.quantity ?? ""} className={`${inputClass} mt-1`} />
      </label>
      <label className="text-xs text-muted">
        מחיר (דולר)
        <input name="price" type="number" step="any" min="0" required defaultValue={initial?.price ?? ""} className={`${inputClass} mt-1`} />
      </label>
      <label className="text-xs text-muted">
        עמלה (דולר)
        <input name="fee" type="number" step="any" min="0" defaultValue={initial?.fee ?? 0} className={`${inputClass} mt-1`} />
      </label>
      <label className="text-xs text-muted">
        תאריך העסקה
        <input name="date" type="date" required max={today} defaultValue={initial?.date ?? today} className={`${inputClass} mt-1`} />
      </label>
      <label className="text-xs text-muted">
        הערה
        <input name="note" maxLength={500} defaultValue={initial?.note ?? ""} className={`${inputClass} mt-1`} />
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" className={buttonClass} disabled={busy}>
          {initial ? "שמירה" : "הוספה"}
        </button>
        {onCancel ? (
          <button type="button" className={ghostButtonClass} onClick={onCancel}>
            ביטול
          </button>
        ) : null}
      </div>
    </form>
  );
}
