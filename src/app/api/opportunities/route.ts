import { NextResponse } from "next/server";
import { getOpportunities } from "@/lib/services/market-service";
import { apiError } from "@/lib/api";
import { requireAccess } from "@/lib/auth";

export async function GET() {
  try {
    await requireAccess();
    const { scan, newsError, dataErrors } = await getOpportunities();
    return NextResponse.json({ ...scan, newsError, dataErrors });
  } catch (e) {
    return apiError(e);
  }
}
