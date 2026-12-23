import Link from "next/link";
import type { PriceOnlyHolding } from "@/lib/calc/portfolio";
import { Change } from "@/components/ui/primitives";

/** Compact list of holdings without a quantity: symbol and percent change since purchase. */
export function PriceOnlyList({ rows }: { rows: PriceOnlyHolding[] }) {
  if (!rows.length) return null;
  return (
    <ul className="mb-3 space-y-1 text-sm">
      {rows.slice(0, 6).map((r) => (
        <li key={r.id} className="flex justify-between">
          <Link href={`/stocks/${encodeURIComponent(r.symbol)}`} className="font-mono font-semibold hover:text-accent">
            {r.symbol}
          </Link>
          {r.changePct != null ? <Change value={r.changePct * 100} /> : <span className="text-xs text-muted">אין מחיר כרגע</span>}
        </li>
      ))}
    </ul>
  );
}
