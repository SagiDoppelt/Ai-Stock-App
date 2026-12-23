import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { transactionSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

type Ctx = RouteContext<"/api/portfolios/[id]/transactions/[txId]">;

export async function PUT(req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { id, txId } = await ctx.params;
    await repo.updateTransaction(await getDb(), user.id, id, txId, transactionSchema.parse(await req.json()));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireUser();
    const { id, txId } = await ctx.params;
    await repo.deleteTransaction(await getDb(), user.id, id, txId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
