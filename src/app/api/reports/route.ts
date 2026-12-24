import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAccess, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { reportKindSchema } from "@/lib/validation";
import { generateAndStoreReport } from "@/lib/reports/service";
import { apiError } from "@/lib/api";

export async function GET() {
  try {
    await requireAccess();
    const reports = await repo.listReports(await getDb(), 30);
    return NextResponse.json({ reports: reports.map(({ content: _c, ...r }) => r) });
  } catch (e) {
    return apiError(e);
  }
}

/** Manual "generate now" for signed-in users (the scheduled path is /api/cron/reports). */
export async function POST(req: Request) {
  try {
    await requireUser();
    const { kind } = z.object({ kind: reportKindSchema }).parse(await req.json());
    return NextResponse.json(await generateAndStoreReport(kind), { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
