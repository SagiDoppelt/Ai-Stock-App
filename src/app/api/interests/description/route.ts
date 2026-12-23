import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { interestDescriptionSchema } from "@/lib/validation";
import { topicsFromText } from "@/lib/personalization/topics";
import { apiError } from "@/lib/api";

/** Saves the free-text description and returns the topics it mentions, for the user to confirm (nothing is added automatically). */
export async function PUT(req: Request) {
  try {
    const user = await requireUser();
    const { description } = interestDescriptionSchema.parse(await req.json());
    await prepo.setInterestDescription(await getDb(), user.id, description);
    return NextResponse.json({ ok: true, detectedTopics: topicsFromText(description) });
  } catch (e) {
    return apiError(e);
  }
}
