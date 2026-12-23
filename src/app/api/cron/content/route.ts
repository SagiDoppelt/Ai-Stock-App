/**
 * Scheduled content refresh (Vercel Cron or Cloud Scheduler, header
 * "Authorization: Bearer $CRON_SECRET"). Fetches market news, company news,
 * SEC filings and price/earnings events for tracked and held symbols.
 * The feed also refreshes on demand (throttled), so this is a safety net.
 */
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/config/env";
import { getDb } from "@/lib/db/client";
import { allHeldSymbols } from "@/lib/db/personalization-repo";
import { refreshAllContent } from "@/lib/services/content-service";
import { apiError } from "@/lib/api";

function authorized(req: NextRequest): boolean {
  const secret = env.cronSecret;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: NextRequest) {
  if (!env.cronSecret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await refreshAllContent(await allHeldSymbols(await getDb()));
    console.info("[cron/content]", JSON.stringify(result?.sources ?? []));
    return NextResponse.json({ refreshed: true, ...result });
  } catch (e) {
    return apiError(e);
  }
}
