import { describe, expect, it } from "vitest";
import { coveredReports, visibleError, visibleErrors } from "@/lib/services/coverage";

const ok = { error: null, errorKind: null };
const plan = { error: "not in plan", errorKind: "plan_limit" as const };
const quota = { error: "quota used", errorKind: "quota_exhausted" as const };

describe("plan coverage", () => {
  it("hides what the plan does not include but still reports temporary failures", () => {
    expect(visibleError(plan)).toBeNull();
    expect(visibleError(quota)).toBe("quota used");
    expect(visibleErrors([plan, quota, quota, ok])).toEqual(["quota used"]);
  });

  it("leaves uncovered stocks out of lists and keeps stocks with a temporary failure", () => {
    const reports = [
      { symbol: "AAPL", candles: ok, estimates: ok },
      { symbol: "AVGO", candles: plan, estimates: plan },
      { symbol: "LLY", candles: ok, estimates: plan },
      { symbol: "MSFT", candles: quota, estimates: ok },
    ];
    expect(coveredReports(reports).map((r) => r.symbol)).toEqual(["AAPL", "MSFT"]);
  });

  it("does not empty the lists when a kind of data is refused for every stock", () => {
    const reports = [
      { symbol: "AAPL", candles: ok, estimates: plan },
      { symbol: "AVGO", candles: plan, estimates: plan },
    ];
    expect(coveredReports(reports).map((r) => r.symbol)).toEqual(["AAPL"]);
  });
});
