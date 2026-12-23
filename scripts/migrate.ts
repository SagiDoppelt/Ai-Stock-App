/**
 * Applies the SQL migrations in ./drizzle to the database in DATABASE_URL.
 * Run once per release, before (or as part of) deploying:  npm run db:migrate
 * Local development without DATABASE_URL migrates the embedded PGlite automatically.
 */
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { migrationDatabaseUrl } from "../src/lib/db/url";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Nothing to migrate (local dev uses embedded PGlite).");
    process.exit(1);
  }
  const client = postgres(migrationDatabaseUrl(url), { max: 1, prepare: false });
  try {
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    console.log("Migrations applied.");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error("Migration failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
