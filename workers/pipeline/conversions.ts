import { creditDaysSelect, CREDITED_COLUMNS, type CreditedDimension, type CreditModel, goalDaysSelect } from "../../clickhouse/conversion-days.js";
import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { addDays, localDate, localMidnight } from "../../ingest/index.js";

/**
 * The conversion rollup builder, every five minutes beside the visit rollup builds: for each site whose
 * history is in events_v2, at its current calendar generation G, it closes the local days after G's
 * last built day once they are CLOSE_GRACE_MS old, oldest first, and rebuilds the days marked dirty
 * since they were built (late rows, merges, restamps). A day is built whole under a fresh version and
 * one ledger insert flips readers to it; the rows of the version it replaced are deleted after.
 */
export const CLOSE_GRACE_MS = 60 * 60 * 1000;
export const BUILD_BUDGET_MS = 4 * 60 * 1000;

/** Every slice a day is built for: `total`, and each credited dimension under both stored models. */
export const CREDIT_SLICES: readonly { readonly model: CreditModel; readonly dim: CreditedDimension | "total" }[] = [
  { model: "any", dim: "total" },
  ...(["last_non_direct", "converting_session"] as const).flatMap((model) => (Object.keys(CREDITED_COLUMNS) as CreditedDimension[]).map((dim) => ({ model, dim }))),
];

export interface ConversionBuildReport {
  readonly built: number;
}

