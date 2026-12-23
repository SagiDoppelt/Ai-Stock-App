import { describe, expect, it } from "vitest";
import { buildPositions, PortfolioError, valuePortfolio, type Transaction } from "@/lib/calc/portfolio";

const tx = (o: Partial<Transaction> & Pick<Transaction, "type" | "quantity" | "price" | "date">): Transaction => ({ id: Math.random().toString(), symbol: "AAA", fee: 0, ...o });

describe("portfolio (FIFO)", () => {
  it("consumes the oldest lots first and computes realized P/L", () => {
    const p = buildPositions([
      tx({ type: "buy", quantity: 10, price: 100, date: "2024-01-01" }),
      tx({ type: "buy", quantity: 10, price: 200, date: "2024-02-01" }),
      tx({ type: "sell", quantity: 15, price: 250, date: "2024-03-01" }),
    ]).get("AAA")!;
    // cost of sold: 10*100 + 5*200 = 2000; proceeds 3750
    expect(p.realizedPnl).toBeCloseTo(1750);
    expect(p.quantity).toBe(5);
    expect(p.avgCost).toBeCloseTo(200);
  });
  it("includes fees in cost and proceeds", () => {
    const p = buildPositions([
      tx({ type: "buy", quantity: 10, price: 10, fee: 5, date: "2024-01-01" }),
      tx({ type: "sell", quantity: 10, price: 12, fee: 5, date: "2024-01-02" }),
    ]).get("AAA")!;
    expect(p.realizedPnl).toBeCloseTo(120 - 5 - 105);
  });
  it("orders by trade date regardless of entry order", () => {
    const p = buildPositions([
      tx({ type: "sell", quantity: 5, price: 20, date: "2024-02-01" }),
      tx({ type: "buy", quantity: 5, price: 10, date: "2024-01-01" }),
    ]).get("AAA")!;
    expect(p.realizedPnl).toBeCloseTo(50);
  });
  it("rejects selling more than held", () => {
    expect(() => buildPositions([tx({ type: "buy", quantity: 1, price: 1, date: "2024-01-01" }), tx({ type: "sell", quantity: 2, price: 1, date: "2024-01-02" })])).toThrow(PortfolioError);
  });
  it("rejects non-positive quantities", () => {
    expect(() => buildPositions([tx({ type: "buy", quantity: 0, price: 1, date: "2024-01-01" })])).toThrow(PortfolioError);
  });
});

describe("portfolio valuation", () => {
  const txs = [
    tx({ symbol: "AAA", type: "buy", quantity: 10, price: 100, date: "2024-01-01" }),
    tx({ symbol: "BBB", type: "buy", quantity: 10, price: 50, date: "2024-01-01" }),
  ];
  it("computes value, unrealized P/L, return, weights and sector exposure", () => {
    const s = valuePortfolio(txs, { AAA: 150, BBB: 50 }, { AAA: "Tech", BBB: "Energy" });
    expect(s.totalMarketValue).toBe(2000);
    expect(s.unrealizedPnl).toBe(500);
    expect(s.totalReturnPct).toBeCloseTo(500 / 1500);
    expect(s.positions[0].symbol).toBe("AAA");
    expect(s.positions[0].weight).toBeCloseTo(0.75);
    expect(s.sectorExposure[0]).toEqual({ sector: "Tech", weight: 0.75 });
    expect(s.concentrationHHI).toBeCloseTo(0.75 ** 2 + 0.25 ** 2);
    expect(s.warnings.some((w) => w.includes("הפוזיציה הגדולה ביותר"))).toBe(true);
  });
  it("flags missing prices instead of guessing", () => {
    const s = valuePortfolio(txs, { AAA: 150, BBB: null });
    expect(s.unrealizedPnl).toBeNull();
    expect(s.totalReturnPct).toBeNull();
    expect(s.warnings.some((w) => w.includes("BBB"))).toBe(true);
  });
  it("reports purchases without a quantity as a percent change only, outside all totals", () => {
    const unsized = tx({ id: "q", symbol: "CCC", type: "buy", quantity: null, price: 80, date: "2024-01-01" });
    const withIt = valuePortfolio([...txs, unsized], { AAA: 150, BBB: 50, CCC: 100 }, { CCC: "Tech" });
    const { priceOnly, ...rest } = withIt;
    const { priceOnly: none, ...before } = valuePortfolio(txs, { AAA: 150, BBB: 50 });
    expect(rest).toEqual(before);
    expect(none).toEqual([]);
    expect(priceOnly).toEqual([{ id: "q", symbol: "CCC", buyPrice: 80, date: "2024-01-01", price: 100, changePct: 0.25, sector: "Tech" }]);
    expect(valuePortfolio([unsized], {}).priceOnly[0]).toMatchObject({ price: null, changePct: null });
  });
  it("does not accept a sale without a quantity", () => {
    expect(() => buildPositions([tx({ type: "sell", quantity: null, price: 1, date: "2024-01-01" })])).toThrow(PortfolioError);
  });
  it("handles a user with no transactions", () => {
    const s = valuePortfolio([], {});
    expect(s.positions).toHaveLength(0);
    expect(s.totalMarketValue).toBe(0);
    expect(s.totalReturnPct).toBeNull();
  });
});
