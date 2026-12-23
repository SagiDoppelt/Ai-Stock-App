"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Quote } from "@/lib/types/market";
import { Card, CardHeader, Change, DataFreshness, EmptyState, ErrorState, buttonClass, ghostButtonClass, inputClass } from "@/components/ui/primitives";
import { fmtMoney } from "@/lib/format";

interface Data {
  lists: { id: string; name: string; items: { id: string; symbol: string; addedAt: string }[] }[];
  quotes: Record<string, Quote | null>;
  quoteError: string | null;
  /** Symbols whose price history is in the provider plan. */
  chartable: string[];
}

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.issues?.join("; ") || json.error || `הבקשה נכשלה (${res.status})`);
  return json;
}

export function WatchlistManager({ data }: { data: Data }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newList, setNewList] = useState("");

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

  return (
    <div className="space-y-4">
      {error ? <ErrorState title="הפעולה נכשלה" message={error} /> : null}
      {data.quoteError ? <ErrorState title="המחירים לא זמינים" message={data.quoteError} /> : null}
      <form
        className="flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newList.trim()) run(async () => { await call("/api/watchlist", "POST", { name: newList.trim() }); setNewList(""); });
        }}
      >
        <input className={inputClass} placeholder="שם לרשימה חדשה (למשל AI ושבבים)" value={newList} onChange={(e) => setNewList(e.target.value)} maxLength={60} aria-label="שם רשימת המעקב החדשה" />
        <button type="submit" className={buttonClass} disabled={busy}>יצירת רשימה</button>
      </form>
      {!data.lists.length ? (
        <Card>
          <EmptyState title="עדיין אין רשימות מעקב" description="צור רשימה למעלה, או הוסף סימול למטה כדי לפתוח את רשימת ברירת המחדל." />
          <AddSymbol busy={busy} onAdd={(symbol) => run(() => call("/api/watchlist/items", "POST", { symbol }))} />
        </Card>
      ) : null}
      {data.lists.map((l) => (
        <Card key={l.id}>
          <CardHeader
            title={l.name}
            subtitle={`${l.items.length} סימולים`}
            action={
              <div className="flex gap-2">
                <button type="button" className="text-xs text-accent hover:underline" disabled={busy} onClick={() => { const name = window.prompt("שם חדש לרשימה", l.name); if (name?.trim()) run(() => call(`/api/watchlist/${l.id}`, "PATCH", { name: name.trim() })); }}>
                  שינוי שם
                </button>
                <button type="button" className="text-xs text-down hover:underline" disabled={busy} onClick={() => { if (window.confirm(`למחוק את הרשימה “${l.name}”?`)) run(() => call(`/api/watchlist/${l.id}`, "DELETE")); }}>
                  מחיקה
                </button>
              </div>
            }
          />
          <AddSymbol busy={busy} onAdd={(symbol) => run(() => call("/api/watchlist/items", "POST", { symbol, watchlistId: l.id }))} />
          {!l.items.length ? (
            <p className="mt-3 text-xs text-muted">הרשימה ריקה.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="text-start text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="py-1.5">סימול</th>
                    <th className="py-1.5 text-end">מחיר</th>
                    <th className="py-1.5 text-end">יומי</th>
                    <th className="py-1.5">נתונים</th>
                    <th className="py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {l.items.map((i) => {
                    const q = data.quotes[i.symbol];
                    return (
                      <tr key={i.id} className="border-t border-border">
                        <td className="py-1.5">
                          <Link href={`/stocks/${encodeURIComponent(i.symbol)}`} className="font-mono font-semibold hover:text-accent">{i.symbol}</Link>
                        </td>
                        <td className="tabular py-1.5 text-end">{q ? fmtMoney(q.price) : <span className="text-xs text-muted">אין ציטוט</span>}</td>
                        <td className="py-1.5 text-end"><Change value={q?.changePercent} /></td>
                        <td className="py-1.5"><DataFreshness meta={q?.meta} /></td>
                        <td className="py-1.5 text-end">
                          {data.chartable.includes(i.symbol) ? (
                            <Link href={`/technical?symbol=${encodeURIComponent(i.symbol)}`} className="me-3 text-xs text-accent hover:underline">גרף</Link>
                          ) : null}
                          <button type="button" className="text-xs text-down hover:underline" disabled={busy} onClick={() => run(() => call(`/api/watchlist/items?watchlistId=${l.id}&symbol=${encodeURIComponent(i.symbol)}`, "DELETE"))}>
                            הסרה
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function AddSymbol({ onAdd, busy }: { onAdd: (symbol: string) => void; busy: boolean }) {
  const [symbol, setSymbol] = useState("");
  return (
    <form className="flex max-w-xs gap-2" onSubmit={(e) => { e.preventDefault(); if (symbol.trim()) { onAdd(symbol.trim().toUpperCase()); setSymbol(""); } }}>
      <input className={`${inputClass} uppercase`} placeholder="הוספת סימול" value={symbol} onChange={(e) => setSymbol(e.target.value)} maxLength={10} aria-label="סימול להוספה" />
      <button type="submit" className={ghostButtonClass} disabled={busy}>הוספה</button>
    </form>
  );
}
