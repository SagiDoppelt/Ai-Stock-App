import "server-only";
/**
 * Assistant storage: conversations, proposed actions and daily message counts.
 * Every read and write is filtered by the signed-in user's id.
 */
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "./client";
import * as s from "./schema";
import { NotFoundError } from "./repo";
import type { ActionPayload } from "@/lib/assistant/actions";

export type ActionStatus = "pending" | "done" | "cancelled" | "failed";
export interface ActionView {
  id: string;
  messageId: string;
  summary: string;
  destructive: boolean;
  status: ActionStatus;
  error: string | null;
}
export interface MessageView {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const toAction = (r: typeof s.assistantActions.$inferSelect): ActionView => ({
  id: r.id,
  messageId: r.messageId,
  summary: r.summary,
  destructive: (r.payload as ActionPayload).kind === "remove_holding",
  status: r.status,
  error: r.error,
});

async function ownedConversation(db: Db, userId: string, id: string) {
  const [c] = await db
    .select()
    .from(s.assistantConversations)
    .where(and(eq(s.assistantConversations.id, id), eq(s.assistantConversations.userId, userId)));
  if (!c) throw new NotFoundError("השיחה");
  return c;
}

export async function listConversations(db: Db, userId: string, limit = 20) {
  return db
    .select({ id: s.assistantConversations.id, title: s.assistantConversations.title })
    .from(s.assistantConversations)
    .where(eq(s.assistantConversations.userId, userId))
    .orderBy(desc(s.assistantConversations.updatedAt))
    .limit(limit);
}

export async function createConversation(db: Db, userId: string, title: string) {
  const id = randomUUID();
  await db.insert(s.assistantConversations).values({ id, userId, title: title.slice(0, 80) });
  return id;
}

export async function deleteConversation(db: Db, userId: string, id: string) {
  await ownedConversation(db, userId, id);
  await db.delete(s.assistantConversations).where(eq(s.assistantConversations.id, id));
}

export async function getConversation(db: Db, userId: string, id: string): Promise<{ id: string; messages: MessageView[]; actions: ActionView[] }> {
  await ownedConversation(db, userId, id);
  const messages = await db
    .select({ id: s.assistantMessages.id, role: s.assistantMessages.role, text: s.assistantMessages.text })
    .from(s.assistantMessages)
    .where(eq(s.assistantMessages.conversationId, id))
    .orderBy(asc(s.assistantMessages.seq));
  const actions = await db.select().from(s.assistantActions).where(eq(s.assistantActions.conversationId, id)).orderBy(asc(s.assistantActions.seq));
  return { id, messages, actions: actions.map(toAction) };
}

export async function addMessage(db: Db, userId: string, conversationId: string, m: { id?: string; role: "user" | "assistant"; text: string }) {
  await ownedConversation(db, userId, conversationId);
  await db.insert(s.assistantMessages).values({ id: m.id ?? randomUUID(), conversationId, role: m.role, text: m.text });
  await db.update(s.assistantConversations).set({ updatedAt: new Date() }).where(eq(s.assistantConversations.id, conversationId));
}

// ---------------------------------------------------------------- proposed actions
export async function createAction(db: Db, userId: string, a: { conversationId: string; messageId: string; payload: ActionPayload; summary: string }): Promise<ActionView> {
  await ownedConversation(db, userId, a.conversationId);
  const [row] = await db
    .insert(s.assistantActions)
    .values({ id: randomUUID(), userId, ...a })
    .returning();
  return toAction(row);
}

/**
 * Moves a pending action to `status` and returns its payload. Only one caller can win,
 * so a double click cannot run the same change twice.
 */
export async function claimAction(db: Db, userId: string, id: string, status: "done" | "cancelled"): Promise<{ view: ActionView; payload: ActionPayload } | null> {
  const [row] = await db
    .update(s.assistantActions)
    .set({ status, resolvedAt: new Date() })
    .where(and(eq(s.assistantActions.id, id), eq(s.assistantActions.userId, userId), eq(s.assistantActions.status, "pending")))
    .returning();
  return row ? { view: toAction(row), payload: row.payload as ActionPayload } : null;
}

export async function getAction(db: Db, userId: string, id: string): Promise<ActionView> {
  const [row] = await db
    .select()
    .from(s.assistantActions)
    .where(and(eq(s.assistantActions.id, id), eq(s.assistantActions.userId, userId)));
  if (!row) throw new NotFoundError("הפעולה");
  return toAction(row);
}

export async function failAction(db: Db, userId: string, id: string, error: string) {
  await db
    .update(s.assistantActions)
    .set({ status: "failed", error })
    .where(and(eq(s.assistantActions.id, id), eq(s.assistantActions.userId, userId)));
}

// ---------------------------------------------------------------- daily limits
const EVERYONE = "*";

/** Counts one message for `scope` unless that would pass `limit`. Atomic. */
async function reserve(db: Db, scope: string, day: string, limit: number): Promise<boolean> {
  if (limit < 1) return false;
  const rows = await db
    .insert(s.assistantUsage)
    .values({ scope, day, used: 1 })
    .onConflictDoUpdate({
      target: [s.assistantUsage.scope, s.assistantUsage.day],
      set: { used: sql`${s.assistantUsage.used} + 1` },
      setWhere: sql`${s.assistantUsage.used} < ${limit}`,
    })
    .returning({ used: s.assistantUsage.used });
  return rows.length > 0;
}

async function giveBack(db: Db, scopes: string[], day: string) {
  await db
    .update(s.assistantUsage)
    .set({ used: sql`greatest(${s.assistantUsage.used} - 1, 0)` })
    .where(and(inArray(s.assistantUsage.scope, scopes), eq(s.assistantUsage.day, day)));
}

export async function reserveMessage(db: Db, userId: string, day: string, limits: { user: number; global: number }): Promise<"ok" | "user_limit" | "global_limit"> {
  if (!(await reserve(db, userId, day, limits.user))) return "user_limit";
  if (!(await reserve(db, EVERYONE, day, limits.global))) {
    await giveBack(db, [userId], day);
    return "global_limit";
  }
  return "ok";
}

/** AI explanations have their own daily counts, separate from assistant messages. */
export async function reserveExplanation(db: Db, userId: string, day: string, limits: { user: number; global: number }): Promise<boolean> {
  const mine = `explain:${userId}`;
  if (!(await reserve(db, mine, day, limits.user))) return false;
  if (await reserve(db, "explain:*", day, limits.global)) return true;
  await giveBack(db, [mine], day);
  return false;
}
export const refundExplanation = (db: Db, userId: string, day: string) => giveBack(db, [`explain:${userId}`, "explain:*"], day);

/** Returns a message that got no answer (bad key, provider down). */
export const refundMessage = (db: Db, userId: string, day: string) => giveBack(db, [userId, EVERYONE], day);

export async function remainingMessages(db: Db, userId: string, day: string, limits: { user: number; global: number }): Promise<number> {
  const rows = await db
    .select()
    .from(s.assistantUsage)
    .where(and(inArray(s.assistantUsage.scope, [userId, EVERYONE]), eq(s.assistantUsage.day, day)));
  const used = (scope: string) => rows.find((r) => r.scope === scope)?.used ?? 0;
  return Math.max(0, Math.min(limits.user - used(userId), limits.global - used(EVERYONE)));
}
