/**
 * One rule for data the provider plan does not include:
 *  - not in the plan, or simply not reported -> hidden
 *  - failed request or used-up quota         -> shown with a short note
 * The plan is learned from HTTP 402 answers, which request-budget.ts remembers.
 */
import type { Loaded } from "./result";

type Status = Pick<Loaded<unknown>, "error" | "errorKind">;

export const notInPlan = (l: Status) => l.errorKind === "plan_limit";

/** The reason to show for missing data, or null when it should just be hidden. */
export const visibleError = (l: Status) => (notInPlan(l) ? null : l.error);

export const visibleErrors = (items: Status[]) => [...new Set(items.map(visibleError).filter((e): e is string => Boolean(e)))];

/**
 * Stocks for the main lists of the advanced tools: leaves out those whose price
 * history or forecasts are not in the plan. If a kind of data is refused for
 * every stock, it says nothing about a single stock and is ignored.
 */
export function coveredReports<R extends { candles: Status; estimates: Status }>(reports: R[]): R[] {
  const checks = (["candles", "estimates"] as const).filter((k) => reports.some((r) => r[k].errorKind == null));
  return reports.filter((r) => checks.every((k) => !notInPlan(r[k])));
}
