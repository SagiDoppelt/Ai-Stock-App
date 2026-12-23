import "server-only";
/**
 * Changes the assistant can propose. The model never runs these: a proposal is stored,
 * the user sees a confirm card, and `resolveAction` runs it only after they confirm.
 */
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import * as repo from "@/lib/db/repo";
import * as prepo from "@/lib/db/personalization-repo";
import * as arepo from "@/lib/db/assistant-repo";
import { addInterestSchema, symbolSchema, transactionSchema } from "@/lib/validation";

const id = z.string().min(1);
export const actionPayloadSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add_holding"), portfolioId: id.nullable(), symbol: symbolSchema, price: z.number().positive(), quantity: z.number().positive().nullable() }),
  z.object({ kind: z.literal("remove_holding"), portfolioId: id, symbol: symbolSchema, transactionIds: z.array(id).min(1) }),
  z.object({ kind: z.literal("follow_topic"), interest: addInterestSchema }),
  z.object({ kind: z.literal("unfollow_topic"), interestId: id }),
  z.object({ kind: z.literal("add_watchlist"), symbol: symbolSchema }),
  z.object({ kind: z.literal("remove_watchlist"), symbol: symbolSchema, watchlistIds: z.array(id).min(1) }),
]);
export type ActionPayload = z.infer<typeof actionPayloadSchema>;

async function execute(db: Db, userId: string, p: ActionPayload): Promise<void> {
  switch (p.kind) {
    case "add_holding": {
      const tx = transactionSchema.parse({ symbol: p.symbol, price: p.price, quantity: p.quantity });
      const portfolioId = p.portfolioId ?? (await repo.listPortfolios(db, userId))[0]?.id ?? (await repo.createPortfolio(db, userId, "התיק שלי")).id;
      await repo.addTransaction(db, userId, portfolioId, tx);
      return;
    }
    case "remove_holding":
      return repo.removeHolding(db, userId, p.portfolioId, p.symbol, p.transactionIds);
    case "follow_topic":
      return prepo.addInterest(db, userId, p.interest.kind, p.interest.value);
    case "unfollow_topic":
      return prepo.removeInterest(db, userId, p.interestId);
    case "add_watchlist":
      await repo.addToWatchlist(db, userId, p.symbol);
      return;
    case "remove_watchlist":
      for (const listId of p.watchlistIds) await repo.removeFromWatchlist(db, userId, listId, p.symbol);
      return;
  }
}

/** Runs or cancels a pending proposal of this user. Safe to call twice. */
export async function resolveAction(db: Db, userId: string, actionId: string, decision: "confirm" | "cancel"): Promise<arepo.ActionView> {
  const claimed = await arepo.claimAction(db, userId, actionId, decision === "confirm" ? "done" : "cancelled");
  // Not pending any more (or not this user's: getAction then throws NotFoundError).
  if (!claimed) return arepo.getAction(db, userId, actionId);
  if (decision === "cancel") return claimed.view;
  try {
    await execute(db, userId, actionPayloadSchema.parse(claimed.payload));
    return claimed.view;
  } catch (e) {
    const known = e instanceof repo.NotFoundError || e instanceof repo.PortfolioError;
    if (!known) console.error("[assistant] action failed", e);
    const error = known ? e.message : "הפעולה נכשלה. נסו שוב.";
    await arepo.failAction(db, userId, actionId, error);
    return { ...claimed.view, status: "failed", error };
  }
}
