/**
 * Location of the embedded development database (PGlite).
 *
 * It lives in the user's home folder, not in the project: sync tools such as
 * OneDrive mark project folders read-only on Windows, and PGlite then fails to
 * start ("PGlite failed to initialize properly").
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const defaultLocalDbDir = () => path.join(os.homedir(), ".stockscope", "pglite");
export const legacyLocalDbDir = () => path.join(/* turbopackIgnore: true */ process.cwd(), ".data", "pglite");

/** Copies contents only, so the read-only flag on source folders is not carried over. */
function copyTree(from: string, to: string) {
  mkdirSync(/* turbopackIgnore: true */ to, { recursive: true });
  for (const e of readdirSync(/* turbopackIgnore: true */ from, { withFileTypes: true })) {
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) copyTree(src, dst);
    else copyFileSync(/* turbopackIgnore: true */ src, /* turbopackIgnore: true */ dst);
  }
}

/**
 * Ensures `target` exists. The first time, copies an existing database from
 * `legacy`. The legacy folder is never changed or deleted.
 */
export function prepareLocalDbDir(target = defaultLocalDbDir(), legacy = legacyLocalDbDir()): string {
  if (existsSync(/* turbopackIgnore: true */ target)) return target;
  mkdirSync(/* turbopackIgnore: true */ path.dirname(target), { recursive: true });
  if (existsSync(/* turbopackIgnore: true */ path.join(legacy, "PG_VERSION"))) {
    // Copy beside the target and rename, so an interrupted copy is never used as the database.
    const partial = `${target}.partial-${process.pid}-${Date.now()}`;
    copyTree(legacy, partial);
    renameSync(/* turbopackIgnore: true */ partial, /* turbopackIgnore: true */ target);
  } else {
    mkdirSync(/* turbopackIgnore: true */ target, { recursive: true });
  }
  return target;
}