export async function buildConversionRollups(ch: ClickHouseHttp, now: Date): Promise<ConversionBuildReport> {
  const started = Date.now();
  const sites = await ch.select<{ site_id: number; gen: number; timezone: string; first: string; retention_days: number }>(
    `SELECT c.site_id AS site_id, c.g AS gen, c.tz AS timezone, p.retention_days AS retention_days,
       formatDateTime(e.first, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first
     FROM (SELECT site_id, max(gen) AS g, argMax(timezone, gen) AS tz FROM site_calendars GROUP BY site_id) AS c
     INNER JOIN (SELECT site_id, retention_days FROM site_policies FINAL WHERE retention_days > 0) AS p ON p.site_id = c.site_id
     INNER JOIN (SELECT site_id, min(first_event_at) AS first FROM site_extents GROUP BY site_id) AS e ON e.site_id = c.site_id
     WHERE dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(c.site_id), now(), toUInt32(0)) = c.g`,
    new Map(),
  );
  let built = 0;
  for (const site of sites) {
    const siteId = Number(site.site_id);
    const gen = Number(site.gen);
    const [unmoved] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (SELECT 1 FROM events WHERE site_id = ${siteId} LIMIT 1)`, new Map());
    if (Number(unmoved?.n ?? 0) > 0) continue;
    const ledger = await ch.select<{ day: string }>(
      `SELECT toString(bucket) AS day FROM conversion_rollup_days FINAL WHERE site_id = ${siteId} AND tz_gen = ${gen} AND tier = 'day'`,
      new Map(),
    );
    const done = new Set(ledger.map((row) => row.day));
    const firstEvent = localDate(new Date(site.first.replace(/(\.\d{3})\d*Z$/, "$1Z")), site.timezone);
    const cut = localDate(new Date(now.getTime() - Number(site.retention_days) * 86_400_000), site.timezone);
    const due: string[] = [];
    for (let day = firstEvent > cut ? firstEvent : cut; localMidnight(addDays(day, 1), site.timezone).getTime() + CLOSE_GRACE_MS <= now.getTime(); day = addDays(day, 1)) {
      if (!done.has(day)) due.push(day);
    }
    await markRekeyedDays(ch, siteId, gen);
    const dirty = await ch.select<{ day: string }>(
      `SELECT toString(m.day) AS day FROM (SELECT day, max(marked_at) AS marked_at FROM conversion_rollup_dirty WHERE site_id = ${siteId} AND tz_gen = ${gen} GROUP BY day) AS m
       INNER JOIN (SELECT bucket, built_at FROM conversion_rollup_days FINAL WHERE site_id = ${siteId} AND tz_gen = ${gen} AND tier = 'day') AS l ON l.bucket = m.day
       WHERE l.built_at < m.marked_at ORDER BY m.day`,
      new Map(),
    );
    for (const day of [...due, ...dirty.map((row) => row.day)]) {
      if (Date.now() - started > BUILD_BUDGET_MS) return { built };
      await buildConversionDay(ch, { siteId, gen, timezone: site.timezone }, day);
      built++;
    }
  }
  return { built };
}

export async function buildConversionDay(ch: ClickHouseHttp, site: { readonly siteId: number; readonly gen: number; readonly timezone: string }, day: string): Promise<void> {
  const version = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  const start = instant(localMidnight(day, site.timezone));
  const end = instant(localMidnight(addDays(day, 1), site.timezone));
  const common = { site: String(site.siteId), start, end, days: `day = toDate('${day}')`, gen: String(site.gen), version: String(version) };
  const builtAt = new Date().toISOString().replace("T", " ").replace("Z", "");
  await ch.command(
    `INSERT INTO credit_rollups ${creditDaysSelect({ ...common, events: `(SELECT * FROM events_v2 WHERE site_id = ${site.siteId})`, orderIndex: `(SELECT * FROM order_index FINAL WHERE site_id = ${site.siteId})`, slices: CREDIT_SLICES })}`,
    { settings: { max_execution_time: 0 } },
  );
  await ch.command(`INSERT INTO goal_rollups ${goalDaysSelect({ ...common, events: `(SELECT * FROM events_v2 WHERE site_id = ${site.siteId})` })}`);
  await ch.insert("conversion_rollup_days", [{ site_id: site.siteId, tz_gen: site.gen, tier: "day", bucket: day, version: version.toString(), reason: "build", built_at: builtAt }]);
  for (const table of ["credit_rollups", "goal_rollups"]) {
    await ch.command(`DELETE FROM ${table} WHERE site_id = ${site.siteId} AND tz_gen = ${site.gen} AND tier = 'day' AND bucket = toDate('${day}') AND version != ${version}`);
  }
}

/**
 * A late row of an order changes where the order's later rows count, so every day holding a row of an
 * order that has a row on a day marked since its build is marked too.
 */
async function markRekeyedDays(ch: ClickHouseHttp, siteId: number, gen: number): Promise<void> {
  const day = (time: string) =>
    `toDate(toDateTime(${time}, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64(site_id), toDateTime(${time}, 'UTC'), toInt32(0))), 'UTC')`;
  await ch.command(
    `INSERT INTO conversion_rollup_dirty
     SELECT site_id, ${gen} AS tz_gen, ${day("timestamp")} AS day, 'order_rekey' AS reason, now64(3) AS marked_at
     FROM order_index FINAL
     WHERE site_id = ${siteId} AND order_id IN (
       SELECT order_id FROM events_v2 WHERE site_id = ${siteId} AND order_id != '' AND ${day("timestamp")} IN (
         SELECT m.day FROM (SELECT day, max(marked_at) AS marked_at FROM conversion_rollup_dirty WHERE site_id = ${siteId} AND tz_gen = ${gen} AND reason != 'order_rekey' GROUP BY day) AS m
         INNER JOIN (SELECT bucket, built_at FROM conversion_rollup_days FINAL WHERE site_id = ${siteId} AND tz_gen = ${gen} AND tier = 'day') AS l ON l.bucket = m.day
         WHERE l.built_at < m.marked_at))
     GROUP BY site_id, day`,
  );
}

/**
 * Marks the conversion days a squash changes: every day holding a conversion row of a merged device
 * or a restamped person. Until rebuilt, readers answer those days from rows.
 */
export async function markChangedDays(ch: ClickHouseHttp, persons: string, now: Date): Promise<void> {
  await ch.command(
    `INSERT INTO conversion_rollup_dirty
     SELECT site_id, dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toUInt32(0)) AS tz_gen,
       toDate(toDateTime(timestamp, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toInt32(0))), 'UTC') AS day,
       'squash' AS reason, ${instant(now)} AS marked_at
     FROM events_v2
     WHERE (event != '$pageview' OR order_id != '') AND (site_id, person_id) IN (${persons})
     GROUP BY site_id, tz_gen, day`,
  );
}

function instant(at: Date): string {
  return `toDateTime64('${at.toISOString().replace("T", " ").replace("Z", "")}', 3, 'UTC')`;
}
