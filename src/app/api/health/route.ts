import { NextResponse, connection } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";

/** Public health check. Says only whether the site and its database work; details are in Settings, for admins. */
export async function GET() {
  await connection();
  let ok = true;
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
  } catch (e) {
    console.error("[health] database check failed", e);
    ok = false;
  }
  return NextResponse.json({ status: ok ? "ok" : "error" }, { status: ok ? 200 : 503 });
}
