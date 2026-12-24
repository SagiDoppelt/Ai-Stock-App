/** Fresh throwaway database with one approved owner account, for access.spec.ts. */
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { hashPassword } from "better-auth/crypto";

const dir = process.env.PGLITE_DIR ?? "";
if (path.basename(dir) !== "stockscope-pglite-e2e-access") throw new Error("Refusing to reset a database that is not the test one.");
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const client = new PGlite(dir);
await migrate(drizzle(client), { migrationsFolder: path.resolve("drizzle") });
await client.query(`insert into "user" (id, name, email, access_status) values ('e2e-owner', 'Owner', 'owner@example.test', 'approved')`);
await client.query(`insert into account (id, account_id, provider_id, user_id, password) values ('e2e-owner-account', 'e2e-owner', 'credential', 'e2e-owner', $1)`, [
  await hashPassword("e2e-password-123"),
]);
await client.close();
