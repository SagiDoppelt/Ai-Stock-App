import { NextResponse, connection } from "next/server";
import { sql } from "drizzle-orm";
import { configStatus } from "@/lib/config/env";
import { getDb } from "@/lib/db/client";

/** Health/config check. Reports which integrations are configured (never the secrets). */
export async function GET() {
  await connection();
  let database: "ok" | "error" = "ok";
  try {
    const db = await getDb();
    await db.execute(sql`select 1`);
  } catch (e) {
    console.error("[health] database check failed", e);
    database = "error";
  }
  return NextResponse.json({ status: database === "ok" ? "ok" : "degraded", database, config: configStatus() }, { status: database === "ok" ? 200 : 503 });
}
