import { NextResponse, connection, type NextRequest } from "next/server";
import { getMarketNews } from "@/lib/services/market-service";

export async function GET(req: NextRequest) {
  await connection();
  const category = req.nextUrl.searchParams.get("category");
  const sector = req.nextUrl.searchParams.get("sector");
  const news = await getMarketNews();
  const items = news.data.filter((n) => (!category || n.category === category) && (!sector || n.sectors.includes(sector)));
  return NextResponse.json({ items, error: news.error }, { status: news.error && !items.length ? 502 : 200 });
}
