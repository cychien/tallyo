import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { createClickHouseHttp } from "./http.js";
import { migrate } from "./migrate.js";

/**
 * `pnpm ch:migrate`: creates the database, applies `clickhouse/migrations`, then creates or updates
 * the role users with the passwords in the environment (Terraform's outputs in CI, `.dev.vars` locally).
 *
 *   CLICKHOUSE_URL, CLICKHOUSE_OWNER_USER (default tallyo_owner), CLICKHOUSE_OWNER_PASSWORD,
 *   CLICKHOUSE_DATABASE (default tallyo), CLICKHOUSE_{PIPELINE,ANALYTICS,CONTROL}_PASSWORD,
 *   CLICKHOUSE_ANALYTICS_MAX_MEMORY (bytes per dashboard query, sized to the host; default leaves 0004's),
 *   CLICKHOUSE_ANALYTICS_MAX_THREADS (threads per dashboard query, the host's physical cores; default leaves 0005's)
 */
const ROLES = ["pipeline", "analytics", "control"] as const;

const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Set ${name}`);
  return value;
};

const url = env("CLICKHOUSE_URL");
const database = env("CLICKHOUSE_DATABASE", "tallyo");
const owner = createClickHouseHttp({
  url,
  user: env("CLICKHOUSE_OWNER_USER", "tallyo_owner"),
  password: env("CLICKHOUSE_OWNER_PASSWORD", ""),
});
await owner.command(`CREATE DATABASE IF NOT EXISTS ${database}`);
const dir = join(import.meta.dirname, "migrations");
const files = readdirSync(dir)
  .filter((file) => file.endsWith(".sql"))
  .map((file) => ({ id: file.replace(/\.sql$/, ""), sql: readFileSync(join(dir, file), "utf8") }));
const inDatabase = {
  select: <Row>(text: string, params: ReadonlyMap<string, string>) => owner.select<Row>(text, params, { settings: { database } }),
  insert: <Row>(table: string, rows: readonly Row[]) => owner.insert(table, rows, { settings: { database } }),
  command: (text: string) => owner.command(text, { settings: { database } }),
};
const { applied } = await migrate(inDatabase, files, database);
console.log(applied.length > 0 ? `applied ${applied.join(", ")}` : "migrations up to date");

for (const role of ROLES) {
  const password = process.env[`CLICKHOUSE_${role.toUpperCase()}_PASSWORD`];
  if (password === undefined) continue;
  const user = `tallyo_${role}`;
  const identified = `IDENTIFIED WITH sha256_password BY '${password.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;
  await owner.command(`CREATE USER IF NOT EXISTS ${user} ${identified} DEFAULT DATABASE ${database}`);
  await owner.command(`ALTER USER ${user} ${identified} DEFAULT DATABASE ${database}`);
  await owner.command(`GRANT role_${role} TO ${user}`);
  await owner.command(`ALTER USER ${user} DEFAULT ROLE role_${role}`);
  console.log(`user ${user} ready`);
}

const analyticsMaxMemory = process.env.CLICKHOUSE_ANALYTICS_MAX_MEMORY;
if (analyticsMaxMemory !== undefined) {
  if (!/^[1-9]\d*$/.test(analyticsMaxMemory)) throw new Error(`CLICKHOUSE_ANALYTICS_MAX_MEMORY is bytes, not ${analyticsMaxMemory}`);
  await owner.command(`ALTER SETTINGS PROFILE tallyo_analytics_profile MODIFY SETTINGS max_memory_usage = ${analyticsMaxMemory}`);
  console.log(`analytics queries capped at ${analyticsMaxMemory} bytes`);
}

const analyticsMaxThreads = process.env.CLICKHOUSE_ANALYTICS_MAX_THREADS;
if (analyticsMaxThreads !== undefined) {
  if (!/^[1-9]\d*$/.test(analyticsMaxThreads)) throw new Error(`CLICKHOUSE_ANALYTICS_MAX_THREADS is a thread count, not ${analyticsMaxThreads}`);
  await owner.command(`ALTER SETTINGS PROFILE tallyo_analytics_profile MODIFY SETTINGS max_threads = ${analyticsMaxThreads}`);
  console.log(`analytics queries run on ${analyticsMaxThreads} threads`);
}
