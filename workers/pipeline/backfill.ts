import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { writerBase } from "./numbers.js";

export async function numberHistory(ch: ClickHouseHttp, now: Date): Promise<{ readonly visitors: number; readonly sessions: number }> {
  const at = now.toISOString().replace("T", " ").replace("Z", "");
  const months = (await ch.select<{ month: number }>("SELECT DISTINCT toYYYYMM(timestamp) AS month FROM events ORDER BY month", new Map())).map((row) => Number(row.month));
  let visitors = 0;
  let sessions = 0;
  for (const month of months) {
    const ofMonth = `toYYYYMM(timestamp) = ${month}`;
    const following = `toYYYYMM(timestamp) IN (${month}, toYYYYMM(addMonths(toDate('${String(month).slice(0, 4)}-${String(month).slice(4)}-01'), 1)))`;
    visitors += await numberSet(ch, {
      kind: "visitor",
      candidates: `SELECT site_id, person_id, min(timestamp) AS first FROM events WHERE ${ofMonth} GROUP BY site_id, person_id`,
      known: `SELECT site_id, person_id FROM visitor_numbers WHERE (site_id, person_id) IN (SELECT DISTINCT site_id, person_id FROM events WHERE ${ofMonth})`,
      key: "person_id",
      insert: (from) =>
        `INSERT INTO visitor_numbers (site_id, person_id, no, nos, created_at) SELECT site_id, person_id, no, [no], toDateTime64('${at}', 3, 'UTC') FROM (${from})`,
    });
    sessions += await numberSet(ch, {
      kind: "session",
      candidates: `SELECT site_id, session_id, min(timestamp) AS first FROM events WHERE ${ofMonth} GROUP BY site_id, session_id`,
      known: `SELECT site_id, session_id FROM history_session_numbers WHERE (site_id, session_id) IN (SELECT DISTINCT site_id, session_id FROM events WHERE ${ofMonth})`,
      key: "session_id",
      insert: (from) =>
        `INSERT INTO history_session_numbers (site_id, session_id, no, geo_mixed)
         SELECT n.site_id, n.session_id, n.no, g.mixed FROM (${from}) AS n
         INNER JOIN (
           SELECT site_id, session_id, toUInt8(uniqExact(country, region, city) > 1) AS mixed FROM events
           WHERE ${following} AND (site_id, session_id) IN (SELECT DISTINCT site_id, session_id FROM events WHERE ${ofMonth})
           GROUP BY site_id, session_id
         ) AS g ON g.site_id = n.site_id AND g.session_id = n.session_id`,
    });
  }
  visitors += await numberSet(ch, {
    kind: "visitor",
    candidates: "SELECT site_id, cityHash64(argMax(person_key, version)) AS person_id, min(created_at) AS first FROM person_overrides GROUP BY site_id, distinct_id",
    known: "SELECT site_id, person_id FROM visitor_numbers WHERE (site_id, person_id) IN (SELECT site_id, cityHash64(person_key) FROM person_overrides)",
    key: "person_id",
    insert: (from) =>
      `INSERT INTO visitor_numbers (site_id, person_id, no, nos, created_at) SELECT site_id, person_id, no, [no], toDateTime64('${at}', 3, 'UTC') FROM (${from})`,
  });
  return { visitors, sessions };
}

async function numberSet(
  ch: ClickHouseHttp,
  set: { readonly kind: "visitor" | "session"; readonly candidates: string; readonly known: string; readonly key: string; readonly insert: (from: string) => string },
): Promise<number> {
  const base = writerBase("maintenance");
  const missing = `SELECT site_id, ${set.key}, min(first) AS first FROM (${set.candidates}) WHERE (site_id, ${set.key}) NOT IN (${set.known}) GROUP BY site_id, ${set.key}`;
  const counts = await ch.select<{ site_id: number; n: string; next: number }>(
    `SELECT m.site_id AS site_id, toString(count()) AS n, any(c.next) AS next FROM (${missing}) AS m
     LEFT JOIN (SELECT site_id, max(next) AS next FROM number_counters WHERE kind = '${set.kind}' AND writer = 2 GROUP BY site_id) AS c ON c.site_id = m.site_id
     GROUP BY m.site_id`,
    new Map(),
  );
  if (counts.length === 0) return 0;
  const starts = new Map(counts.map((row) => [Number(row.site_id), Math.max(Number(row.next), base + 1)]));
  await ch.insert(
    "number_counters",
    counts.map((row) => ({ site_id: Number(row.site_id), kind: set.kind, writer: 2, next: starts.get(Number(row.site_id))! + Number(row.n) })),
  );
  const start = `transform(site_id, [${[...starts.keys()].join(",")}], [${[...starts.values()].join(",")}], toUInt32(0))`;
  await ch.command(
    set.insert(`SELECT site_id, ${set.key}, toUInt32(${start} + row_number() OVER (PARTITION BY site_id ORDER BY first, ${set.key}) - 1) AS no FROM (${missing})`),
    { settings: { max_execution_time: 0 } },
  );
  return counts.reduce((sum, row) => sum + Number(row.n), 0);
}

