import "server-only";
/** Assistant service: limits, saved conversations and streaming around the agent loop. */
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/config/env";
import type { Db } from "@/lib/db/client";
import * as arepo from "@/lib/db/assistant-repo";
import { buildMessages, createClient, modelErrorMessage, runTurn, type AssistantEvent } from "./agent";

/** Limits reset at midnight in Israel. */
export const assistantDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(now);
const limits = () => ({ user: env.assistantDailyLimit, global: env.assistantGlobalDailyLimit });
export const assistantEnabled = () => env.aiProvider === "anthropic" && Boolean(env.anthropicKey);

export class AssistantUnavailableError extends Error {}
export class AssistantLimitError extends Error {}

export interface AssistantState {
  enabled: boolean;
  remaining: number;
  limit: number;
  conversations: { id: string; title: string }[];
  conversation: Awaited<ReturnType<typeof arepo.getConversation>> | null;
}

/** `conversationId`: undefined = the latest one, null = a new empty chat. */
export async function getAssistantState(db: Db, userId: string, conversationId?: string | null): Promise<AssistantState> {
  const conversations = await arepo.listConversations(db, userId);
  const id = conversationId === undefined ? conversations[0]?.id : conversationId;
  return {
    enabled: assistantEnabled(),
    remaining: await arepo.remainingMessages(db, userId, assistantDay(), limits()),
    limit: env.assistantDailyLimit,
    conversations,
    conversation: id ? await arepo.getConversation(db, userId, id) : null,
  };
}

// One answer at a time per user (per server process).
const busy = new Set<string>();

/**
 * Checks limits, then returns a stream of JSON lines (one AssistantEvent per line).
 * Throws before streaming when the message cannot be accepted.
 */
export async function startTurn(
  db: Db,
  userId: string,
  input: { conversationId?: string | null; message: string },
  opts: { client?: Pick<Anthropic, "beta">; signal?: AbortSignal } = {},
): Promise<ReadableStream<Uint8Array>> {
  if (!assistantEnabled()) throw new AssistantUnavailableError("העוזר לא פעיל: לא הוגדר מפתח API של Anthropic.");
  if (busy.has(userId)) throw new AssistantLimitError("העוזר עדיין עונה על ההודעה הקודמת.");
  busy.add(userId);
  const day = assistantDay();
  let conversationId: string;
  let history: { messages: arepo.MessageView[]; actions: arepo.ActionView[] } = { messages: [], actions: [] };
  try {
    if (input.conversationId) history = await arepo.getConversation(db, userId, input.conversationId);
    const allowed = await arepo.reserveMessage(db, userId, day, limits());
    if (allowed === "user_limit") throw new AssistantLimitError(`הגעתם למכסה של ${env.assistantDailyLimit} הודעות ביום. היא מתאפסת בחצות.`);
    if (allowed === "global_limit") throw new AssistantLimitError("העוזר הגיע למכסה היומית הכוללת. היא מתאפסת בחצות.");
    conversationId = input.conversationId ?? (await arepo.createConversation(db, userId, input.message));
    await arepo.addMessage(db, userId, conversationId, { role: "user", text: input.message });
  } catch (e) {
    busy.delete(userId);
    throw e;
  }

  const messageId = randomUUID();
  const abort = new AbortController();
  opts.signal?.addEventListener("abort", () => abort.abort(), { once: true });
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: AssistantEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          open = false; // The browser went away.
        }
      };
      let billed = false;
      let proposals = 0;
      const remaining = () => arepo.remainingMessages(db, userId, day, limits()).catch(() => 0);
      try {
        emit({ type: "start", conversationId, messageId });
        const text = await runTurn({
          client: opts.client ?? createClient(),
          messages: buildMessages(history, input.message),
          signal: abort.signal,
          emit,
          onResponse: () => (billed = true),
          ctx: {
            db,
            userId,
            conversationId,
            messageId,
            onAction: (action) => {
              proposals++;
              emit({ type: "action", action });
            },
          },
        });
        await arepo.addMessage(db, userId, conversationId, { id: messageId, role: "assistant", text });
        emit({ type: "done", text, remaining: await remaining() });
      } catch (e) {
        const message = modelErrorMessage(e);
        // Log the type only: provider errors can repeat request details.
        if (!abort.signal.aborted) console.error("[assistant] turn failed:", e instanceof Error ? e.constructor.name : "unknown", (e as { status?: number })?.status ?? "");
        // Cards that were already shown must stay attached to a message.
        if (proposals) await arepo.addMessage(db, userId, conversationId, { id: messageId, role: "assistant", text: message }).catch(() => undefined);
        // A message that never reached the model, and was not stopped by the user, does not count.
        if (!billed && !abort.signal.aborted) await arepo.refundMessage(db, userId, day).catch(() => undefined);
        emit({ type: "error", message, remaining: await remaining() });
      } finally {
        busy.delete(userId);
        if (open) {
          try {
            controller.close();
          } catch {
            // Already cancelled.
          }
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });
}
