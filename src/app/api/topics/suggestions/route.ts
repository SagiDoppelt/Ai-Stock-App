import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { topicSuggestionSchema } from "@/lib/validation";
import { TOPIC_BY_ID } from "@/lib/personalization/topics";
import { NotFoundError } from "@/lib/db/repo";
import { apiError } from "@/lib/api";

/** Follow (adds an explicit interest, by the user's choice) or dismiss a suggested topic. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = topicSuggestionSchema.parse(await req.json());
    if (!TOPIC_BY_ID[input.topicId]) throw new NotFoundError("הנושא");
    await prepo.setTopicSuggestion(await getDb(), user.id, input.topicId, input.action === "follow" ? "followed" : "dismissed", input.reason ?? null);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}

/** Brings back dismissed suggestions. */
export async function DELETE() {
  try {
    const user = await requireUser();
    await prepo.clearDismissedTopics(await getDb(), user.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
