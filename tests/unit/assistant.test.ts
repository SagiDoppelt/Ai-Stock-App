/**
 * In-app assistant with the Anthropic client mocked: tool authorization,
 * confirmation before any change, and message limits. No real API calls.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import * as schema from "@/lib/db/schema";
import * as repo from "@/lib/db/repo";
import * as prepo from "@/lib/db/personalization-repo";
import * as arepo from "@/lib/db/assistant-repo";
import type { Db } from "@/lib/db/client";
import { resolveAction } from "@/lib/assistant/actions";
import { buildMessages, MAX_ITERATIONS, type AssistantEvent } from "@/lib/assistant/agent";
import { AssistantLimitError, AssistantUnavailableError, assistantDay, getAssistantState, startTurn } from "@/lib/assistant/service";
import { runTool, toolParams, type ToolContext } from "@/lib/assistant/tools";

let db: Db;

beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle") });
  db = d as unknown as Db;
  globalThis.__stockscopeDb = Promise.resolve(db);
}, 30000);

let n = 0;
let alice = "";
let bob = "";
beforeEach(async () => {
  vi.stubEnv("DATA_MODE", "demo");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("AI_PROVIDER", "anthropic");
  vi.stubEnv("ASSISTANT_DAILY_LIMIT", "30");
  vi.stubEnv("ASSISTANT_GLOBAL_DAILY_LIMIT", "200");
  n++;
  alice = `alice-${n}`;
  bob = `bob-${n}`;
  await db.insert(schema.user).values([alice, bob].map((id) => ({ id, name: id, email: `${id}@test.local` })));
  await db.delete(schema.assistantUsage);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };
type Reply = { stop_reason: string; content: Block[] } | Error;
const say = (text: string): Reply => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const callTool = (name: string, input: unknown, stop_reason = "tool_use"): Reply => ({ stop_reason, content: [{ type: "tool_use", id: `tu_${name}`, name, input }] });

function mockClient(replies: Reply[]) {
  // Copies the messages: the loop keeps appending to the same array.
  const calls: { messages: Anthropic.Beta.BetaMessageParam[]; [k: string]: unknown }[] = [];
  const stream = (params: (typeof calls)[number]) => {
    calls.push(structuredClone(params));
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    let onText: ((t: string) => void) | undefined;
    return {
      on: (_e: string, f: (t: string) => void) => (onText = f),
      finalMessage: async () => {
        if (r instanceof Error) throw r;
        for (const b of r.content) if (b.type === "text") onText?.(b.text);
        return r;
      },
    };
  };
  return { calls, client: { beta: { messages: { stream } } } as unknown as Pick<Anthropic, "beta"> };
}

async function turn(userId: string, message: string, replies: Reply[], conversationId?: string) {
  const { client, calls } = mockClient(replies);
  const text = await new Response(await startTurn(db, userId, { message, conversationId }, { client })).text();
  const events = text.trim().split("\n").map((l) => JSON.parse(l) as AssistantEvent);
  const start = events.find((e) => e.type === "start")!;
  return { events, calls, last: events.at(-1)!, conversationId: start.conversationId, actions: events.flatMap((e) => (e.type === "action" ? [e.action] : [])) };
}

async function context(userId: string): Promise<ToolContext> {
  return { db, userId, conversationId: await arepo.createConversation(db, userId, "t"), messageId: "m", onAction: () => undefined };
}
const run = (ctx: ToolContext, name: string, input: unknown) => runTool({ id: "x", name, input }, ctx);
const holdings = async (userId: string) => (await Promise.all((await repo.listPortfolios(db, userId)).map((p) => repo.listTransactions(db, userId, p.id)))).flat();
const buy = (symbol: string, quantity: number | null = null) => ({ symbol, type: "buy" as const, quantity, price: 100, fee: 0, date: "2024-01-02" });

describe("tools are scoped to the signed-in user", () => {
  it("offers no way for the model to name a user, and uses strict closed schemas", () => {
    for (const t of toolParams()) {
      expect(t.strict).toBe(true);
      const s = t.input_schema as unknown as { properties: object; required: string[]; additionalProperties: boolean };
      expect(s.additionalProperties).toBe(false);
      expect(s.required).toEqual(Object.keys(s.properties));
      expect(JSON.stringify(s)).not.toMatch(/user_?id/i);
    }
  });

  it("reads only the caller's portfolio, even when the input names someone else", async () => {
    const p = await repo.createPortfolio(db, alice, "Main");
    await repo.addTransaction(db, alice, p.id, buy("NVDA", 7));
    expect((await run(await context(alice), "get_portfolio", {})).content).toContain("NVDA");
    const other = await run(await context(bob), "get_portfolio", { userId: alice, user_id: alice });
    expect(JSON.parse(other.content as string).portfolios).toEqual([]);
    expect(await run(await context(bob), "propose_remove_holding", { symbol: "NVDA", portfolio_name: null })).toMatchObject({ is_error: true });
  });

  it("rejects unknown tools and invalid input", async () => {
    const ctx = await context(alice);
    expect(await run(ctx, "delete_everything", {})).toMatchObject({ is_error: true });
    expect(await run(ctx, "propose_add_holding", { symbol: "NVDA", purchase_price_usd: -5, quantity: null, portfolio_name: null })).toMatchObject({ is_error: true });
    expect(await run(ctx, "get_stock_summary", { symbol: "../etc" })).toMatchObject({ is_error: true });
  });

  it("keeps conversations and proposals private", async () => {
    const t = await turn(alice, "עקוב אחרי סייבר", [callTool("propose_follow_topic", { topic: "cybersecurity" }), say("אשרו בכרטיס")]);
    await expect(arepo.getConversation(db, bob, t.conversationId)).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(arepo.deleteConversation(db, bob, t.conversationId)).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(startTurn(db, bob, { message: "hi", conversationId: t.conversationId }, mockClient([say("x")]))).rejects.toBeInstanceOf(repo.NotFoundError);
    await expect(resolveAction(db, bob, t.actions[0].id, "confirm")).rejects.toBeInstanceOf(repo.NotFoundError);
    expect((await arepo.getAction(db, alice, t.actions[0].id)).status).toBe("pending");
  });
});

describe("changes need the user's confirmation", () => {
  it("adds a holding only after confirm, and only once", async () => {
    const t = await turn(alice, "קניתי X-CHIP ב-120", [callTool("propose_add_holding", { symbol: "X-CHIP", purchase_price_usd: 120, quantity: null, portfolio_name: null }), say("אשרו בכרטיס")]);
    expect(t.actions).toHaveLength(1);
    expect(t.actions[0]).toMatchObject({ status: "pending", destructive: false });
    expect(t.actions[0].summary).toContain("120$");
    expect(await holdings(alice)).toHaveLength(0);

    const both = await Promise.all([resolveAction(db, alice, t.actions[0].id, "confirm"), resolveAction(db, alice, t.actions[0].id, "confirm")]);
    expect(both.map((a) => a.status)).toEqual(["done", "done"]);
    expect(await holdings(alice)).toMatchObject([{ symbol: "X-CHIP", price: 120, quantity: null, type: "buy" }]);
  });

  it("changes nothing after cancel, even if confirm follows", async () => {
    const t = await turn(alice, "למעקב", [callTool("propose_add_to_watchlist", { symbol: "X-CHIP" }), say("ok")]);
    expect((await resolveAction(db, alice, t.actions[0].id, "cancel")).status).toBe("cancelled");
    expect((await resolveAction(db, alice, t.actions[0].id, "confirm")).status).toBe("cancelled");
    expect(await repo.listWatchlists(db, alice)).toHaveLength(0);
  });

  it("removes exactly what was shown, and refuses if the portfolio changed", async () => {
    const p = await repo.createPortfolio(db, alice, "Main");
    await repo.addTransaction(db, alice, p.id, buy("NVDA"));
    await repo.addTransaction(db, alice, p.id, buy("AAPL"));
    const propose = async () => (await turn(alice, "תמחק", [callTool("propose_remove_holding", { symbol: "NVDA", portfolio_name: null }), say("ok")])).actions[0];
    const stale = await propose();
    expect(stale.destructive).toBe(true);
    await repo.addTransaction(db, alice, p.id, buy("NVDA"));
    expect((await resolveAction(db, alice, stale.id, "confirm")).status).toBe("failed");
    expect(await holdings(alice)).toHaveLength(3);
    expect((await resolveAction(db, alice, (await propose()).id, "confirm")).status).toBe("done");
    expect((await holdings(alice)).map((h) => h.symbol)).toEqual(["AAPL"]);
  });

  it("follows and unfollows topics, and edits the watchlist", async () => {
    const act = async (name: string, input: unknown) => resolveAction(db, alice, (await turn(alice, "x", [callTool(name, input), say("ok")])).actions[0].id, "confirm");
    await act("propose_follow_topic", { topic: "cybersecurity" });
    expect(await prepo.listInterests(db, alice)).toMatchObject([{ kind: "topic", value: "cybersecurity" }]);
    await act("propose_unfollow_topic", { topic: "cybersecurity" });
    expect(await prepo.listInterests(db, alice)).toHaveLength(0);
    await act("propose_add_to_watchlist", { symbol: "X-CHIP" });
    expect((await repo.listWatchlists(db, alice))[0].items.map((i) => i.symbol)).toEqual(["X-CHIP"]);
    await act("propose_remove_from_watchlist", { symbol: "X-CHIP" });
    expect((await repo.listWatchlists(db, alice))[0].items).toHaveLength(0);
  });

  it("does not run a tool call from a reply that was cut off", async () => {
    const t = await turn(alice, "x", [callTool("propose_add_to_watchlist", { symbol: "X-CHIP" }, "max_tokens")]);
    expect(t.actions).toHaveLength(0);
  });
});

describe("agent loop", () => {
  it("never forces a tool and returns tool results to the model", async () => {
    const t = await turn(alice, "מה המחיר?", [callTool("get_stock_summary", { symbol: "X-CHIP" }), say("הנה")]);
    expect(t.calls).toHaveLength(2);
    // Detailed answers are allowed: the short insight format is only for explanations.
    expect(t.calls[0].max_tokens).toBeGreaterThanOrEqual(4000);
    expect(t.calls[0].output_config).not.toHaveProperty("format");
    expect(t.calls[0]).toMatchObject({ tool_choice: { type: "auto" }, thinking: { type: "adaptive" } });
    expect(t.calls[1].messages.at(-1)).toMatchObject({ role: "user", content: [{ type: "tool_result", is_error: false }] });
    expect(t.last).toMatchObject({ type: "done", text: "הנה" });
    expect((await arepo.getConversation(db, alice, t.conversationId)).messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("leaves working notes out of the answer", async () => {
    const t = await turn(alice, "x", [{ stop_reason: "tool_use", content: [{ type: "text", text: "Need data." }, { type: "tool_use", id: "a", name: "get_interests", input: {} }] }, say("תשובה")]);
    expect(t.last).toMatchObject({ type: "done", text: "תשובה" });
  });

  it("stops after the maximum number of steps", async () => {
    const t = await turn(alice, "x", [callTool("get_interests", {})]);
    expect(t.calls).toHaveLength(MAX_ITERATIONS);
    expect(t.last.type).toBe("error");
  });

  it("reports a refusal instead of an answer", async () => {
    const t = await turn(alice, "x", [{ stop_reason: "refusal", content: [{ type: "text", text: "partial" }] }]);
    expect(t.last).toMatchObject({ type: "error" });
    expect(JSON.stringify(t.last)).not.toContain("partial");
  });

  it("tells the model what happened to earlier proposals", () => {
    const messages = [
      { id: "1", role: "user" as const, text: "a" },
      { id: "2", role: "assistant" as const, text: "" },
    ];
    const action = { id: "z", messageId: "2", summary: "להוסיף NVDA", destructive: false, status: "cancelled" as const, error: null };
    const out = buildMessages({ messages, actions: [action] }, "b");
    expect(out.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(out[2].content).toContain("להוסיף NVDA: בוטל");
  });
});

describe("limits", () => {
  it("enforces the daily limit per user", async () => {
    vi.stubEnv("ASSISTANT_DAILY_LIMIT", "2");
    expect((await turn(alice, "1", [say("a")])).last).toMatchObject({ type: "done", remaining: 1 });
    expect((await turn(alice, "2", [say("a")])).last).toMatchObject({ type: "done", remaining: 0 });
    await expect(startTurn(db, alice, { message: "3" }, mockClient([say("a")]))).rejects.toBeInstanceOf(AssistantLimitError);
    expect((await turn(bob, "1", [say("a")])).last.type).toBe("done");
  });

  it("enforces the limit for all users together without charging the refused user", async () => {
    vi.stubEnv("ASSISTANT_GLOBAL_DAILY_LIMIT", "1");
    await turn(alice, "1", [say("a")]);
    await expect(startTurn(db, bob, { message: "1" }, mockClient([say("a")]))).rejects.toBeInstanceOf(AssistantLimitError);
    vi.stubEnv("ASSISTANT_GLOBAL_DAILY_LIMIT", "200");
    expect((await getAssistantState(db, bob)).remaining).toBe(30);
  });

  it("gives the message back when the key is rejected, without naming the key", async () => {
    const bad = Anthropic.APIError.generate(401, { type: "error", error: { type: "authentication_error", message: "secret detail" } }, undefined, new Headers());
    const t = await turn(alice, "1", [bad]);
    expect(t.last).toMatchObject({ type: "error", remaining: 30 });
    expect(JSON.stringify(t.last)).toContain("בעל האתר צריך לטפל");
    expect(JSON.stringify(t.last)).not.toContain("ANTHROPIC_API_KEY");
    expect(JSON.stringify(t.last)).not.toContain("secret detail");
  });

  it("is off without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect((await getAssistantState(db, alice)).enabled).toBe(false);
    await expect(startTurn(db, alice, { message: "x" })).rejects.toBeInstanceOf(AssistantUnavailableError);
  });

  it("resets at midnight in Israel", () => {
    expect(assistantDay(new Date("2026-12-23T21:59:00Z"))).toBe("2026-12-23");
    expect(assistantDay(new Date("2026-12-23T22:01:00Z"))).toBe("2026-12-24");
  });
});
