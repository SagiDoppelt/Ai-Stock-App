"use client";
/**
 * Add or edit a holding. Two fields are enough: which stock, and the price
 * paid per share. Everything else is optional and folded away.
 */
import { useState } from "react";
import type { PortfolioView } from "@/lib/services/user-service";
import { searchSymbols, useSymbolSearch } from "@/components/use-symbol-search";
import { buttonClass, ghostButtonClass, inputClass } from "@/components/ui/primitives";

export type Tx = PortfolioView["transactions"][number];

export function HoldingForm({ initial, onSubmit, onCancel, busy }: { initial: Tx | null; onSubmit: (tx: Record<string, unknown>) => void; onCancel?: () => void; busy: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const [symbol, setSymbol] = useState(initial?.symbol ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { term, results } = useSymbolSearch(symbol === initial?.symbol ? "" : symbol);
  const typed = symbol.trim();
  const matches = typed && term === typed ? results.slice(0, 6) : [];
  const showList = open && matches.length > 0;

  function choose(s: string) {
    setSymbol(s);
    setOpen(false);
    setActive(-1);
    setProblem(null);
  }

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const ticker = typed.toUpperCase();
        // "apple" is a valid-looking ticker, so check it against what the search finds.
        let found = matches;
        if (term !== typed && ticker !== initial?.symbol) {
          setChecking(true);
          found = await searchSymbols(typed).catch(() => []);
          setChecking(false);
        }
        if (found.length && !found.some((m) => m.symbol.toUpperCase() === ticker)) {
          setProblem("בחרו את המניה מהרשימה.");
          setOpen(true);
          return;
        }
        const quantity = String(fd.get("quantity") ?? "").trim();
        onSubmit({
          symbol: ticker,
          type: fd.get("type"),
          quantity: quantity ? Number(quantity) : null,
          price: Number(fd.get("price")),
          fee: Number(fd.get("fee") || 0),
          date: fd.get("date") || today,
          note: String(fd.get("note") || "") || null,
        });
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="relative">
          <label className="text-xs text-muted">
            איזו מניה?
            <input
              name="symbol"
              required
              maxLength={40}
              autoComplete="off"
              placeholder="שם חברה או סימול, למשל NVDA"
              role="combobox"
              aria-expanded={showList}
              aria-controls="holding-symbols"
              value={symbol}
              onChange={(e) => {
                setSymbol(e.target.value);
                setOpen(true);
                setActive(-1);
                setProblem(null);
              }}
              onBlur={() => setOpen(false)}
              onKeyDown={(e) => {
                if (!showList) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, matches.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Enter" && active >= 0) {
                  e.preventDefault();
                  choose(matches[active].symbol);
                } else if (e.key === "Escape") setOpen(false);
              }}
              className={`${inputClass} mt-1`}
            />
          </label>
          {showList ? (
            <div id="holding-symbols" role="listbox" className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-border bg-surface shadow-xl">
              {matches.map((r, i) => (
                <button
                  key={r.symbol}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(r.symbol)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm ${i === active ? "bg-surface-2" : "hover:bg-surface-2"}`}
                >
                  <span className="font-mono font-semibold">{r.symbol}</span>
                  <span className="truncate text-xs text-muted">{r.name}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <label className="text-xs text-muted">
          באיזה מחיר קנית? (דולר למניה)
          <input name="price" type="number" step="any" min="0" required defaultValue={initial?.price ?? ""} className={`${inputClass} mt-1`} />
        </label>
        <div className="flex gap-2">
          <button type="submit" className={buttonClass} disabled={busy || checking}>
            {initial ? "שמירה" : "הוספה"}
          </button>
          {onCancel ? (
            <button type="button" className={ghostButtonClass} onClick={onCancel}>
              ביטול
            </button>
          ) : null}
        </div>
      </div>
      {problem ? <p role="alert" className="text-xs text-warn">{problem}</p> : null}
      <details open={initial != null}>
        <summary className="cursor-pointer text-xs text-muted hover:text-text">פרטים נוספים (לא חובה)</summary>
        <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-5">
          <label className="text-xs text-muted">
            כמות מניות
            <input name="quantity" type="number" step="any" min="0" defaultValue={initial?.quantity ?? ""} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            תאריך
            <input name="date" type="date" max={today} defaultValue={initial?.date ?? today} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            עמלה (דולר)
            <input name="fee" type="number" step="any" min="0" defaultValue={initial?.fee ?? 0} className={`${inputClass} mt-1`} />
          </label>
          <label className="text-xs text-muted">
            קנייה או מכירה
            <select name="type" defaultValue={initial?.type ?? "buy"} className={`${inputClass} mt-1`}>
              <option value="buy">קנייה</option>
              <option value="sell">מכירה</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            הערה
            <input name="note" maxLength={500} defaultValue={initial?.note ?? ""} className={`${inputClass} mt-1`} />
          </label>
        </div>
      </details>
    </form>
  );
}
