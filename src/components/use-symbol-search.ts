"use client";
import { useEffect, useState } from "react";
import type { SymbolSearchResult } from "@/lib/types/market";

export async function searchSymbols(q: string): Promise<SymbolSearchResult[]> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
  return res.ok ? ((await res.json()).results ?? []) : [];
}

/** Debounced lookups against /api/search. `term` is the query the current results belong to. */
export function useSymbolSearch(q: string) {
  const [state, setState] = useState<{ term: string; results: SymbolSearchResult[]; error: string | null }>({ term: "", results: [], error: null });
  const [loading, setLoading] = useState(false);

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
        setState({ term, results: json.results ?? [], error: json.warning ?? null });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState((s) => ({ ...s, error: (e as Error).message }));
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  return { ...state, loading };
}
