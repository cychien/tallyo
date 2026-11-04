import { beforeAll, describe, expect, test } from "vitest";

import { Seed } from "../test/analytics-seed.js";
import { createRoleUser, migrationFiles, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { migrate, splitStatements } from "./migrate.js";
import { EVENTS, EVENTS_V2, FX_RATES, PERSON_OVERRIDES, SITE_CALENDARS, SITE_POLICIES } from "./tables.js";

// The 0006-0008 backfills copy history from `events`, so these seeds are written there, as before the cut-over.
const PRE_CUTOVER = { target: "events", writer: "live" } as const;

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
      "SELECT table, name, type, default_kind FROM system.columns WHERE database = currentDatabase() AND table IN ('events', 'events_v2', 'person_overrides', 'site_policies', 'site_calendars', 'fx_rates') ORDER BY table, position",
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
    expect(actual("events_v2")).toEqual(expected(EVENTS_V2));
    expect(actual("site_calendars")).toEqual(expected(SITE_CALENDARS));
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

  test("session_entries holds each session's entry row from the materialized view, and the 0006 backfill copies history once", async () => {
    const entries = async () => (await ch.owner.select<{ n: string }>("SELECT count() AS n FROM session_entries WHERE site_id = 81", new Map()))[0]!.n;
    const seed = new Seed(81, "TWD", PRE_CUTOVER);
    seed.visit({ who: "v-1", at: "2026-10-02T10:00:00+08:00", events: [{ path: "/" }, { path: "/pricing" }] });
    seed.visit({ who: "v-2", at: "2026-10-03T10:00:00+08:00" });
    await seed.write(ch.owner);
    expect(await entries()).toBe("2");

    await ch.owner.command("TRUNCATE TABLE session_entries");
    const backfill = splitStatements(migrationFiles().find((file) => file.id.startsWith("0006"))!.sql).find((statement) => statement.startsWith("INSERT INTO session_entries"))!;
    await ch.owner.command(backfill);
    expect(await entries()).toBe("2");
    await ch.owner.command(backfill);
    expect(await entries()).toBe("2");

    const next = new Seed(81, "TWD", PRE_CUTOVER);
    next.visit({ who: "v-3", at: "2026-10-04T10:00:00+08:00" });
    await next.write(ch.owner);
    await ch.owner.command(backfill);
    expect(await entries()).toBe("3");
  });

  test("session_hours counts each session's pageviews per hour from the materialized view, and the 0007 backfill copies history once", async () => {
    const hours = async () =>
      ch.owner.select<{ hour: string; pageviews: string }>(
        "SELECT toString(hour) AS hour, sum(pageviews) AS pageviews FROM session_hours WHERE site_id = 82 GROUP BY hour ORDER BY hour",
        new Map(),
      );
    const seed = new Seed(82, "TWD", PRE_CUTOVER);
    seed.visit({ who: "v-1", at: "2026-10-02T10:50:00+08:00", events: [{ path: "/" }, { name: "signup", after: 5 }, { path: "/pricing", after: 15 }] });
    await seed.write(ch.owner);
    const expected = [
      { hour: "2026-10-02 02:00:00", pageviews: "1" },
      { hour: "2026-10-02 03:00:00", pageviews: "1" },
    ];
    expect(await hours()).toEqual(expected);

    await ch.owner.command("TRUNCATE TABLE session_hours");
    const backfill = splitStatements(migrationFiles().find((file) => file.id.startsWith("0007"))!.sql).find((statement) => statement.startsWith("INSERT INTO session_hours"))!;
    await ch.owner.command(backfill);
    expect(await hours()).toEqual(expected);
    await ch.owner.command(backfill);
    expect(await hours()).toEqual(expected);
  });

  test("conversion_events holds every event but the plain pageviews from the materialized view, and the 0008 backfill copies history once", async () => {
    const copied = async () =>
      ch.owner.select<{ event: string; order_id: string }>("SELECT event, order_id FROM conversion_events WHERE site_id = 83 ORDER BY timestamp", new Map());
    const seed = new Seed(83, "TWD", PRE_CUTOVER);
    seed.visit({
      who: "v-1",
      at: "2026-10-02T10:00:00+08:00",
      events: [{ path: "/" }, { name: "signup" }, { path: "/thanks", revenue: { orderId: "P1", amount: 300, currency: "TWD" } }],
    });
    seed.serverEvent("v-1", "2026-10-02T11:00:00+08:00", { name: "purchase", revenue: { orderId: "S1", amount: 900, currency: "TWD" } });
    await seed.write(ch.owner);
    const expected = [
      { event: "signup", order_id: "" },
      { event: "$pageview", order_id: "P1" },
      { event: "purchase", order_id: "S1" },
    ];
    expect(await copied()).toEqual(expected);

    await ch.owner.command("TRUNCATE TABLE conversion_events");
    const backfill = splitStatements(migrationFiles().find((file) => file.id.startsWith("0008"))!.sql).find((statement) => statement.startsWith("INSERT INTO conversion_events"))!;
    await ch.owner.command(backfill);
    expect(await copied()).toEqual(expected);
    await ch.owner.command(backfill);
    expect(await copied()).toEqual(expected);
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
