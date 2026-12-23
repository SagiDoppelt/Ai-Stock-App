import "server-only";
/**
 * Authentication (Better Auth, email + password, sessions stored in Postgres).
 * Created lazily because the database client is async.
 */
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { getDb, schema, type Db } from "@/lib/db/client";
import { ACCESS_ERRORS, maySignUp, mayUseApp } from "@/lib/access";

function authSecret(): string {
  const s = process.env.BETTER_AUTH_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("BETTER_AUTH_SECRET (32+ chars) is required in production.");
  // Development-only fallback so `npm run dev` works out of the box.
  return "dev-only-insecure-secret-change-me-0123456789abcdef";
}

/** On Vercel the production address is known, so BETTER_AUTH_URL is needed only for a custom domain. */
function siteUrl(): string | undefined {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  const { VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL: host } = process.env;
  return VERCEL_ENV === "production" && host ? `https://${host}` : undefined;
}

const deny = (code: keyof typeof ACCESS_ERRORS) => new APIError("FORBIDDEN", { code, message: ACCESS_ERRORS[code] });

export async function createAuth(db: Db) {
  return betterAuth({
    secret: authSecret(),
    baseURL: siteUrl(),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8, autoSignIn: true },
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const email = typeof ctx.body?.email === "string" ? ctx.body.email : "";
        if (ctx.path === "/sign-up/email" && !maySignUp(email)) throw deny("SIGNUP_CLOSED");
        if (ctx.path === "/sign-in/email" && !mayUseApp(email)) throw deny("EMAIL_NOT_ALLOWED");
      }),
    },
    // Second check, for any other way an account could be created.
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (!maySignUp(user.email)) throw deny("SIGNUP_CLOSED");
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = Awaited<ReturnType<typeof createAuth>>;

declare global {
  var __stockscopeAuth: Promise<Auth> | undefined;
}

export function getAuth(): Promise<Auth> {
  if (!globalThis.__stockscopeAuth) {
    globalThis.__stockscopeAuth = getDb().then(createAuth).catch((e) => {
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
  // An address removed from ALLOWED_EMAILS loses access at once, even with a valid session.
  if (!s?.user || !mayUseApp(s.user.email)) return null;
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
