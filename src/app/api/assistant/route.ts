import { NextResponse, connection, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { apiError } from "@/lib/api";
import { assistantMessageSchema } from "@/lib/validation";
import { AssistantLimitError, AssistantUnavailableError, getAssistantState, startTurn } from "@/lib/assistant/service";

/** ?conversation=<id> opens one, ?conversation=new starts empty, nothing = the latest. */
export async function GET(req: NextRequest) {
  try {
    await connection();
    const user = await requireUser();
    const raw = req.nextUrl.searchParams.get("conversation");
    const id = raw === null ? undefined : raw === "new" ? null : z.string().uuid().parse(raw);
    return NextResponse.json(await getAssistantState(await getDb(), user.id, id));
  } catch (e) {
    return apiError(e);
  }
}

/** Streams one JSON event per line. */
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const input = assistantMessageSchema.parse(await req.json());
    const stream = await startTurn(await getDb(), user.id, input, { signal: req.signal });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
  } catch (e) {
    if (e instanceof AssistantUnavailableError) return NextResponse.json({ error: e.message }, { status: 503 });
    if (e instanceof AssistantLimitError) return NextResponse.json({ error: e.message }, { status: 429 });
    return apiError(e);
  }
}