const OWN_TOUCH = [
  ["channel", "session_entry_channel"],
  ["referrer_domain", "session_entry_referrer_domain"],
  ["utm_source", "session_entry_utm_source"],
  ["utm_medium", "session_entry_utm_medium"],
  ["utm_campaign", "session_entry_utm_campaign"],
  ["utm_content", "session_entry_utm_content"],
  ["utm_term", "session_entry_utm_term"],
  ["keyword", "session_entry_keyword"],
  ["landing_page", "session_landing_page"],
  ["country", "country"],
  ["region", "region"],
  ["city", "city"],
] as const;

const EVENT_COLUMNS = [
  "event_id", "site_id", "timestamp", "received_at", "source", "event", "distinct_id", "person_id", "session_id", "is_session_entry", "hostname",
  "url_path", "session_entry_channel", "session_entry_referrer_domain", "session_entry_utm_source", "session_entry_utm_medium",
  "session_entry_utm_campaign", "session_entry_utm_content", "session_entry_utm_term", "session_entry_keyword", "session_landing_page",
  "session_entry_link", "session_browser", "session_os", "session_device", "country", "region", "city", "revenue", "currency", "order_id", "properties", "inserted_at",
] as const;

export async function stageMonth(ch: ClickHouseHttp, partition: string): Promise<void> {
  const month = Number(partition.replace(/[^0-9]/g, ""));
  const persons = `SELECT DISTINCT site_id, person_id FROM events WHERE toYYYYMM(timestamp) = ${month}`;
  const same = `(t.touch_ts != toDateTime64(0, 3, 'UTC') AND t.session_id = e.session_id AND ${OWN_TOUCH.map(([name, own]) => `t.${name} = toString(e.${own})`).join(" AND ")})`;
  const has = "(t.touch_ts != toDateTime64(0, 3, 'UTC'))";
  await ch.command(`ALTER TABLE events_v2_staging DROP PARTITION ID '${month}'`);
  await ch.command(
    `INSERT INTO events_v2_staging (${EVENT_COLUMNS.join(", ")}, visitor_no, session_no, geo_mixed, touch_kind, touch_age_ms, ${OWN_TOUCH.map(([name]) => `touch_${name}`).join(", ")}, backfilled)
     SELECT ${EVENT_COLUMNS.map((column) => `e.${column}`).join(", ")}, v.no, s.no, s.geo_mixed,
       multiIf(NOT ${has}, 'none', ${same}, 'same', 'other'),
       if(${has}, toUInt64(toUnixTimestamp64Milli(e.timestamp) - toUnixTimestamp64Milli(t.touch_ts)), 0),
       ${OWN_TOUCH.map(([name]) => `if(${has} AND NOT ${same}, t.${name}, '')`).join(", ")}, 1
     FROM (SELECT * FROM events WHERE toYYYYMM(timestamp) = ${month}) AS e
     LEFT JOIN (
       SELECT site_id, person_id, min(no) AS no FROM visitor_numbers WHERE (site_id, person_id) IN (${persons}) GROUP BY site_id, person_id
     ) AS v ON v.site_id = e.site_id AND v.person_id = e.person_id
     LEFT JOIN (
       SELECT site_id, session_id, no, geo_mixed FROM history_session_numbers FINAL
       WHERE (site_id, session_id) IN (SELECT DISTINCT site_id, session_id FROM events WHERE toYYYYMM(timestamp) = ${month})
     ) AS s ON s.site_id = e.site_id AND s.session_id = e.session_id
     ASOF LEFT JOIN (
       SELECT site_id, person_id, timestamp AS touch_ts, argMax(session_id, event_id) AS session_id,
         ${OWN_TOUCH.map(([name]) => `toString(argMax(${name}, event_id)) AS ${name}`).join(", ")}
       FROM device_touches FINAL
       WHERE (site_id, person_id) IN (${persons}) AND toYYYYMM(timestamp) <= ${month}
       GROUP BY site_id, person_id, timestamp
     ) AS t ON t.site_id = e.site_id AND t.person_id = e.person_id AND e.timestamp >= t.touch_ts`,
    { settings: { max_execution_time: 0, join_algorithm: "parallel_hash" } },
  );
}

export async function moveMonth(ch: ClickHouseHttp, partition: string, now: Date): Promise<void> {
  const month = partition.replace(/[^0-9]/g, "");
  await ch.command(`ALTER TABLE events_v2 ATTACH PARTITION ID '${month}' FROM events_v2_staging`);
  await copyMovedRows(ch, month);
  await ch.insert("events_migration", [{ partition_id: month, done: 1, at: now.toISOString().replace("T", " ").replace("Z", "") }]);
  await ch.command(`ALTER TABLE events DROP PARTITION ID '${month}'`);
  await ch.command(`ALTER TABLE events_v2_staging DROP PARTITION ID '${month}'`);
}

