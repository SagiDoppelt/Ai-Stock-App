import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { getPortfolioView } from "@/lib/services/user-service";
import { apiError } from "@/lib/api";

export async function GET(_req: Request, ctx: RouteContext<"/api/portfolios/[id]">) {
  try {
    const user = await requireUser();
    const id = (await ctx.params).id;
    await repo.getPortfolio(await getDb(), user.id, id); // ownership check -> 404
    return NextResponse.json(await getPortfolioView(user.id, id));
  } catch (e) {
    return apiError(e);
  }
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/portfolios/[id]">) {
  try {
    const user = await requireUser();
    await repo.deletePortfolio(await getDb(), user.id, (await ctx.params).id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
