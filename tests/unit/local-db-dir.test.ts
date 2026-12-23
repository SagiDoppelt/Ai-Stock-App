import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { prepareLocalDbDir } from "@/lib/db/local-dir";

function setup() {
  const root = mkdtempSync(path.join(os.tmpdir(), "stockscope-dir-"));
  return { legacy: path.join(root, "project", "pglite"), target: path.join(root, "home", "pglite") };
}

describe("local database folder", () => {
  it("copies an existing database, drops read-only folder flags and keeps the original", () => {
    const { legacy, target } = setup();
    mkdirSync(path.join(legacy, "base"), { recursive: true });
    writeFileSync(path.join(legacy, "PG_VERSION"), "19");
    writeFileSync(path.join(legacy, "base", "1"), "data");
    chmodSync(path.join(legacy, "base"), 0o555);

    expect(prepareLocalDbDir(target, legacy)).toBe(target);
    expect(readFileSync(path.join(target, "base", "1"), "utf8")).toBe("data");
    expect(statSync(path.join(target, "base")).mode & 0o200).toBe(0o200);
    expect(existsSync(path.join(legacy, "base", "1"))).toBe(true);
    chmodSync(path.join(legacy, "base"), 0o755);
  });

  it("never overwrites a database that already exists", () => {
    const { legacy, target } = setup();
    mkdirSync(legacy, { recursive: true });
    writeFileSync(path.join(legacy, "PG_VERSION"), "old");
    mkdirSync(target, { recursive: true });
    writeFileSync(path.join(target, "PG_VERSION"), "current");
    prepareLocalDbDir(target, legacy);
    expect(readFileSync(path.join(target, "PG_VERSION"), "utf8")).toBe("current");
  });

  it("creates an empty folder when there is nothing to copy", () => {
    const { legacy, target } = setup();
    prepareLocalDbDir(target, legacy);
    expect(readdirSync(target)).toEqual([]);
  });
});
