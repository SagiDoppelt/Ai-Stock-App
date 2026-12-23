import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { transactionSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

export async function GET(_req: Request, ctx: RouteContext<"/api/portfolios/[id]/transactions">) {
  try {
    const user = await requireUser();
    return NextResponse.json({ transactions: await repo.listTransactions(await getDb(), user.id, (await ctx.params).id) });
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: Request, ctx: RouteContext<"/api/portfolios/[id]/transactions">) {
  try {
    const user = await requireUser();
    const input = transactionSchema.parse(await req.json());
    const id = await repo.addTransaction(await getDb(), user.id, (await ctx.params).id, input);
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
