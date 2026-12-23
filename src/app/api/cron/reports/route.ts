/**
 * Scheduler entry point. Works with Vercel Cron (GET with
 * "Authorization: Bearer $CRON_SECRET") or Google Cloud Scheduler (same header).
 * Cron schedules are in UTC, so we schedule both DST variants and let
 * `shouldGenerateReport` decide in America/New_York time, including
 * holidays and early closes. Add ?force=1 to bypass the time window.
 */
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/config/env";
import { shouldGenerateReport } from "@/lib/market/calendar";
import { reportKindSchema } from "@/lib/validation";
import { generateAndStoreReport } from "@/lib/reports/service";
import { apiError } from "@/lib/api";
import { getDb } from "@/lib/db/client";
import { reportExists } from "@/lib/db/repo";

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
    const kind = reportKindSchema.parse(req.nextUrl.searchParams.get("kind"));
    const force = req.nextUrl.searchParams.get("force") === "1";
    const check = shouldGenerateReport(kind, new Date());
    if (!force && !check.ok) return NextResponse.json({ skipped: true, reason: check.reason, nyDate: check.nyDate });
    // Two UTC schedules cover both DST offsets; both can land inside the window,
    // so generate once per kind per market date (avoids duplicate AI cost).
    if (!force && (await reportExists(await getDb(), kind, check.nyDate))) {
      return NextResponse.json({ skipped: true, reason: "Already generated for this market date", nyDate: check.nyDate });
    }
    const result = await generateAndStoreReport(kind);
    return NextResponse.json({ generated: true, ...result });
  } catch (e) {
    return apiError(e);
  }
}
