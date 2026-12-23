/**
 * Portfolio accounting.
 *
 * Cost basis method: FIFO (first in, first out). Each sell consumes the
 * oldest open lots first; realized P&L = sell proceeds − cost of consumed
 * lots. This is the default method the IRS applies when no lot is
 * specified, and it is deterministic and easy to audit.
 *
 * Fees: an optional per-transaction fee is added to the cost of buys and
 * subtracted from the proceeds of sells.
 *
 * Purchases without a quantity: the share count is unknown and never
 * assumed. They are kept out of lots, totals and weights, and reported in
 * `priceOnly` with just the percent change since the purchase price.
 *
 * Known limitations (shown in the UI):
 *  - Dividends are not included in returns unless entered manually as cash.
 *  - Stock splits are not adjusted automatically; enter split-adjusted
 *    quantities and prices.
 *  - All amounts are assumed to be in USD; no FX conversion is applied.
 */

export interface Transaction {
  id: string;
  symbol: string;
  type: "buy" | "sell";
  quantity: number | null;
  price: number;
  fee: number;
  date: string; // YYYY-MM-DD
}

export interface Lot {
  quantity: number;
  costPerShare: number; // includes allocated buy fee
  date: string;
}

export interface Position {
  symbol: string;
  quantity: number;
  costBasis: number;
  avgCost: number;
  realizedPnl: number;
  lots: Lot[];
}

export interface PositionValuation extends Position {
  price: number | null;
  marketValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPnlPct: number | null;
  weight: number | null;
  sector: string | null;
}

/** A purchase recorded without a quantity. */
export interface PriceOnlyHolding {
  id: string;
  symbol: string;
  buyPrice: number;
  date: string;
  price: number | null;
  changePct: number | null;
  sector: string | null;
}

export interface PortfolioSummary {
  positions: PositionValuation[];
  priceOnly: PriceOnlyHolding[];
  totalMarketValue: number | null;
  totalCostBasis: number;
  unrealizedPnl: number | null;
  realizedPnl: number;
  totalReturnPct: number | null;
  sectorExposure: { sector: string; weight: number }[];
  /** Herfindahl–Hirschman index of position weights (0..1). Higher = more concentrated. */
  concentrationHHI: number | null;
  largestWeight: number | null;
  warnings: string[];
}

export class PortfolioError extends Error {}

const EPS = 1e-9;

const hasQuantity = (t: Transaction): t is Transaction & { quantity: number } => t.quantity != null;

/** Replays transactions in date order and returns open positions with FIFO lots. */
export function buildPositions(transactions: Transaction[]): Map<string, Position> {
  for (const t of transactions)
    if (t.quantity == null && t.type === "sell") throw new PortfolioError(`כדי לרשום מכירה של ${t.symbol} צריך להזין כמות.`);
  const sorted = transactions.filter(hasQuantity).sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));
  const map = new Map<string, Position>();
  for (const t of sorted) {
    if (t.quantity <= 0) throw new PortfolioError(`עסקה ${t.id}: הכמות חייבת להיות חיובית.`);
    if (t.price < 0) throw new PortfolioError(`עסקה ${t.id}: המחיר לא יכול להיות שלילי.`);
    const sym = t.symbol.toUpperCase();
    const pos = map.get(sym) ?? { symbol: sym, quantity: 0, costBasis: 0, avgCost: 0, realizedPnl: 0, lots: [] };
    if (t.type === "buy") {
      pos.lots.push({ quantity: t.quantity, costPerShare: (t.quantity * t.price + (t.fee || 0)) / t.quantity, date: t.date });
    } else {
      let remaining = t.quantity;
      const open = pos.lots.reduce((a, l) => a + l.quantity, 0);
      if (remaining > open + EPS)
        throw new PortfolioError(`מכירה של ${t.quantity} ${sym} בתאריך ${t.date} גדולה מ-${open} המניות שהוחזקו באותו תאריך.`);
      let cost = 0;
      while (remaining > EPS && pos.lots.length) {
        const lot = pos.lots[0];
        const take = Math.min(lot.quantity, remaining);
        cost += take * lot.costPerShare;
        lot.quantity -= take;
        remaining -= take;
        if (lot.quantity <= EPS) pos.lots.shift();
      }
      const proceeds = t.quantity * t.price - (t.fee || 0);
      pos.realizedPnl += proceeds - cost;
    }
    pos.quantity = pos.lots.reduce((a, l) => a + l.quantity, 0);
    pos.costBasis = pos.lots.reduce((a, l) => a + l.quantity * l.costPerShare, 0);
    pos.avgCost = pos.quantity > EPS ? pos.costBasis / pos.quantity : 0;
    map.set(sym, pos);
  }
  return map;
}

