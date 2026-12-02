import { conversionRows, CREDIT_SLICES, creditDaysSelect } from "../../clickhouse/conversion-days.js";
import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { addDays, localDate, localMidnight } from "../../ingest/index.js";

export const CLOSE_GRACE_MS = 60 * 60 * 1000;
export const BUILD_BUDGET_MS = 4 * 60 * 1000;

export interface ConversionBuildReport {
  readonly built: number;
}

export async function buildConversionRollups(ch: ClickHouseHttp, now: Date, deadline = new Date(Date.now() + BUILD_BUDGET_MS)): Promise<ConversionBuildReport> {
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
      if (Date.now() >= deadline.getTime()) return { built };
      await buildConversionDay(ch, { siteId, gen, timezone: site.timezone }, day);
      built++;
    }
    for (const month of await staleMonths(ch, siteId, gen)) {
      if (Date.now() >= deadline.getTime()) return { built };
      await buildConversionMonth(ch, { siteId, gen }, month);
      built++;
    }
  }
  return { built };
}

/** Months whose every day is built and unmarked, and whose month row is missing or older than a day of it. */
async function staleMonths(ch: ClickHouseHttp, siteId: number, gen: number): Promise<string[]> {
  const rows = await ch.select<{ month: string }>(
    `SELECT toString(d.month) AS month
     FROM (SELECT toStartOfMonth(l.bucket) AS month, count() AS days, max(l.built_at) AS last_built, countIf(m.marked_at > l.built_at) AS marked
           FROM (SELECT bucket, built_at FROM conversion_rollup_days FINAL WHERE site_id = ${siteId} AND tz_gen = ${gen} AND tier = 'day') AS l
           LEFT JOIN (SELECT day, max(marked_at) AS marked_at FROM conversion_rollup_dirty WHERE site_id = ${siteId} AND tz_gen = ${gen} GROUP BY day) AS m ON m.day = l.bucket
           GROUP BY month) AS d
     LEFT JOIN (SELECT bucket, built_at FROM conversion_rollup_days FINAL WHERE site_id = ${siteId} AND tz_gen = ${gen} AND tier = 'month') AS mo ON mo.bucket = d.month
     WHERE d.days = toDayOfMonth(toLastDayOfMonth(d.month)) AND d.marked = 0 AND mo.built_at <= d.last_built
     ORDER BY d.month`,
    new Map(),
  );
  return rows.map((row) => row.month);
}

