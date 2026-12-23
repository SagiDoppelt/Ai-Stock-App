import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { apiError } from "@/lib/api";
import { deleteConversation } from "@/lib/db/assistant-repo";

export async function DELETE(_req: Request, ctx: RouteContext<"/api/assistant/conversations/[id]">) {
  try {
    const user = await requireUser();
    await deleteConversation(await getDb(), user.id, (await ctx.params).id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
