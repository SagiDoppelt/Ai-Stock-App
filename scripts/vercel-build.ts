/**
 * Build command on Vercel. A Production deployment first applies the database
 * migrations (safe to repeat: applied ones are skipped), then builds. If a migration
 * fails the build stops, so the previous version stays online. Preview deployments
 * never touch the database.
 */
import { spawnSync } from "node:child_process";

function run(command: string) {
  const { status } = spawnSync(command, { stdio: "inherit", shell: true });
  if (status !== 0) process.exit(status ?? 1);
}

if (process.env.VERCEL_ENV === "production") {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is missing. Add it in Vercel: Project > Settings > Environment Variables, then redeploy.");
    process.exit(1);
  }
  run("npm run db:migrate");
} else {
  console.log("Not a production deployment: database migrations skipped.");
}
run("npx next build");
