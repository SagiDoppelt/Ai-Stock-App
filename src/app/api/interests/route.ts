import { NextResponse, connection } from "next/server";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import * as prepo from "@/lib/db/personalization-repo";
import { addInterestSchema } from "@/lib/validation";
import { getInterestsView } from "@/lib/services/personalization-service";
import { TOPIC_BY_ID } from "@/lib/personalization/topics";
import { apiError } from "@/lib/api";
import { NotFoundError } from "@/lib/db/repo";

export async function GET() {
  try {
    await connection();
    const user = await requireUser();
    return NextResponse.json(await getInterestsView(user.id));
  } catch (e) {
    return apiError(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = addInterestSchema.parse(await req.json());
    if (input.kind === "topic" && !TOPIC_BY_ID[input.value]) throw new NotFoundError("הנושא");
    await prepo.addInterest(await getDb(), user.id, input.kind, input.value);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
