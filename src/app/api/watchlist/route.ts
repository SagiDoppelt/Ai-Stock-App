import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { nameSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

export async function GET() {
  try {
    const user = await requireUser();
    return NextResponse.json({ watchlists: await repo.listWatchlists(await getDb(), user.id) });
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { name } = nameSchema.parse(await req.json());
    return NextResponse.json(await repo.createWatchlist(await getDb(), user.id, name), { status: 201 });
  } catch (e) {
    return apiError(e);
  }
}
