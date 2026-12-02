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
  avatars: ["index.ts"],
  // The website prices its plan cards from the plan config alone, without the billing runtime.
  billing: ["index.ts", "plans.ts"],
  // The browser and the pipeline take the constants and the traffic alone; setup needs the app's database.
  demo: ["identity.ts", "traffic.ts", "setup.ts"],
  edge: ["index.ts"],
  // The app builds UTM URLs live with the same rules the server stores them by.
  links: ["index.ts", "utm.ts"],
  notifications: ["index.ts"],
  "search-console": ["index.ts"],
  tenancy: ["index.ts"],
  // The browser script imports these leaves directly so no zod reaches the bundle.
  ingest: ["index.ts", "email.ts", "session.ts", "source-names.ts", "visitor-ref.ts", "vocabulary.ts", "wire.ts"],
  revenue: ["index.ts"],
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

const OLD_TABLE_READERS: Readonly<Record<string, string>> = {
  "workers/pipeline/consumer.ts": "the exactly-once lookup reads both tables",
  "scripts/bench.ts": "seeds the old table, as production history before the move",
  "workers/pipeline/backfill.ts": "the history move reads the old table month by month",
  "workers/pipeline/calendar.ts": "a site's rollups are built only once none of its rows is left there",
  "workers/pipeline/conversions.ts": "a site's conversion rollups are built only once none of its rows is left there",
  "clickhouse/migrations/0017_conversion_rollups.sql": "order_index holds every stored order row, in either table",
  "clickhouse/migrations/0019_tracking_links.sql": "adds the link to the old table's materialized views and to site_events, which still read it",
  "clickhouse/migrations/0020_bounce.sql": "adds the continued flag to the old table's session_hours view and copies it for the rows still there",
  "clickhouse/migrations/0021_client.sql": "adds the browser, OS and device to the old table's materialized views and to site_events, which still read it",
  "clickhouse/migrations/0024_event_extents.sql": "an event name's first arrival may be a row still in the old table, as site_extents' is",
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
