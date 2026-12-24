import "server-only";
/** Approval status of accounts. Better Auth does not know these columns, so its API cannot change them. */
import { count, desc, eq } from "drizzle-orm";
import type { Db } from "./client";
import { user } from "./schema";
import { NotFoundError } from "./repo";
import type { AccessStatus } from "@/lib/access";

export async function getAccessStatus(db: Db, userId: string): Promise<AccessStatus> {
  const [row] = await db.select({ status: user.accessStatus }).from(user).where(eq(user.id, userId));
  return row?.status ?? "pending";
}

export async function listAccounts(db: Db) {
  return db
    .select({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt, status: user.accessStatus, decidedAt: user.accessDecidedAt })
    .from(user)
    .orderBy(desc(user.createdAt));
}

export async function countPending(db: Db): Promise<number> {
  const [row] = await db.select({ n: count() }).from(user).where(eq(user.accessStatus, "pending"));
  return row?.n ?? 0;
}

/** `by` is the admin's user id, or null when the account was approved automatically. */
export async function setAccessStatus(db: Db, userId: string, status: "approved" | "rejected", by: string | null): Promise<void> {
  const rows = await db
    .update(user)
    .set({ accessStatus: status, accessDecidedAt: new Date(), accessDecidedBy: by })
    .where(eq(user.id, userId))
    .returning({ id: user.id });
  if (!rows.length) throw new NotFoundError("המשתמש");
}
