import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { resetLearnedSchema } from "@/lib/validation";
import { apiError } from "@/lib/api";

/** Forgets one learned preference (keyType + key) or all of them (empty body). */
export async function DELETE(req: Request) {
  try {
    const user = await requireUser();
    const body = resetLearnedSchema.parse(await req.json().catch(() => ({})));
    await prepo.resetLearned(await getDb(), user.id, body.keyType && body.key ? { keyType: body.keyType, key: body.key } : undefined);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
