import "server-only";
/**
 * Database client.
 *  - DATABASE_URL set  -> PostgreSQL via postgres.js (Neon, Supabase, Cloud SQL, ...)
 *  - not set (dev only) -> embedded PGlite stored in ~/.stockscope/pglite (see local-dir.ts)
 * Production refuses to start without DATABASE_URL so personal data is never
 * written to an ephemeral local file on a serverless host.
 */
import * as schema from "./schema";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import path from "node:path";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

declare global {
  var __stockscopeDb: Promise<Db> | undefined;
}

async function create(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const postgres = (await import("postgres")).default;
    const client = postgres(url, { max: 5, prepare: false });
    return drizzle(client, { schema }) as unknown as Db;
  }
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_EMBEDDED_DB !== "true") {
    throw new Error("DATABASE_URL is required in production.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const { prepareLocalDbDir } = await import("./local-dir");
  const { mkdirSync } = await import("node:fs");
  const dir = process.env.PGLITE_DIR || prepareLocalDbDir();
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db as unknown as Db;
}

export function getDb(): Promise<Db> {
  if (!globalThis.__stockscopeDb) {
    globalThis.__stockscopeDb = create().catch((e) => {
      globalThis.__stockscopeDb = undefined;
      throw e;
    });
  }
  return globalThis.__stockscopeDb;
}

export { schema };
