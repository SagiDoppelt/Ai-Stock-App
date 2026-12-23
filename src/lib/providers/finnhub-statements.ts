/**
 * Maps Finnhub "financials as reported" (10-K XBRL facts, available on the free
 * plan) to annual statements. A value that the filing does not report stays null.
 */
import type { DataMeta, FinancialStatements } from "@/lib/types/market";

interface Fact {
  concept: string;
  value: number | string | null;
}
export interface ReportedFiling {
  year: number;
  quarter: number;
  form: string;
  endDate: string;
  report: { ic?: Fact[]; bs?: Fact[]; cf?: Fact[] };
}
export type EpsSeries = { period: string; v: number }[];

/** Longest allowed distance between two consecutive fiscal year ends (52/53-week years included). */
const MAX_YEAR_GAP_DAYS = 380;
/** A larger change in share count between two years means a likely split, so reported EPS is not comparable. */
const MAX_SHARE_CHANGE = 1.4;

function reader(facts: Fact[] | undefined) {
  const map = new Map<string, number>();
  for (const f of facts ?? []) {
    const name = String(f.concept).replace(/^us-gaap[_:]/, "");
    if (typeof f.value === "number" && Number.isFinite(f.value) && !map.has(name)) map.set(name, f.value);
  }
  return {
    first: (...names: string[]) => {
      for (const n of names) if (map.has(n)) return map.get(n)!;
      return null;
    },
    hasMatch: (re: RegExp) => [...map.keys()].some((k) => re.test(k)),
  };
}
type Reader = ReturnType<typeof reader>;

/** Financial debt (loans, bonds, commercial paper). Null when no long-term debt line is reported. */
function totalDebt(bs: Reader): number | null {
  const shortTerm = bs.first("ShortTermBorrowings", "CommercialPaper", "ShortTermNonBankLoansAndNotesPayable") ?? 0;
  const inclCurrent = bs.first("LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities", "LongTermDebt");
  if (inclCurrent != null) return inclCurrent + shortTerm;
  const noncurrent = bs.first("LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations");
  if (noncurrent == null) return null;
  // DebtCurrent already covers short-term borrowings and the current part of long-term debt.
  const current = bs.first("DebtCurrent") ?? (bs.first("LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent") ?? 0) + shortTerm;
  return noncurrent + current;
}

function totalLiabilities(bs: Reader): number | null {
  const reported = bs.first("Liabilities");
  if (reported != null) return reported;
  // Some companies omit the total. Assets - equity is exact only when nothing sits between the two.
  if (bs.hasMatch(/TemporaryEquity|RedeemableNoncontrolling/)) return null;
  const all = bs.first("StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest");
  const equity = all ?? (bs.hasMatch(/^MinorityInterest$/) ? null : bs.first("StockholdersEquity"));
  const assets = bs.first("Assets");
  return assets != null && equity != null ? assets - equity : null;
}

export function mapReportedStatements(
  symbol: string,
  filings: ReportedFiling[],
  epsSeries: EpsSeries,
  limit: number,
  meta: (asOf: string) => DataMeta,
): FinancialStatements | null {
  const byEnd = new Map<string, ReportedFiling>();
  for (const f of filings) {
    const end = String(f.endDate ?? "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(end) && f.report && !byEnd.has(end)) byEnd.set(end, f);
  }
  const newestFirst = [...byEnd.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
  // Keep consecutive years only: a missing year would distort growth rates.
  const rows: typeof newestFirst = [];
  for (const row of newestFirst) {
    const prev = rows.at(-1);
    if (rows.length >= limit || (prev && (Date.parse(prev[0]) - Date.parse(row[0])) / 86400000 > MAX_YEAR_GAP_DAYS)) break;
    rows.push(row);
  }
  if (!rows.length) return null;
  rows.reverse();

  const parsed = rows.map(([date, f]) => ({ date, period: `FY${f.year}`, ic: reader(f.report.ic), bs: reader(f.report.bs), cf: reader(f.report.cf) }));

  // Old filings show EPS before later splits, so prefer Finnhub's split-adjusted series.
  const adjusted = new Map(epsSeries.map((e) => [e.period.slice(0, 10), e.v]));
  const shares = parsed.map((p) => p.ic.first("WeightedAverageNumberOfDilutedSharesOutstanding"));
  const sharesStable = shares.every((s, i) => {
    if (s == null || s <= 0) return false;
    const prev = i ? shares[i - 1]! : s;
    return Math.max(s / prev, prev / s) < MAX_SHARE_CHANGE;
  });
  const eps = (p: (typeof parsed)[number]) =>
    epsSeries.length ? (adjusted.get(p.date) ?? null) : sharesStable ? p.ic.first("EarningsPerShareDiluted") : null;

  return {
    symbol,
    periodType: "annual",
    income: parsed.map((p) => ({
      period: p.period,
      date: p.date,
      revenue: p.ic.first(
        "Revenues",
        "RevenuesNetOfInterestExpense",
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "RevenueFromContractWithCustomerIncludingAssessedTax",
        "SalesRevenueNet",
      ),
      grossProfit: p.ic.first("GrossProfit"),
      operatingIncome: p.ic.first("OperatingIncomeLoss"),
      netIncome: p.ic.first("NetIncomeLoss", "ProfitLoss"),
      eps: eps(p),
    })),
    balance: parsed.map((p) => ({
      period: p.period,
      date: p.date,
      totalAssets: p.bs.first("Assets"),
      totalLiabilities: totalLiabilities(p.bs),
      totalEquity: p.bs.first("StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"),
      totalDebt: totalDebt(p.bs),
      cash: p.bs.first("CashAndCashEquivalentsAtCarryingValue", "CashAndDueFromBanks"),
    })),
    cashFlow: parsed.map((p) => {
      const operating = p.cf.first("NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations");
      const spent = p.cf.first("PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PaymentsToAcquireOtherPropertyPlantAndEquipment");
      return {
        period: p.period,
        date: p.date,
        operatingCashFlow: operating,
        capitalExpenditure: spent == null ? null : -spent,
        freeCashFlow: operating != null && spent != null ? operating - spent : null,
      };
    }),
    meta: meta(parsed.at(-1)!.date),
  };
}