/** A month row sums its day rows: continuation entries keep their keys, so a window still filters them by its start. */
export async function buildConversionMonth(ch: ClickHouseHttp, site: { readonly siteId: number; readonly gen: number }, month: string): Promise<void> {
  const version = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  const builtAt = new Date().toISOString().replace("T", " ").replace("Z", "");
  await ch.command(
    `INSERT INTO credit_rollups
     SELECT site_id, model, dim, fdim, tz_gen, tier, bucket, version, value, fvalue, event, conversions, conversions_only_direct, conversions_from_earlier,
       converters, orders_new, only_direct_new, from_earlier_new, orders_cont, revenue_new, revenue_cont, paying_new, paying_cont
     FROM (SELECT ${site.siteId} AS site_id, r.model AS model, r.dim AS dim, r.fdim AS fdim, r.tz_gen AS tz_gen, 'month' AS tier, toDate('${month}') AS bucket, toUInt64(${version}) AS version,
       r.value AS value, r.fvalue AS fvalue, r.event AS event,
       sum(r.conversions) AS conversions, sum(r.conversions_only_direct) AS conversions_only_direct, sum(r.conversions_from_earlier) AS conversions_from_earlier,
       groupBitmapMergeState(r.converters) AS converters,
       sum(r.orders_new) AS orders_new, sum(r.only_direct_new) AS only_direct_new, sum(r.from_earlier_new) AS from_earlier_new,
       sumMap(mapKeys(r.orders_cont), arrayMap(x -> x.1, mapValues(r.orders_cont)), arrayMap(x -> x.2, mapValues(r.orders_cont)), arrayMap(x -> x.3, mapValues(r.orders_cont))) AS oc,
       CAST(mapFromArrays(oc.1, arrayZip(oc.2, oc.3, oc.4)), 'Map(Date, Tuple(UInt64, UInt64, UInt64))') AS orders_cont,
       sumMap(mapKeys(r.revenue_new), mapValues(r.revenue_new)) AS rn,
       CAST(mapFromArrays(rn.1, rn.2), 'Map(Tuple(Date, String), Decimal(18, 4))') AS revenue_new,
       sumMap(mapKeys(r.revenue_cont), mapValues(r.revenue_cont)) AS rc,
       CAST(mapFromArrays(rc.1, rc.2), 'Map(Tuple(Date, Date, String), Decimal(18, 4))') AS revenue_cont,
       groupBitmapMergeState(r.paying_new) AS paying_new,
       groupArrayArray(arrayFlatten(arrayMap((k, vs) -> arrayMap(v -> (k, v), vs), mapKeys(r.paying_cont), mapValues(r.paying_cont)))) AS payers,
       arraySort(arrayDistinct(arrayMap(x -> x.1, payers))) AS payer_days,
       CAST(mapFromArrays(payer_days, arrayMap(k -> arraySort(arrayDistinct(arrayMap(x -> x.2, arrayFilter(x -> x.1 = k, payers)))), payer_days)), 'Map(Date, Array(UInt32))') AS paying_cont
     FROM credit_rollups AS r
     INNER JOIN (SELECT bucket, version FROM conversion_rollup_days FINAL WHERE site_id = ${site.siteId} AND tz_gen = ${site.gen} AND tier = 'day' AND toStartOfMonth(bucket) = toDate('${month}')) AS v
       ON v.bucket = r.bucket AND v.version = r.version
     WHERE r.site_id = ${site.siteId} AND r.tz_gen = ${site.gen} AND r.tier = 'day' AND toStartOfMonth(r.bucket) = toDate('${month}')
     GROUP BY model, dim, fdim, tz_gen, value, fvalue, event)`,
    { settings: { max_execution_time: 0 } },
  );
  await ch.insert("conversion_rollup_days", [{ site_id: site.siteId, tz_gen: site.gen, tier: "month", bucket: month, version: version.toString(), reason: "build", built_at: builtAt }]);
  const replaced = `site_id = ${site.siteId} AND tz_gen = ${site.gen} AND tier = 'month' AND bucket = toDate('${month}') AND version != ${version}`;
  const [stale] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (SELECT 1 FROM credit_rollups WHERE ${replaced} LIMIT 1)`, new Map());
  if (Number(stale?.n ?? 0) > 0) await ch.command(`DELETE FROM credit_rollups WHERE ${replaced}`);
}

/** An excluded person's rows (排除訪客), devices merged into them but not yet restamped included: conversion rollups leave them out. */
function excludedRows(site: number): string {
  return `(dictHas('excluded_persons_dict', (toUInt64(site_id), person_id)) OR distinct_id_hash IN (
    SELECT distinct_id_hash FROM person_overrides_pending WHERE site_id = ${site} AND dictHas('excluded_persons_dict', (toUInt64(site_id), person_id))))`;
}

export async function buildConversionDay(ch: ClickHouseHttp, site: { readonly siteId: number; readonly gen: number; readonly timezone: string }, day: string): Promise<void> {
  const version = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
  const start = instant(localMidnight(day, site.timezone));
  const end = instant(localMidnight(addDays(day, 1), site.timezone));
  const common = { site: String(site.siteId), start, end, days: `day = toDate('${day}')`, gen: String(site.gen), version: String(version) };
  const builtAt = new Date().toISOString().replace("T", " ").replace("Z", "");
  await ch.command(
    `INSERT INTO credit_rollups ${creditDaysSelect({ ...common, events: `(${conversionRows("events_v2", `site_id = ${site.siteId} AND timestamp >= ${start} AND timestamp < ${end} AND NOT ${excludedRows(site.siteId)}`)})`, orderIndex: `(SELECT * FROM order_index FINAL WHERE site_id = ${site.siteId})`, slices: CREDIT_SLICES })}`,
    { settings: { max_execution_time: 0 } },
  );
  await ch.insert("conversion_rollup_days", [{ site_id: site.siteId, tz_gen: site.gen, tier: "day", bucket: day, version: version.toString(), reason: "build", built_at: builtAt }]);
  const replaced = `site_id = ${site.siteId} AND tz_gen = ${site.gen} AND tier = 'day' AND bucket = toDate('${day}') AND version != ${version}`;
  const [stale] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (SELECT 1 FROM credit_rollups WHERE ${replaced} LIMIT 1)`, new Map());
  if (Number(stale?.n ?? 0) > 0) await ch.command(`DELETE FROM credit_rollups WHERE ${replaced}`);
}

/** A late row of an order moves where its later rows count, so their days are marked too. */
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

export async function markChangedDays(ch: ClickHouseHttp, persons: string, now: Date): Promise<void> {
  await markConversionDays(ch, `(site_id, person_id) IN (${persons})`, "squash", now);
}

/** Marks for rebuilding the local days that hold a conversion row matching `where`. */
export async function markConversionDays(ch: ClickHouseHttp, where: string, reason: string, now: Date): Promise<void> {
  await ch.command(
    `INSERT INTO conversion_rollup_dirty
     SELECT site_id, dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toUInt32(0)) AS tz_gen,
       toDate(toDateTime(timestamp, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toInt32(0))), 'UTC') AS day,
       '${reason}' AS reason, ${instant(now)} AS marked_at
     FROM (${conversionRows("events_v2", where)})
     GROUP BY site_id, tz_gen, day`,
  );
}

function instant(at: Date): string {
  return `toDateTime64('${at.toISOString().replace("T", " ").replace("Z", "")}', 3, 'UTC')`;
}
