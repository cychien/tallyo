import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { inject } from "vitest";

import { type ClickHouseHttp, createClickHouseHttp, migrate, type Settings } from "../clickhouse/index.js";

const MIGRATIONS = resolve(import.meta.dirname, "../clickhouse/migrations");

export function migrationFiles() {
  return readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .map((file) => ({ id: file.replace(/\.sql$/, ""), sql: readFileSync(join(MIGRATIONS, file), "utf8") }));
}

/** A client whose every call runs in `database`. */
export function scoped(client: ClickHouseHttp, database: string): ClickHouseHttp {
  const withDb = (settings: Settings | undefined): Settings => ({ ...settings, database });
  return {
    select: (text, params, options) => client.select(text, params, { ...options, settings: withDb(options?.settings) }),
    insert: (table, rows, options) => client.insert(table, rows, { ...options, settings: withDb(options?.settings) }),
    command: (text, options) => client.command(text, { ...options, settings: withDb(options?.settings) }),
  };
}

export interface TestClickHouse {
  readonly url: string;
  readonly database: string;
  /** tallyo_owner, scoped to this spec's database. */
  readonly owner: ClickHouseHttp;
  /** A client for a role's user (`tallyo_pipeline`, `tallyo_analytics`, `tallyo_control`) in this database. */
  as(role: "tallyo_pipeline" | "tallyo_analytics" | "tallyo_control"): ClickHouseHttp;
}

/** A fresh database with every migration applied, plus the role users, for one spec file. */
export async function testClickHouse(options: { readonly through?: string } = {}): Promise<TestClickHouse> {
  const url = inject("clickhouseUrl");
  const admin = createClickHouseHttp({ url, user: "default", password: "" });
  const database = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await admin.command("CREATE USER IF NOT EXISTS tallyo_owner IDENTIFIED WITH no_password");
  await admin.command("GRANT CURRENT GRANTS ON *.* TO tallyo_owner WITH GRANT OPTION");
  await admin.command(`CREATE DATABASE ${database}`);
  const owner = scoped(createClickHouseHttp({ url, user: "tallyo_owner", password: "" }), database);
  await migrate(owner, migrationFiles().filter((file) => options.through === undefined || file.id <= options.through), database);
  await removeTtls(owner);
  const users = new Map<string, ClickHouseHttp>();
  return {
    url,
    database,
    owner,
    as(role) {
      const user = `${role}_${database}`;
      if (!users.has(user)) users.set(user, scoped(createClickHouseHttp({ url, user, password: "test" }), database));
      return users.get(user)!;
    },
  };
}

/**
 * Specs seed fixed dates, while a TTL counts from the real clock: left in place, it expires their
 * fixtures as the calendar moves on. A TTL only reclaims storage; reads bound time themselves.
 */
async function removeTtls(owner: ClickHouseHttp): Promise<void> {
  const tables = await owner.select<{ name: string }>(
    "SELECT name FROM system.tables WHERE database = currentDatabase() AND match(engine_full, '\\\\bTTL\\\\b')",
    new Map(),
  );
  for (const { name } of tables) await owner.command(`ALTER TABLE ${name} REMOVE TTL`);
}

/** Creates the role's login user for this database (roles are global, users per spec). */
export async function createRoleUser(ch: TestClickHouse, role: "tallyo_pipeline" | "tallyo_analytics" | "tallyo_control") {
  const admin = createClickHouseHttp({ url: ch.url, user: "default", password: "" });
  const user = `${role}_${ch.database}`;
  await admin.command(`CREATE USER IF NOT EXISTS ${user} IDENTIFIED WITH plaintext_password BY 'test' DEFAULT DATABASE ${ch.database}`);
  const granted = role.replace(/^tallyo_/, "role_");
  await admin.command(`GRANT ${granted} TO ${user}`);
  await admin.command(`ALTER USER ${user} DEFAULT ROLE ${granted}`);
  return ch.as(role);
}

/** The role user's credentials, for clients built outside this helper (analyticsClickHouse). */
export function roleCredentials(ch: TestClickHouse, role: "tallyo_pipeline" | "tallyo_analytics" | "tallyo_control") {
  return { url: ch.url, user: `${role}_${ch.database}`, password: "test" };
}
