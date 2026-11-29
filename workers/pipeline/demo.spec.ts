import { beforeAll, expect, test } from "vitest";

import type { ClickHouseHttp } from "../../clickhouse/index.js";
import { DEMOS } from "../../demo/identity.js";
import { DEMO_STORES } from "../../demo/traffic.js";
import { calendarRows } from "../../edge/index.js";
import { createRoleUser, type TestClickHouse, testClickHouse } from "../../test/clickhouse.js";
import { DEMO_HISTORY_DAYS, runDemoTraffic } from "./demo.js";

let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
const NOW = new Date("2026-11-09T10:30:00Z");
const DAY = 86_400_000;
const TW = DEMO_STORES["zh-TW"];
const CN = DEMO_STORES["zh-CN"];
const DEMO_CH_ID = DEMOS["zh-TW"].chId;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
}, 60_000);

async function publish(store: typeof TW): Promise<void> {
  await ch.owner.insert("site_policies", [{ site_id: store.chId, org_id: store.orgId, retention_days: 760, period_start: "2026-11-01 00:00:00", version: "1", timezone: store.timezone }]);
  await ch.owner.insert("site_calendars", calendarRows(store.chId, { timezone: store.timezone, gen: 1 }, new Date(NOW.getTime() - DAY)));
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
}

async function extent(chId = DEMO_CH_ID): Promise<{ events: number; first: number; last: number }> {
  const [row] = await ch.owner.select<{ events: string; first: string; last: string }>(
    `SELECT toString(count()) AS events, toString(toUnixTimestamp64Milli(min(timestamp))) AS first, toString(toUnixTimestamp64Milli(max(timestamp))) AS last FROM events_v2 WHERE site_id = ${chId}`,
    new Map(),
  );
  return { events: Number(row!.events), first: Number(row!.first), last: Number(row!.last) };
}

test("waits for the app to publish the demo site, then fills it forward and back without writing an event twice", async () => {
  expect(await runDemoTraffic(pipeline, NOW)).toEqual({ written: 0 });

  await publish(TW);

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

test("brings every published store up to now each run, but fills the history of one store at a time", async () => {
  await publish(CN);
  const hourLater = new Date(NOW.getTime() + 2 * 3_600_000);
  const before = await extent();
  await runDemoTraffic(pipeline, hourLater);
  const tw = await extent();
  const cn = await extent(CN.chId);
  expect(tw.first).toBeLessThan(before.first);
  expect(cn.last).toBeGreaterThan(hourLater.getTime() - 3_600_000);
  expect(cn.first).toBeGreaterThan(hourLater.getTime() - 3 * DAY);
  const [currencies] = await ch.owner.select<{ c: string }>(`SELECT toString(groupUniqArray(currency)) AS c FROM events_v2 WHERE site_id = ${CN.chId} AND currency != ''`, new Map());
  expect(currencies!.c).toContain("CNY");
}, 240_000);
