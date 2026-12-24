import { NextResponse, type NextRequest } from "next/server";
import { requireAccess } from "@/lib/auth";
import { apiError } from "@/lib/api";
import { getMarketNews } from "@/lib/services/market-service";

export async function GET(req: NextRequest) {
  try {
    await requireAccess();
  } catch (e) {
    return apiError(e);
  }
  const category = req.nextUrl.searchParams.get("category");
  const sector = req.nextUrl.searchParams.get("sector");
  const news = await getMarketNews();
  const items = news.data.filter((n) => (!category || n.category === category) && (!sector || n.sectors.includes(sector)));
  return NextResponse.json({ items, error: news.error }, { status: news.error && !items.length ? 502 : 200 });
}
