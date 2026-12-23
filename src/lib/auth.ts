import "server-only";
/**
 * Authentication (Better Auth, email + password, sessions stored in Postgres).
 * Created lazily because the database client is async.
 */
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { getDb, schema } from "@/lib/db/client";

function authSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_SECRET (32+ chars) is required in production.");
  // Development-only fallback so `npm run dev` works out of the box.
  return "dev-only-insecure-secret-change-me-0123456789abcdef";
}

async function createAuth() {
  const db = await getDb();
  return betterAuth({
    secret: authSecret(),
    baseURL: process.env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    plugins: [nextCookies()],
  });
}

export type Auth = Awaited<ReturnType<typeof createAuth>>;

declare global {
  var __stockscopeAuth: Promise<Auth> | undefined;
}

export function getAuth(): Promise<Auth> {
  if (!globalThis.__stockscopeAuth) {
    globalThis.__stockscopeAuth = createAuth().catch((e) => {
      globalThis.__stockscopeAuth = undefined;
      throw e;
    });
  }
  return globalThis.__stockscopeAuth;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

/** Current signed-in user, or null. Never throws for "not signed in". */
export async function getSessionUser(): Promise<SessionUser | null> {
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s?.user) return null;
  return { id: s.user.id, email: s.user.email, name: s.user.name };
}

export class UnauthorizedError extends Error {
  constructor() {
    super("נדרשת התחברות.");
  }
}

export async function requireUser(): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u) throw new UnauthorizedError();
  return u;
}
