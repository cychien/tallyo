import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

/**
 * Module boundaries, enforced: code outside a module may import only its public entries. An agent
 * that takes the shortest path to `analytics/compile/sql.ts` fails here instead of growing a
 * second way to build SQL. Specs and their helpers in `test/` are exempt; they test internals on purpose.
 */
const MODULES: Readonly<Record<string, readonly string[]>> = {
  analytics: ["index.ts"],
  billing: ["index.ts"],
  edge: ["index.ts"],
  tenancy: ["index.ts"],
  // The browser script imports these leaves directly so no zod reaches the bundle.
  ingest: ["index.ts", "email.ts", "session.ts", "vocabulary.ts", "wire.ts"],
};

const ROOT = dirname(fileURLToPath(import.meta.url));
const SKIP = new Set(["node_modules", ".parlor", ".git", "parlor-additions", "migrations", "test", ".local", ".claude", ".agents"]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".spec.ts") ? [path] : [];
  });
}

const IMPORT = /(?:import|export)[^"']*?from\s+["'](\.[^"']+)["']/g;

test("modules are imported only through their public entries", () => {
  const violations: string[] = [];
  for (const file of sources(ROOT)) {
    const from = relative(ROOT, file);
    const fromModule = from.split("/")[0];
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const target = relative(ROOT, resolve(dirname(file), specifier!)).replace(/\.js$/, ".ts");
      const [module, ...rest] = target.split("/");
      const entries = MODULES[module!];
      if (!entries || module === fromModule) continue;
      if (!entries.includes(rest.join("/"))) violations.push(`${from} -> ${target}`);
    }
  }
  expect(violations).toEqual([]);
});

/**
 * The cut-over rule (AT12): until every month has moved, an event is in `events` or `events_v2`, so a
 * reader that names `events` alone silently stops seeing new rows. Every read of the old table goes
 * through the rule: the views of migrations 0011 and 0012 (both tables, `events_migration` decides),
 * or one of the readers below, which read both. A new reader fails here.
 */
const OLD_TABLE_READERS: Readonly<Record<string, string>> = {
  "workers/pipeline/consumer.ts": "the exactly-once lookup reads both tables",
  "scripts/bench.ts": "seeds the old table, as production history before the move",
  "workers/pipeline/backfill.ts": "the history move reads the old table month by month",
};

test("no code or later migration reads the old events table outside the cut-over rule", () => {
  const OLD_TABLE = /\b(?:FROM|JOIN)\s+events\b(?![_\w])/;
  const files = [
    ...sources(ROOT),
    ...readdirSync(join(ROOT, "test")).filter((name) => name.endsWith(".ts")).map((name) => join(ROOT, "test", name)),
    ...readdirSync(join(ROOT, "clickhouse/migrations"))
      .filter((name) => name.endsWith(".sql") && name > "0013")
      .map((name) => join(ROOT, "clickhouse/migrations", name)),
  ];
  const readers = files.map((file) => relative(ROOT, file)).filter((file) => OLD_TABLE.test(readFileSync(join(ROOT, file), "utf8")));
  expect(readers.filter((file) => !(file in OLD_TABLE_READERS))).toEqual([]);
});
