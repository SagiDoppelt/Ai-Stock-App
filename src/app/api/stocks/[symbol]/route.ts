import { NextResponse } from "next/server";
import { getStockReport, normalizeSymbol } from "@/lib/services/stock-service";
import { apiError } from "@/lib/api";
import { requireAccess } from "@/lib/auth";

export async function GET(_req: Request, ctx: RouteContext<"/api/stocks/[symbol]">) {
  try {
    await requireAccess();
    const symbol = normalizeSymbol((await ctx.params).symbol);
    if (!symbol) return NextResponse.json({ error: "סימול מניה לא תקין" }, { status: 400 });
    const r = await getStockReport(symbol);
    if (r.notFound) return NextResponse.json({ error: `לא נמצאו נתונים עבור ${symbol}` }, { status: 404 });
    const { candles, ...rest } = r;
    return NextResponse.json({ ...rest, candles: { ...candles, data: candles.data.slice(-260) } });
  } catch (e) {
    return apiError(e);
  }
}
