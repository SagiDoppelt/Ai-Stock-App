import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { nameSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

export async function PATCH(req: Request, ctx: RouteContext<"/api/watchlist/[id]">) {
  try {
    const user = await requireUser();
    const { name } = nameSchema.parse(await req.json());
    await repo.renameWatchlist(await getDb(), user.id, (await ctx.params).id, name);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/watchlist/[id]">) {
  try {
    const user = await requireUser();
    await repo.deleteWatchlist(await getDb(), user.id, (await ctx.params).id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
