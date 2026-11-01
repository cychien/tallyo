import { getTableColumns, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { expect, test } from "vitest";

import * as auth from "./schema/auth.js";
import * as schema from "./schema/index.js";

/** AGENTS.md: every table has a `scope` column. Better Auth's tables are the framework's, not ours. */
test("every Tallyo table has a scope column", () => {
  const authTables = new Set(Object.values(auth));
  const missing = Object.entries(schema)
    .filter(([, value]) => is(value, PgTable) && !authTables.has(value as never))
    .filter(([, table]) => !("scope" in getTableColumns(table as PgTable)))
    .map(([name]) => name);
  expect(missing).toEqual([]);
});
