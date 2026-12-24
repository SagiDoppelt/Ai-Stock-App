import { NextResponse, type NextRequest } from "next/server";
import { screen, screenerFiltersSchema } from "@/lib/calc/screener";
import { getUniverseReports, reportToScreenerRow } from "@/lib/services/stock-service";
import { coveredReports } from "@/lib/services/coverage";
import { apiError } from "@/lib/api";
import { requireAccess } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    await requireAccess();
    const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
    const filters = screenerFiltersSchema.parse(
      Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v === "" || v === "any" ? null : v])),
    );
    const rows = coveredReports(await getUniverseReports()).map(reportToScreenerRow);
    return NextResponse.json({ filters, results: screen(rows, filters) });
  } catch (e) {
    return apiError(e);
  }
}