export async function copyMovedRows(ch: ClickHouseHttp, month: string): Promise<void> {
  const moved = `FROM events_v2 WHERE _partition_id = '${month}' AND backfilled = 1`;
  await ch.command(
    `INSERT INTO session_hours (site_id, hour, session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain, session_entry_utm_source,
       session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page,
       session_entry_link, session_browser, session_os, session_device, country, region, city, person_id, pageviews, inserted_at, visitor_no, session_no, continued)
     SELECT site_id, toStartOfHour(timestamp), session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain, session_entry_utm_source,
       session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page,
       session_entry_link, session_browser, session_os, session_device, country, region, city, person_id, toUInt64(0), inserted_at, visitor_no, session_no, toUInt8(is_session_entry = 0) ${moved}`,
    { settings: { max_execution_time: 0 } },
  );
  await ch.command(
    `INSERT INTO geo_mixed_rows (site_id, session_no, timestamp, event_id, distinct_id_hash, person_id, visitor_no, tz_gen, local_day, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign,
       session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city)
     SELECT site_id, session_no, timestamp, event_id, distinct_id_hash, person_id, visitor_no, tz_gen, local_day, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign,
       session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city ${moved} AND geo_mixed = 1`,
  );
}

export interface HistoryMove {
  readonly moved: readonly string[];
  readonly left: number;
}

/**
 * Moves the old events table's history into events_v2, oldest month first, once the consumer writes
 * events_v2: numbers it, then per month stages, checks the staged rows site by site against the
 * source, attaches, flips events_migration and drops the source. Every step is safe to rerun: a
 * month a crashed run attached but did not flip is cleared first.
 */
export async function moveHistory(
  ch: ClickHouseHttp,
  now: Date,
  options: { readonly quietFor?: number; readonly months?: number; readonly log?: (line: string) => void } = {},
): Promise<HistoryMove> {
  const log = options.log ?? (() => undefined);
  const quietMs = options.quietFor ?? 30 * 60_000;
  const [latest] = await ch.select<{ at: string }>("SELECT toString(max(inserted_at)) AS at FROM events", new Map());
  const lastWrite = Date.parse(`${latest!.at.replace(" ", "T")}Z`);
  if (lastWrite > 0 && now.getTime() - lastWrite < quietMs) {
    throw new Error(`events took a row at ${latest!.at}: switch the consumer to events_v2 (EVENTS_TABLE) and let it drain before moving history`);
  }
  const partitions = (await ch.select<{ partition: string }>("SELECT DISTINCT _partition_id AS partition FROM events ORDER BY partition", new Map())).map((row) => row.partition);
  if (partitions.length === 0) return { moved: [], left: 0 };
  const numbered = await numberHistory(ch, now);
  log(`numbered ${numbered.visitors} persons and ${numbered.sessions} sessions`);
  const moved: string[] = [];
  for (const partition of partitions.slice(0, options.months ?? partitions.length)) {
    const month = partition.replace(/[^0-9]/g, "");
    const started = Date.now();
    const [flipped] = await ch.select<{ n: string }>(`SELECT count() AS n FROM events_migration FINAL WHERE partition_id = '${month}' AND done = 1`, new Map());
    if (Number(flipped!.n) > 0) {
      await ch.command(`ALTER TABLE events DROP PARTITION ID '${month}'`);
      await ch.command(`ALTER TABLE events_v2_staging DROP PARTITION ID '${month}'`);
      moved.push(month);
      continue;
    }
    const [attached] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (SELECT 1 FROM events_v2 WHERE _partition_id = '${month}' AND backfilled = 1 LIMIT 1)`, new Map());
    if (Number(attached!.n) > 0) await ch.command(`ALTER TABLE events_v2 DELETE WHERE _partition_id = '${month}' AND backfilled = 1`, { settings: { mutations_sync: 2 } });
    await stageMonth(ch, partition);
    const mismatched = await ch.select<{ site_id: number; source: string; staged: string }>(
      `SELECT site_id, toString(sum(n_source)) AS source, toString(sum(n_staged)) AS staged FROM (
         SELECT site_id, count() AS n_source, toUInt64(0) AS n_staged FROM events WHERE _partition_id = '${month}' GROUP BY site_id
         UNION ALL SELECT site_id, toUInt64(0), count() FROM events_v2_staging WHERE _partition_id = '${month}' GROUP BY site_id)
       GROUP BY site_id HAVING sum(n_source) != sum(n_staged)`,
      new Map(),
    );
    if (mismatched.length > 0) throw new Error(`month ${month} staged ${JSON.stringify(mismatched)}: not moved`);
    await moveMonth(ch, partition, now);
    moved.push(month);
    log(`moved ${month} in ${Math.round((Date.now() - started) / 1000)} s`);
  }
  return { moved, left: partitions.length - moved.length };
}
