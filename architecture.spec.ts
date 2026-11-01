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
const SKIP = new Set(["node_modules", ".parlor", ".git", "parlor-additions", "migrations", "test", ".local"]);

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
