"use client";
/**
 * Symbol search with debounced lookups against /api/search and keyboard
 * navigation. Enter on free text opens /stocks/<TEXT> so unknown tickers
 * reach the "not found" state instead of failing silently.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { SymbolSearchResult } from "@/lib/types/market";

export function SearchBar() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SymbolSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 1) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "החיפוש נכשל");
        setResults(json.results ?? []);
        setError(json.warning ?? null);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function go(symbol: string) {
    setOpen(false);
    setQ("");
    router.push(`/stocks/${encodeURIComponent(symbol.toUpperCase())}`);
  }

  return (
    <div ref={boxRef} className="relative w-full max-w-md">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && results[active]) go(results[active].symbol);
          else if (q.trim()) go(q.trim());
        }}
      >
        <label htmlFor="global-search" className="sr-only">
          חיפוש מניות
        </label>
        <input
          id="global-search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, -1));
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder="חפש טיקר או שם חברה…"
          autoComplete="off"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls="search-results"
          className="w-full rounded-lg border border-border bg-surface-2 px-3 py-1.5 ps-8 text-sm placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute start-2.5 top-2 h-4 w-4 text-muted" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path d="M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.3-4.3" />
        </svg>
      </form>
      {open && q.trim() ? (
        <div id="search-results" role="listbox" className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-border bg-surface shadow-xl">
          {loading && !results.length ? <p className="px-3 py-2 text-xs text-muted">מחפש…</p> : null}
          {error ? <p className="px-3 py-2 text-xs text-warn">{error}</p> : null}
          {!loading && !results.length && !error ? (
            <p className="px-3 py-2 text-xs text-muted">לא נמצאו תוצאות. הקש Enter כדי לפתוח את “{q.trim().toUpperCase()}”.</p>
          ) : null}
          {results.map((r, i) => (
            <button
              key={r.symbol}
              type="button"
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => go(r.symbol)}
              className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm ${i === active ? "bg-surface-2" : "hover:bg-surface-2"}`}
            >
              <span className="font-mono font-semibold">{r.symbol}</span>
              <span className="truncate text-xs text-muted">{r.name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
