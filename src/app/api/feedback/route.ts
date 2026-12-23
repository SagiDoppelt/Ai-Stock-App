import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { feedbackSchema } from "@/lib/validation";
import { submitFeedback } from "@/lib/services/personalization-service";
import { apiError } from "@/lib/api";

/** Records, changes (same call, new vote) or undoes (vote: null) feedback on a content item. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { contentId, vote } = feedbackSchema.parse(await req.json());
    return NextResponse.json(await submitFeedback(user.id, contentId, vote));
  } catch (e) {
    return apiError(e);
  }
}
