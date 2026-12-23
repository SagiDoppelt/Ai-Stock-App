/** Sign-up and sign-in restrictions, through the real Better Auth handler and an in-memory database. */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import * as schema from "@/lib/db/schema";
import * as arepo from "@/lib/db/assistant-repo";
import type { Db } from "@/lib/db/client";
import { createAuth } from "@/lib/auth";
import { migrationDatabaseUrl } from "@/lib/db/url";
import { maySignUp, mayUseApp } from "@/lib/access";

vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ set: () => undefined }) }));

let db: Db;
beforeAll(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle") });
  db = d as unknown as Db;
}, 30000);
afterEach(() => vi.unstubAllEnvs());

async function call(route: "sign-up" | "sign-in", email: string) {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  const auth = await createAuth(db);
  const res = await auth.handler(
    new Request(`http://localhost:3000/api/auth/${route}/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email, password: "a-long-password", name: "x" }),
    }),
  );
  return { status: res.status, code: ((await res.json()) as { code?: string }).code };
}

describe("restricted access", () => {
  it("lets only listed emails sign up and sign in, ignoring case and spaces", async () => {
    vi.stubEnv("ALLOWED_EMAILS", " Owner@Example.test , second@example.test");
    expect((await call("sign-up", "OWNER@example.test")).status).toBe(200);
    expect((await call("sign-in", "owner@example.test")).status).toBe(200);
    expect(await call("sign-up", "stranger@example.test")).toEqual({ status: 403, code: "SIGNUP_CLOSED" });
    expect((await db.select().from(schema.user)).map((u) => u.email)).toEqual(["owner@example.test"]);
  });

  it("blocks an existing account that is no longer listed", async () => {
    vi.stubEnv("ALLOWED_EMAILS", "second@example.test");
    expect(await call("sign-in", "owner@example.test")).toEqual({ status: 403, code: "EMAIL_NOT_ALLOWED" });
  });

  it("ALLOW_SIGNUP=false stops new accounts but not existing ones", async () => {
    vi.stubEnv("ALLOW_SIGNUP", "false");
    vi.stubEnv("ALLOWED_EMAILS", "owner@example.test,second@example.test");
    expect((await call("sign-up", "second@example.test")).code).toBe("SIGNUP_CLOSED");
    expect((await call("sign-in", "owner@example.test")).status).toBe(200);
  });

  it("is closed by default in production and open in development", () => {
    expect(maySignUp("a@b.test")).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(maySignUp("a@b.test")).toBe(false);
    expect(mayUseApp("a@b.test")).toBe(true);
    vi.stubEnv("ALLOW_SIGNUP", "true");
    expect(maySignUp("a@b.test")).toBe(true);
  });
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
