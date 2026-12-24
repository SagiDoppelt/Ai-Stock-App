import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultGrowthBasis } from "@/lib/calc/screener";
import { fmtDateTime } from "@/lib/format";
import { FinnhubClient } from "@/lib/providers/finnhub";
import { mapReportedStatements, type ReportedFiling } from "@/lib/providers/finnhub-statements";
import { LiveProvider } from "@/lib/providers/live-provider";
import type { ScreenerRow } from "@/lib/types/market";

afterEach(() => vi.unstubAllGlobals());

const meta = (asOf: string) => ({ source: "finnhub", freshness: "end_of_day" as const, asOf, isDemo: false });
const facts = (o: Record<string, number>) => Object.entries(o).map(([k, value]) => ({ concept: `us-gaap_${k}`, value }));
function filing(year: number, o: { ic?: Record<string, number>; bs?: Record<string, number>; cf?: Record<string, number> } = {}): ReportedFiling {
  return {
    year,
    quarter: 0,
    form: "10-K",
    endDate: `${year}-12-31 00:00:00`,
    report: { ic: facts({ Revenues: year, ...o.ic }), bs: facts(o.bs ?? {}), cf: facts(o.cf ?? {}) },
  };
}

describe("Finnhub reported statements", () => {
  it("maps reported values oldest first and leaves unreported values null", () => {
    const st = mapReportedStatements(
      "T",
      [
        filing(2025, {
          ic: { NetIncomeLoss: 10 },
          bs: { Assets: 100, StockholdersEquity: 40, LongTermDebtNoncurrent: 20, LongTermDebtCurrent: 3, CommercialPaper: 2 },
          cf: { NetCashProvidedByUsedInOperatingActivities: 30, PaymentsToAcquirePropertyPlantAndEquipment: 12 },
        }),
        filing(2024),
      ],
      [{ period: "2025-12-31", v: 1.5 }],
      5,
      meta,
    )!;
    expect(st.income.map((i) => i.period)).toEqual(["FY2024", "FY2025"]);
    expect(st.income[1]).toMatchObject({ revenue: 2025, netIncome: 10, eps: 1.5, operatingIncome: null });
    expect(st.balance[1]).toMatchObject({ totalDebt: 25, totalLiabilities: 60 });
    expect(st.balance[0]).toMatchObject({ totalDebt: null, totalLiabilities: null });
    expect(st.cashFlow[1]).toMatchObject({ capitalExpenditure: -12, freeCashFlow: 18 });
  });

  it("does not count current debt twice", () => {
    const debt = (bs: Record<string, number>) => mapReportedStatements("T", [filing(2025, { bs })], [], 5, meta)!.balance[0].totalDebt;
    expect(debt({ DebtCurrent: 5, ShortTermBorrowings: 2, LongTermDebtCurrent: 3, LongTermDebtNoncurrent: 20 })).toBe(25);
    expect(debt({ LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities: 30, ShortTermBorrowings: 2 })).toBe(32);
  });

  it("does not derive total liabilities when minority interests make it inexact", () => {
    const st = mapReportedStatements("T", [filing(2025, { bs: { Assets: 100, StockholdersEquity: 40, MinorityInterest: 5 } })], [], 5, meta)!;
    expect(st.balance[0].totalLiabilities).toBeNull();
  });

  it("stops at a missing year so growth rates stay correct", () => {
    const st = mapReportedStatements("T", [filing(2025), filing(2024), filing(2022)], [], 5, meta)!;
    expect(st.income.map((i) => i.period)).toEqual(["FY2024", "FY2025"]);
  });

  it("hides reported EPS when the share count suggests a split and no adjusted series exists", () => {
    const y = (year: number, shares: number) => filing(year, { ic: { EarningsPerShareDiluted: 2, WeightedAverageNumberOfDilutedSharesOutstanding: shares } });
    const eps = (a: number, b: number) => mapReportedStatements("T", [y(2025, a), y(2024, b)], [], 5, meta)!.income.map((i) => i.eps);
    expect(eps(1000, 100)).toEqual([null, null]);
    expect(eps(100, 101)).toEqual([2, 2]);
  });

  it("returns null when there are no filings", () => {
    expect(mapReportedStatements("TSM", [], [], 5, meta)).toBeNull();
  });
});

describe("Finnhub without an FMP key", () => {
  const stub = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

  it("uses the forward P/E Finnhub returns", async () => {
    stub(200, { metric: { forwardPE: 21.5 } });
    expect((await new LiveProvider("k", undefined).getMetrics("AAPL"))?.forwardPE).toBe(21.5);
  });
  it("surfaces a rate limit instead of returning empty metrics", async () => {
    stub(429, {});
    await expect(new LiveProvider("k", undefined).getMetrics("AAPL")).rejects.toMatchObject({ kind: "rate_limited" });
  });
  it("reports price history as not configured", async () => {
    await expect(new LiveProvider("k", undefined).getCandles("AAPL", 30)).rejects.toMatchObject({ kind: "not_configured" });
  });
  it("does not show a foreign-currency market cap as dollars", async () => {
    stub(200, { name: "TSMC", currency: "TWD", marketCapitalization: 56900000 });
    expect((await new FinnhubClient("k").profile("TSM"))?.marketCap).toBeNull();
    stub(200, { name: "Apple", currency: "USD", marketCapitalization: 5 });
    expect((await new FinnhubClient("k").profile("AAPL"))?.marketCap).toBe(5e6);
  });
  it("explains data the FMP plan does not include", async () => {
    stub(402, {});
    await expect(new LiveProvider(undefined, "k").getCandles("AAPL", 30)).rejects.toMatchObject({ kind: "plan_limit" });
  });
  it("lists only main SEC forms with sec.gov links", async () => {
    stub(200, [
      { form: "4", filedDate: "2026-01-02 00:00:00", filingUrl: "https://www.sec.gov/a" },
      { form: "10-K", filedDate: "2026-01-01 00:00:00", filingUrl: "https://www.sec.gov/b" },
      { form: "8-K", filedDate: "2026-01-01 00:00:00", filingUrl: "https://example.com/c" },
    ]);
    expect(await new FinnhubClient("k").getFilings("AAPL")).toEqual([{ form: "10-K", filedAt: "2026-01-01", url: "https://www.sec.gov/b", description: null }]);
  });
});

describe("statement dates", () => {
  it("shows a plain date as that day", () => {
    expect(fmtDateTime("2026-09-26")).toContain("26");
  });
});

describe("screener growth basis", () => {
  const row = (o: Partial<ScreenerRow>) => ({ forwardRevenueCagr: null, forwardEpsCagr: null, ...o }) as ScreenerRow;
  it("falls back to reported growth only when no forecasts exist", () => {
    expect(defaultGrowthBasis([row({}), row({})])).toBe("ttm");
    expect(defaultGrowthBasis([row({}), row({ forwardEpsCagr: 0.1 })])).toBe("forward");
  });
});
