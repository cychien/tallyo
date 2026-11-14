import { beforeAll, expect, test } from "vitest";

import type { ClickHouseHttp } from "../../clickhouse/index.js";
import { DEMO_CH_ID, DEMO_TIMEZONE } from "../../demo/identity.js";
import { calendarRows } from "../../edge/index.js";
import { createRoleUser, type TestClickHouse, testClickHouse } from "../../test/clickhouse.js";
import { DEMO_HISTORY_DAYS, runDemoTraffic } from "./demo.js";

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
const NOW = new Date("2026-11-09T10:30:00Z");
const DAY = 86_400_000;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
}, 60_000);

async function extent(): Promise<{ events: number; first: number; last: number }> {
  const [row] = await ch.owner.select<{ events: string; first: string; last: string }>(
    `SELECT toString(count()) AS events, toString(toUnixTimestamp64Milli(min(timestamp))) AS first, toString(toUnixTimestamp64Milli(max(timestamp))) AS last FROM events_v2 WHERE site_id = ${DEMO_CH_ID}`,
    new Map(),
  );
  return { events: Number(row!.events), first: Number(row!.first), last: Number(row!.last) };
}

test("waits for the app to publish the demo site, then fills it forward and back without writing an event twice", async () => {
  expect(await runDemoTraffic(pipeline, NOW)).toEqual({ written: 0 });

  await ch.owner.insert("site_policies", [{ site_id: DEMO_CH_ID, org_id: "org_tallyodemo", retention_days: 760, period_start: "2026-11-01 00:00:00", version: "1", timezone: DEMO_TIMEZONE }]);
  await ch.owner.insert("site_calendars", calendarRows(DEMO_CH_ID, { timezone: DEMO_TIMEZONE, gen: 1 }, new Date(NOW.getTime() - DAY)));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");

  const first = await runDemoTraffic(pipeline, NOW);
  const afterFirst = await extent();
  expect(first.written).toBe(afterFirst.events);
  expect(afterFirst.last).toBeLessThanOrEqual(NOW.getTime());
  expect(afterFirst.last).toBeGreaterThan(NOW.getTime() - 3_600_000);
  expect(afterFirst.first).toBeLessThan(NOW.getTime() - 8 * DAY);

  const again = await runDemoTraffic(pipeline, NOW);
  const afterAgain = await extent();
  expect(afterAgain.first).toBeLessThan(afterFirst.first - 6 * DAY);
  expect(afterAgain.events).toBe(afterFirst.events + again.written);

  const hourLater = new Date(NOW.getTime() + 3_600_000);
  const next = await runDemoTraffic(pipeline, hourLater);
  const afterNext = await extent();
  expect(afterNext.last).toBeGreaterThan(afterAgain.last);
  expect(afterNext.events).toBe(afterAgain.events + next.written);
  expect(afterNext.first).toBeGreaterThanOrEqual(hourLater.getTime() - DEMO_HISTORY_DAYS * DAY);

  const [duplicates] = await ch.owner.select<{ n: string }>(`SELECT toString(count() - uniqExact(event_id)) AS n FROM events_v2 WHERE site_id = ${DEMO_CH_ID}`, new Map());
  expect(Number(duplicates!.n)).toBe(0);
}, 240_000);
