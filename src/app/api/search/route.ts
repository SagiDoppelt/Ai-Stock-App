import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getProviders } from "@/lib/providers";
import { apiError } from "@/lib/api";
import { requireAccess } from "@/lib/auth";

const schema = z.object({ q: z.string().trim().min(1).max(40) });

export async function GET(req: NextRequest) {
  try {
    await requireAccess();
    const { q } = schema.parse({ q: req.nextUrl.searchParams.get("q") ?? "" });
    const p = getProviders();
    const results = await p.market.search(q);
    return NextResponse.json({
      results,
      warning: p.mode === "demo" ? "מצב דמו: אפשר לחפש רק חברות בדיוניות שהסימול שלהן מתחיל ב-X-." : null,
    });
  } catch (e) {
    return apiError(e);
  }
}