export function valuePortfolio(
  transactions: Transaction[],
  prices: Record<string, number | null>,
  sectors: Record<string, string | null> = {},
): PortfolioSummary {
  const positions = buildPositions(transactions);
  const warnings: string[] = [];
  const realizedPnl = [...positions.values()].reduce((a, p) => a + p.realizedPnl, 0);
  const open = [...positions.values()].filter((p) => p.quantity > EPS);
  const valued: PositionValuation[] = open.map((p) => {
    const price = prices[p.symbol] ?? null;
    if (price == null) warnings.push(`אין מחיר עדכני ל-${p.symbol}, ולכן היא לא נכללת בשווי השוק.`);
    const marketValue = price == null ? null : price * p.quantity;
    const unrealized = marketValue == null ? null : marketValue - p.costBasis;
    return {
      ...p,
      price,
      marketValue,
      unrealizedPnl: unrealized,
      unrealizedPnlPct: unrealized == null || p.costBasis === 0 ? null : unrealized / p.costBasis,
      weight: null,
      sector: sectors[p.symbol] ?? null,
    };
  });
  const pricedValue = valued.reduce((a, p) => a + (p.marketValue ?? 0), 0);
  const allPriced = valued.every((p) => p.marketValue != null);
  const totalMarketValue = valued.length === 0 ? 0 : pricedValue > 0 || allPriced ? pricedValue : null;
  for (const p of valued) p.weight = p.marketValue != null && pricedValue > 0 ? p.marketValue / pricedValue : null;
  const totalCostBasis = valued.reduce((a, p) => a + p.costBasis, 0);
  const unrealizedPnl = allPriced ? valued.reduce((a, p) => a + (p.unrealizedPnl ?? 0), 0) : null;

  // Total return on capital ever invested: (unrealized + realized) / total buy cost.
  const totalInvested = transactions
    .filter(hasQuantity)
    .filter((t) => t.type === "buy")
    .reduce((a, t) => a + t.quantity * t.price + (t.fee || 0), 0);
  const totalReturnPct = unrealizedPnl == null || totalInvested === 0 ? null : (unrealizedPnl + realizedPnl) / totalInvested;

  const sectorMap = new Map<string, number>();
  for (const p of valued) {
    if (p.weight == null) continue;
    const s = p.sector ?? "Unknown";
    sectorMap.set(s, (sectorMap.get(s) ?? 0) + p.weight);
  }
  const weights = valued.map((p) => p.weight).filter((w): w is number => w != null);
  const hhi = weights.length ? weights.reduce((a, w) => a + w * w, 0) : null;
  const largest = weights.length ? Math.max(...weights) : null;
  if (largest != null && largest > 0.25) warnings.push(`הפוזיציה הגדולה ביותר היא ${(largest * 100).toFixed(1)}% מהתיק.`);

  const priceOnly: PriceOnlyHolding[] = transactions
    .filter((t) => t.quantity == null)
    .map((t) => {
      const symbol = t.symbol.toUpperCase();
      const price = prices[symbol] ?? null;
      return { id: t.id, symbol, buyPrice: t.price, date: t.date, price, changePct: price == null || t.price <= 0 ? null : price / t.price - 1, sector: sectors[symbol] ?? null };
    });

  return {
    priceOnly,
    positions: valued.sort((a, b) => (b.marketValue ?? 0) - (a.marketValue ?? 0)),
    totalMarketValue,
    totalCostBasis,
    unrealizedPnl,
    realizedPnl,
    totalReturnPct,
    sectorExposure: [...sectorMap.entries()].map(([sector, weight]) => ({ sector, weight })).sort((a, b) => b.weight - a.weight),
    concentrationHHI: hhi,
    largestWeight: largest,
    warnings,
  };
}
