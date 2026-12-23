import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import { preferencesSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

export async function GET() {
  try {
    const user = await requireUser();
    return NextResponse.json({ preferences: await repo.getPreferences(await getDb(), user.id) });
  } catch (e) {
    return apiError(e);
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireUser();
    const prefs = preferencesSchema.parse(await req.json());
    return NextResponse.json({ preferences: await repo.savePreferences(await getDb(), user.id, prefs) });
  } catch (e) {
    return apiError(e);
  }
}
