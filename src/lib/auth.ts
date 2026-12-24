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
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getDb, schema, type Db } from "@/lib/db/client";
import { ACCESS_ERRORS, approvalRequired, approvedOnSignup, isAdmin, signupOpen, type AccessStatus } from "@/lib/access";
import { getAccessStatus, setAccessStatus } from "@/lib/db/access-repo";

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
        if (ctx.path === "/sign-up/email" && !signupOpen()) throw deny("SIGNUP_CLOSED");
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Second check, for any other way an account could be created.
          before: async () => {
            if (!signupOpen()) throw deny("SIGNUP_CLOSED");
          },
          // Accounts start as "pending" (database default).
          after: async (user) => {
            if (approvedOnSignup(user.email)) await setAccessStatus(db, user.id, "approved", null);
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

export interface Access {
  user: SessionUser;
  status: AccessStatus;
  admin: boolean;
  /** May use the app: approved, or approval is not required here. */
  allowed: boolean;
}

/** The account behind a request and what it may do. Null when nobody is signed in. */
export async function accessFor(requestHeaders: Headers): Promise<Access | null> {
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: requestHeaders });
  if (!s?.user) return null;
  const user = { id: s.user.id, email: s.user.email, name: s.user.name };
  // Read on every request, so revoking access takes effect at once.
  const status = await getAccessStatus(await getDb(), user.id);
  const admin = isAdmin(user, status);
  return { user, status, admin, allowed: admin || status === "approved" || !approvalRequired() };
}

/** Once per page render, however many components ask. */
export const getAccess = cache(async (): Promise<Access | null> => accessFor(await headers()));

/** Current user who may use the app, or null. Never throws for "not signed in". */
export async function getSessionUser(): Promise<SessionUser | null> {
  const a = await getAccess();
  return a?.allowed ? a.user : null;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("נדרשת התחברות.");
  }
}

export class ForbiddenError extends Error {
  constructor(message = "החשבון ממתין לאישור של בעל האתר.") {
    super(message);
  }
}

/** For API routes that act for a user. */
export async function requireUser(): Promise<SessionUser> {
  const a = await getAccess();
  if (!a) throw new UnauthorizedError();
  if (!a.allowed) throw new ForbiddenError(a.status === "rejected" ? "אין לחשבון הזה גישה לאתר." : undefined);
  return a.user;
}

/** For API routes with general market data: open in development, approved users only in production. */
export async function requireAccess(): Promise<void> {
  await connection();
  if (approvalRequired()) await requireUser();
}

export async function requireAdmin(): Promise<SessionUser> {
  const a = await getAccess();
  if (!a) throw new UnauthorizedError();
  if (!a.admin) throw new ForbiddenError("הפעולה מותרת רק לבעל האתר.");
  return a.user;
}

/** Data connections and quotas: admins only, or anyone on a development machine. Hidden when unsure. */
export async function seesSystemStatus(): Promise<boolean> {
  if (!approvalRequired()) return true;
  return (await getAccess().catch(() => null))?.admin ?? false;
}

/**
 * First line of every component that loads page data. src/proxy.ts already redirects visitors
 * without access; this keeps the data closed even if a request gets past it.
 */
export async function requirePageAccess(): Promise<void> {
  await connection();
  if (!approvalRequired()) return;
  const a = await getAccess();
  if (!a) redirect("/sign-in");
  if (!a.allowed) redirect("/access");
}
