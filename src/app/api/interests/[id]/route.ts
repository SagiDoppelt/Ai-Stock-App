import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { apiError } from "@/lib/api";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    await prepo.removeInterest(await getDb(), user.id, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
