import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getProviders } from "@/lib/providers";
import { symbolSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

export async function GET(req: NextRequest) {
  try {
    const symbols = z.array(symbolSchema).min(1).max(25).parse((req.nextUrl.searchParams.get("symbols") ?? "").split(",").filter(Boolean));
    return NextResponse.json({ quotes: await getProviders().market.getQuotes(symbols) });
  } catch (e) {
    return apiError(e);
  }
}
