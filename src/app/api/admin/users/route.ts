import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { listAccounts } from "@/lib/db/access-repo";
import { apiError } from "@/lib/api";

export async function GET() {
  try {
    await requireAdmin();
    return NextResponse.json({ users: await listAccounts(await getDb()) });
  } catch (e) {
    return apiError(e);
  }
}
