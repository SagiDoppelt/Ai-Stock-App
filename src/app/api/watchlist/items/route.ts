import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { symbolSchema, watchItemSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { symbol, watchlistId } = watchItemSchema.parse(await req.json());
    const id = await repo.addToWatchlist(await getDb(), user.id, symbol, watchlistId);
    return NextResponse.json({ watchlistId: id, symbol }, { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireUser();
    const { watchlistId, symbol } = z
      .object({ watchlistId: z.string().uuid(), symbol: symbolSchema })
      .parse(Object.fromEntries(req.nextUrl.searchParams.entries()));
    await repo.removeFromWatchlist(await getDb(), user.id, watchlistId, symbol);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
