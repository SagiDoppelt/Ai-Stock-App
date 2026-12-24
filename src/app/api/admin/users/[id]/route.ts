import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { isAdmin } from "@/lib/access";
import { getDb } from "@/lib/db/client";
import { listAccounts, setAccessStatus } from "@/lib/db/access-repo";
import { apiError } from "@/lib/api";

const schema = z.object({ status: z.enum(["approved", "rejected"]) });

/** Approve, reject or revoke. Admin accounts are managed by environment variables, not here. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/users/[id]">) {
  try {
    const admin = await requireAdmin();
    const { status } = schema.parse(await req.json());
    const { id } = await ctx.params;
    const db = await getDb();
    const target = (await listAccounts(db)).find((a) => a.id === id);
    if (target && isAdmin(target, target.status)) return NextResponse.json({ error: "אי אפשר לשנות את הגישה של מנהל." }, { status: 422 });
    await setAccessStatus(db, id, status, admin.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
