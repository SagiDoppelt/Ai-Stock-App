/** Account approval, admins and sign-up restrictions, through the real Better Auth handler and an in-memory database. */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import * as schema from "@/lib/db/schema";
import * as arepo from "@/lib/db/assistant-repo";
import type { Db } from "@/lib/db/client";
import { createAuth } from "@/lib/auth";
import { migrationDatabaseUrl } from "@/lib/db/url";
import * as access from "@/lib/db/access-repo";
import { approvalRequired, isAdmin } from "@/lib/access";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ set: () => undefined }) }));

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle") });
  db = d as unknown as Db;
}, 30000);
afterEach(() => vi.unstubAllEnvs());

const post = (auth: Awaited<ReturnType<typeof createAuth>>, route: string, body: object, cookie = "") =>
  auth.handler(
    new Request(`http://localhost:3000/api/auth/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", cookie },
      body: JSON.stringify(body),
    }),
  );

async function call(route: "sign-up" | "sign-in", email: string) {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  const res = await post(await createAuth(db), `${route}/email`, { email, password: "a-long-password", name: "x" });
  const body = (await res.json()) as { code?: string; user?: { id: string } };
  return { status: res.status, code: body.code, id: body.user?.id ?? "", cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] };
}
const statusOf = (id: string) => access.getAccessStatus(db, id);

describe("account approval", () => {
  it("starts new accounts as pending and approves listed emails, ignoring case and spaces", async () => {
    vi.stubEnv("ALLOWED_EMAILS", " Tester@Example.test , second@example.test");
    const stranger = await call("sign-up", "stranger@example.test");
    const tester = await call("sign-up", "TESTER@example.test");
    expect([stranger.status, await statusOf(stranger.id)]).toEqual([200, "pending"]);
    expect([tester.status, await statusOf(tester.id)]).toEqual([200, "approved"]);
    expect(await access.countPending(db)).toBe(1);
  });

  it("never makes a new account with an owner's address an admin, even when it is on the approved list", async () => {
    vi.stubEnv("OWNER_EMAILS", "owner@example.test");
    vi.stubEnv("ALLOWED_EMAILS", "owner@example.test");
    const first = await call("sign-up", "Owner@example.test");
    expect(await statusOf(first.id)).toBe("pending");
    expect(isAdmin({ id: first.id, email: "owner@example.test" }, await statusOf(first.id))).toBe(false);
    // Once that account is approved, nobody else can register with the address.
    await access.setAccessStatus(db, first.id, "approved", null);
    expect(isAdmin({ id: first.id, email: "owner@example.test" }, "approved")).toBe(true);
    const again = await call("sign-up", "OWNER@example.test");
    expect(again.status).toBe(422);
    expect(again.code).toMatch(/^USER_ALREADY_EXISTS/);
  });

  it("does not let users change their own status or email through the auth API", async () => {
    const u = await call("sign-up", "sneaky@example.test");
    const auth = await createAuth(db);
    await post(auth, "update-user", { name: "y", accessStatus: "approved", access_status: "approved" }, u.cookie);
    await post(auth, "change-email", { newEmail: "free@example.test" }, u.cookie);
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, u.id));
    expect([row.accessStatus, row.email]).toEqual(["pending", "sneaky@example.test"]);
    const signUp = await post(auth, "sign-up/email", { email: "sneaky2@example.test", password: "a-long-password", name: "x", accessStatus: "approved" });
    if (signUp.ok) expect(await statusOf(((await signUp.json()) as { user: { id: string } }).user.id)).toBe("pending");
  });

  it("recognises admins by account id, and nobody when nothing is set", () => {
    const u = { id: "u1", email: "a@b.test" };
    expect(isAdmin(u, "approved")).toBe(false);
    vi.stubEnv("ADMIN_USER_IDS", "u0, u1");
    expect(isAdmin(u, "pending")).toBe(true);
    expect(isAdmin({ ...u, id: "u2" }, "approved")).toBe(false);
  });

  it("recognises the owner however the address was pasted into the settings", () => {
    const u = { id: "u1", email: "owner@example.test" };
    const pasted = [
      " Owner@Example.test ",
      '"owner@example.test"',
      "\u201cowner@example.test\u201d",
      "first@example.test;owner@example.test",
      "first@example.test owner@example.test",
      "first@example.test\nowner@example.test",
      // Invisible direction marks come along when copying from Hebrew text.
      "\u200eowner@example.test\u200f",
      "\u2068owner@example.test\u2069",
      "OWNER_EMAILS=owner@example.test",
      "Owner <owner@example.test>",
      "owner@example.test.",
    ];
    const missed = pasted.filter((v) => {
      vi.stubEnv("OWNER_EMAILS", v);
      return !isAdmin(u, "approved") || isAdmin(u, "pending");
    });
    expect(missed).toEqual([]);
    vi.stubEnv("OWNER_EMAILS", "xowner@example.test, owner@example.test.evil.test");
    expect(isAdmin(u, "approved")).toBe(false);
  });

  it("ALLOW_SIGNUP=false stops new accounts but not existing ones", async () => {
    vi.stubEnv("ALLOW_SIGNUP", "false");
    expect(await call("sign-up", "second@example.test")).toMatchObject({ status: 403, code: "SIGNUP_CLOSED" });
    expect((await call("sign-in", "stranger@example.test")).status).toBe(200);
  });

  it("requires approval in production unless it is switched off", () => {
    expect(approvalRequired()).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(approvalRequired()).toBe(true);
    vi.stubEnv("REQUIRE_APPROVAL", "anything");
    expect(approvalRequired()).toBe(true);
    vi.stubEnv("REQUIRE_APPROVAL", "false");
    expect(approvalRequired()).toBe(false);
  });

  it("keeps accounts from before this feature approved", async () => {
    const client = new PGlite();
    const dir = path.resolve(import.meta.dirname, "../../drizzle");
    const run = async (from: number, to: number) => {
      for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort().slice(from, to)) await client.exec(readFileSync(path.join(dir, f), "utf8"));
    };
    await run(0, 5);
    await client.exec(`insert into "user" (id, name, email) values ('old', 'x', 'old@example.test')`);
    await run(5, 6);
    await client.exec(`insert into "user" (id, name, email) values ('new', 'x', 'new@example.test')`);
    const { rows } = await client.query(`select id, access_status from "user" order by id desc`);
    expect(rows).toEqual([{ id: "old", access_status: "approved" }, { id: "new", access_status: "pending" }]);
  }, 30000);
});

describe("daily limit for AI explanations", () => {
  it("counts per user and for everyone, apart from assistant messages", async () => {
    const day = "2026-12-23";
    const limits = { user: 2, global: 3 };
    const ask = (u: string) => arepo.reserveExplanation(db, u, day, limits);
    expect([await ask("a"), await ask("a"), await ask("a")]).toEqual([true, true, false]);
    expect([await ask("b"), await ask("b")]).toEqual([true, false]);
    await arepo.refundExplanation(db, "a", day);
    expect(await ask("b")).toBe(true);
    expect(await arepo.remainingMessages(db, "a", day, { user: 30, global: 100 })).toBe(30);
  });
});

describe("Neon connection strings", () => {
  const url = "postgresql://u:p%40ss@ep-x-pooler.c-2.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";
  it("migrate over the direct host", () => {
    expect(migrationDatabaseUrl(url)).toBe("postgresql://u:p%40ss@ep-x.c-2.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require");
    expect(migrationDatabaseUrl("postgresql://u:p@db-pooler.example.com/x")).toContain("db-pooler.example.com");
  });
});

describe("server-side guards behind the central check", () => {
  const root = path.resolve(import.meta.dirname, "../../src/app");
  const files = (name: string) => readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => path.basename(f) === name).map((f) => f.replaceAll("\\", "/"));

  it("every API handler checks the user itself", () => {
    const open: string[] = [];
    for (const f of files("route.ts").filter((x) => !/^api\/(auth|cron|health)\//.test(x))) {
      const handlers = readFileSync(path.join(root, f), "utf8").split(/export async function /).slice(1);
      expect(handlers.length, f).toBeGreaterThan(0);
      for (const h of handlers) if (!/await require(User|Access|Admin)\(\)/.test(h)) open.push(`${f} ${h.slice(0, 6)}`);
    }
    expect(open).toEqual([]);
  });

  it("every page that loads data checks access itself", () => {
    // Welcome, sign-in and the waiting page are open; the assistant page has no data of its own.
    const exempt = ["page.tsx", "sign-in/page.tsx", "access/page.tsx", "assistant/page.tsx"];
    const open = files("page.tsx").filter((f) => !exempt.includes(f) && !/await requirePageAccess\(\)/.test(readFileSync(path.join(root, f), "utf8")));
    expect(open).toEqual([]);
  });
});

describe("texts users see", () => {
  it("do not name keys, plans or setup files", () => {
    const src = path.resolve(import.meta.dirname, "../../src");
    const hits: string[] = [];
    for (const f of readdirSync(src, { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x))) {
      // Owner-only section, checked in access.spec.ts.
      if (path.basename(f) === "connections.tsx") continue;
      const code = readFileSync(path.join(src, f), "utf8").replace(/\/\*[\s\S]*?\*\/|(?<=\s)\/\/.*$/gm, "");
      for (const line of code.split("\n")) if (/[א-ת]/.test(line) && /_API_KEY|CRON_SECRET|\.env|מפתח (API|AI|Finnhub|FMP)|מפתח ה-API|לספק AI|המכסה היומית של FMP|התוכנית (הנוכחית|שלך)/.test(line)) hits.push(`${f}: ${line.trim().slice(0, 100)}`);
    }
    expect(hits).toEqual([]);
  });
});
