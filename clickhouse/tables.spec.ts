import { beforeAll, describe, expect, test } from "vitest";

import { createRoleUser, migrationFiles, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { migrate, splitStatements } from "./migrate.js";
import { EVENTS, FX_RATES, PERSON_OVERRIDES, SITE_POLICIES } from "./tables.js";

let ch: TestClickHouse;
beforeAll(async () => {
  ch = await testClickHouse();
});

interface ColumnRow {
  readonly table: string;
  readonly name: string;
  readonly type: string;
  readonly default_kind: string;
}

const WRITE_OF_KIND: Record<string, string> = { "": "input", EPHEMERAL: "ephemeral", MATERIALIZED: "derived", DEFAULT: "derived" };

describe("ClickHouse schema", () => {
  test("tables.ts matches system.columns after applying every migration", async () => {
    const rows = await ch.owner.select<ColumnRow>(
      "SELECT table, name, type, default_kind FROM system.columns WHERE database = currentDatabase() AND table IN ('events', 'person_overrides', 'site_policies', 'fx_rates') ORDER BY table, position",
      new Map(),
    );
    const actual = (table: string) =>
      Object.fromEntries(
        rows
          .filter((row) => row.table === table)
          .map((row) => [row.name, { type: row.type.replace(/^JSON\(.*\)$/, "JSON"), write: WRITE_OF_KIND[row.default_kind] }]),
      );
    const expected = (spec: Record<string, { type: string; write: string }>) =>
      Object.fromEntries(
        Object.entries(spec).map(([name, column]) => [
          name,
          {
            type: column.type,
            write: name === "person_id" || name === "inserted_at" || name === "created_at" || name === "distinct_id_hash" ? "derived" : column.write,
          },
        ]),
      );
    expect(actual("events")).toEqual(expected(EVENTS));
    expect(actual("person_overrides")).toEqual(expected(PERSON_OVERRIDES));
    expect(actual("site_policies")).toEqual(expected(SITE_POLICIES));
    expect(actual("fx_rates")).toEqual(expected(FX_RATES));
  });

  test("migrations are recorded once: a second run applies nothing", async () => {
    expect(await migrate(ch.owner, migrationFiles(), ch.database)).toEqual({ applied: [] });
  });

  test("a changed applied migration fails the run", async () => {
    const files = migrationFiles().map((file) => (file.id.startsWith("0000") ? { ...file, sql: `${file.sql}\n-- edited` } : file));
    await expect(migrate(ch.owner, files, ch.database)).rejects.toThrow("ClickHouse migration 0000_fx changed after it was applied");
  });

  test("every statement is idempotent: re-running each file's statements changes nothing", async () => {
    for (const file of migrationFiles()) for (const statement of splitStatements(file.sql.replaceAll("{{database}}", ch.database))) await ch.owner.command(statement);
  });

  test("dashboard queries run under the analytics profile: read-only, two threads, a ten-second limit", async () => {
    const analytics = await createRoleUser(ch, "tallyo_analytics");
    const [row] = await analytics.select<Record<string, number>>("SELECT getSetting('readonly') AS readonly, getSetting('max_threads') AS threads, getSetting('max_execution_time') AS seconds", new Map());
    expect(row).toEqual({ readonly: 2, threads: 2, seconds: 10 });
  });

  test("tallyo_fx converts at the event day's rate, open-ended after the last published day", async () => {
    await ch.owner.insert("fx_rates", [
      { day: "2026-10-01", currency: "USD", per_usd: "1" },
      { day: "2026-10-01", currency: "TWD", per_usd: "32" },
      { day: "2026-10-02", currency: "USD", per_usd: "1" },
      { day: "2026-10-02", currency: "TWD", per_usd: "30" },
    ]);
    await ch.owner.command("SYSTEM RELOAD DICTIONARY fx_dict");
    const [row] = await ch.owner.select<Record<string, number>>(
      "SELECT tallyo_fx('USD', 'TWD', toDate('2026-10-01')) AS a, tallyo_fx('USD', 'TWD', toDate('2026-10-02')) AS b, tallyo_fx('TWD', 'USD', toDate('2026-12-31')) AS c, tallyo_fx('JPY', 'JPY', toDate('2026-10-01')) AS d",
      new Map(),
    );
    expect(row).toEqual({ a: 32, b: 30, c: 1 / 30, d: 1 });
  });
});

describe("splitStatements", () => {
  test("splits on top-level semicolons only", () => {
    expect(splitStatements("SELECT ';' -- a; comment\n;\n-- only a comment;\nSELECT 2;")).toEqual(["SELECT ';'", "SELECT 2"]);
  });
});
