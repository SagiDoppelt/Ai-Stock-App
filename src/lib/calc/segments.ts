import type { SegmentData } from "@/lib/types/market";

export interface SegmentRow {
  name: string;
  lastV: number;
  share: number | null;
  yoy: number | null;
  /** Average yearly growth since `since`, the first year this segment was reported. */
  cagr: number | null;
  since: string | null;
}

const year = (period: string) => Number(period.replace(/\D/g, ""));

/** Segments reported in the latest year. Companies rename segments, so each one has its own first year. */
export function segmentRows(seg: SegmentData): { lastPeriod: string | null; rows: SegmentRow[] } {
  const lastPeriod = [...new Set(seg.segments.flatMap((s) => s.values.map((v) => v.period)))].sort().at(-1) ?? null;
  if (!lastPeriod) return { lastPeriod, rows: [] };
  const current = seg.segments.flatMap((s) => {
    const lastV = s.values.find((v) => v.period === lastPeriod)?.revenue;
    return lastV == null ? [] : [{ s, lastV }];
  });
  const total = current.reduce((a, c) => a + c.lastV, 0);
  const rows = current.map(({ s, lastV }) => {
    const prev = s.values.find((v) => year(v.period) === year(lastPeriod) - 1)?.revenue;
    const first = [...s.values].sort((a, b) => (a.period < b.period ? -1 : 1)).find((v) => v.revenue > 0);
    const years = first ? year(lastPeriod) - year(first.period) : 0;
    const cagr = first && years > 0 && lastV > 0 ? Math.pow(lastV / first.revenue, 1 / years) - 1 : null;
    return {
      name: s.segment,
      lastV,
      share: total ? lastV / total : null,
      yoy: prev && prev > 0 ? lastV / prev - 1 : null,
      cagr,
      since: cagr != null && first ? first.period : null,
    };
  });
  return { lastPeriod, rows: rows.sort((a, b) => b.lastV - a.lastV) };
}
