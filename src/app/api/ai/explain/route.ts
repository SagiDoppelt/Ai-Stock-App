import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { aiExplainSchema } from "@/lib/validation";
import { explain, AIUnavailableError } from "@/lib/ai/explain";
import { apiError } from "@/lib/api";
import { env } from "@/lib/config/env";
import { getDb } from "@/lib/db/client";
import { refundExplanation, reserveExplanation } from "@/lib/db/assistant-repo";
import { assistantDay } from "@/lib/assistant/service";
import { modelErrorMessage } from "@/lib/assistant/agent";
import Anthropic from "@anthropic-ai/sdk";

// Simple per-user limiter (per server instance) to protect the AI budget.
const hits = new Map<string, number[]>();
function allow(userId: string, limit = 10, windowMs = 60_000) {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) return false;
  hits.set(userId, [...recent, now]);
  return true;
}

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    if (!allow(user.id)) return NextResponse.json({ error: "יותר מדי בקשות AI. המתינו דקה ונסו שוב." }, { status: 429 });
    const input = aiExplainSchema.parse(await req.json());
    // Without a key nothing is counted; explain() reports the reason.
    if (!env.anthropicKey) return NextResponse.json(await explain(input));
    const db = await getDb();
    const day = assistantDay();
    if (!(await reserveExplanation(db, user.id, day, { user: env.explainDailyLimit, global: env.explainGlobalDailyLimit }))) {
      return NextResponse.json({ error: "נגמרה המכסה היומית של הסברי AI. היא מתאפסת בחצות." }, { status: 429 });
    }
    try {
      return NextResponse.json(await explain(input));
    } catch (e) {
      // The API refused the request (bad key, no credit, overloaded), so nothing was billed.
      if (e instanceof Anthropic.APIError) {
        await refundExplanation(db, user.id, day);
        return NextResponse.json({ error: modelErrorMessage(e) }, { status: 502 });
      }
      throw e;
    }
  } catch (e) {
    if (e instanceof AIUnavailableError) return NextResponse.json({ error: e.message }, { status: 503 });
    if (e instanceof Error && !("issues" in e) && e.constructor === Error) return NextResponse.json({ error: e.message }, { status: 422 });
    return apiError(e);
  }
}
