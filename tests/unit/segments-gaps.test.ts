import { describe, expect, it } from "vitest";
import { missingDataReasons } from "@/lib/calc/screener";
import { segmentRows } from "@/lib/calc/segments";
import type { SegmentData } from "@/lib/types/market";

const seg = (segments: SegmentData["segments"]): SegmentData => ({
  symbol: "T",
  segments,
  sourceUrl: null,
  meta: { source: "fmp", freshness: "end_of_day", asOf: null, isDemo: false },
});

describe("segmentRows", () => {
  it("drops segments missing from the latest year and measures growth from each segment's first year", () => {
    const { lastPeriod, rows } = segmentRows(
      seg([
        { segment: "GPU", values: [{ period: "FY2017", revenue: 50 }] },
        { segment: "Data Center", values: [{ period: "FY2024", revenue: 100 }, { period: "FY2025", revenue: 200 }, { period: "FY2026", revenue: 400 }] },
        { segment: "New", values: [{ period: "FY2026", revenue: 100 }] },
      ]),
    );
    expect(lastPeriod).toBe("FY2026");
    expect(rows.map((r) => r.name)).toEqual(["Data Center", "New"]);
    expect(rows[0]).toMatchObject({ share: 0.8, yoy: 1, since: "FY2024" });
    expect(rows[0].cagr).toBeCloseTo(1);
    expect(rows[1]).toMatchObject({ yoy: null, cagr: null, since: null });
  });

  it("does not present a gap of several years as yearly change", () => {
    const { rows } = segmentRows(seg([{ segment: "A", values: [{ period: "FY2020", revenue: 100 }, { period: "FY2026", revenue: 200 }] }]));
    expect(rows[0].yoy).toBeNull();
    expect(rows[0].since).toBe("FY2020");
  });
});

describe("missingDataReasons", () => {
  const ok = { data: {}, error: null };
  const no = (error: string) => ({ data: null, error });
  const reports = [
    { symbol: "AAPL", metrics: ok, estimates: ok },
    { symbol: "AVGO", metrics: ok, estimates: no("plan") },
    { symbol: "CAT", metrics: no("busy"), estimates: no("plan") },
  ];
  it("groups stocks by reason, and ignores forecasts when the basis is reported growth", () => {
    expect(missingDataReasons(reports, "forward").map((g) => [g.reason, g.symbols])).toEqual([["plan", ["AVGO", "CAT"]], ["busy", ["CAT"]]]);
    expect(missingDataReasons(reports, "ttm").map((g) => g.symbols)).toEqual([["CAT"]]);
  });
});
