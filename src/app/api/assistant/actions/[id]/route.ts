import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { apiError } from "@/lib/api";
import { assistantDecisionSchema } from "@/lib/validation";
import { resolveAction } from "@/lib/assistant/actions";

/** The user's click on a confirm card. This is the only place a proposed change runs. */
export async function POST(req: Request, ctx: RouteContext<"/api/assistant/actions/[id]">) {
  try {
    const user = await requireUser();
    const { decision } = assistantDecisionSchema.parse(await req.json());
    return NextResponse.json({ action: await resolveAction(await getDb(), user.id, (await ctx.params).id, decision) });
  } catch (e) {
    return apiError(e);
  }
}
