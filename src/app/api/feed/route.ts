import { NextResponse, connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { getFeed } from "@/lib/services/personalization-service";
import { apiError } from "@/lib/api";

/** The signed-in user's ranked feed, with the reason for every item. */
export async function GET() {
  try {
    await connection();
    const user = await requireUser();
    return NextResponse.json(await getFeed(user.id));
  } catch (e) {
    return apiError(e);
  }
}
