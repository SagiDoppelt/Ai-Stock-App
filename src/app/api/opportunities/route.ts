import { NextResponse, connection } from "next/server";
import { getOpportunities } from "@/lib/services/market-service";
import { apiError } from "@/lib/api";

export async function GET() {
  await connection();
  try {
    const { scan, newsError, dataErrors } = await getOpportunities();
    return NextResponse.json({ ...scan, newsError, dataErrors });
  } catch (e) {
    return apiError(e);
  }
}
