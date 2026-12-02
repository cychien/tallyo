import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { EVENT_TABLES, FOLDED, REWRITTEN } from "./derived.js";
import { markChangedDays } from "./conversions.js";
import { copyExcludedRows } from "./exclusions.js";
import { visitRollupSelect } from "./rollups.js";

/**
 * Idempotent: a run that dies at any step leaves pending rows in place and the next run reapplies
 * the same mapping.
 */
export const SQUASH_GRACE_MS = 10 * 60 * 1000;

export interface SquashReport {
  readonly merges: number;
  readonly partitions: readonly string[];
  readonly restamped: number;
}

export async function squash(ch: ClickHouseHttp, now: Date): Promise<SquashReport> {
  const watched = [...REWRITTEN.map((entry) => entry.table), ...FOLDED.map((entry) => entry.table), "person_overrides_pending", "credit_pending"];
  const [running] = await ch.select<{ n: string }>(
    `SELECT count() AS n FROM system.mutations WHERE database = currentDatabase() AND table IN (${watched.map((table) => `'${table}'`).join(", ")}) AND NOT is_done`,
    new Map(),
  );
  if (Number(running?.n ?? 0) > 0) return { merges: 0, partitions: [], restamped: 0 };

  const cutoff = new Date(now.getTime() - SQUASH_GRACE_MS).toISOString().replace("T", " ").replace("Z", "");
  await ch.command("TRUNCATE TABLE squash_snapshot");
  await ch.command(
    `INSERT INTO squash_snapshot SELECT site_id, distinct_id_hash, person_id, version FROM person_overrides_pending WHERE created_at < toDateTime64('${cutoff}', 3, 'UTC')`,
  );
  const [snapshot] = await ch.select<{ n: string }>("SELECT count() AS n FROM squash_snapshot", new Map());
  const merges = Number(snapshot?.n ?? 0);

  let partitions: string[] = [];
  if (merges > 0) {
    await ch.command("SYSTEM RELOAD DICTIONARY squash_dict");
    await ch.command("SYSTEM RELOAD DICTIONARY squash_numbers_dict");
    partitions = (
      await ch.select<{ partition: string }>(
        `SELECT DISTINCT partition FROM (${EVENT_TABLES.map(
          (table) => `SELECT _partition_id AS partition FROM ${table} WHERE (site_id, distinct_id_hash) IN (SELECT site_id, distinct_id_hash FROM squash_snapshot)`,
        ).join(" UNION ALL ")}) ORDER BY partition`,
        new Map(),
      )
    ).map((row) => row.partition);
    await ch.command(
      `INSERT INTO number_tombstones
       SELECT site_id, 'visitor', groupBitmapState(visitor_no) FROM events_v2
       WHERE (site_id, distinct_id_hash) IN (SELECT site_id, distinct_id_hash FROM squash_snapshot)
         AND visitor_no != 0 AND visitor_no != dictGetOrDefault('squash_numbers_dict', 'visitor_no', (site_id, distinct_id_hash), visitor_no)
       GROUP BY site_id`,
    );
    for (const partition of partitions) {
      for (const entry of REWRITTEN) {
        if (entry.identity.kind !== "rewrite" && entry.identity.kind !== "restamp") continue;
        const sets = entry.identity.columns.map((column) =>
          column === "person_id"
            ? "person_id = dictGet('squash_dict', 'person_id', (site_id, distinct_id_hash))"
            : "visitor_no = dictGetOrDefault('squash_numbers_dict', 'visitor_no', (site_id, distinct_id_hash), visitor_no)",
        );
        await ch.command(
          `ALTER TABLE ${entry.table} UPDATE ${sets.join(", ")}
           IN PARTITION ID '${partitionId(partition)}'
           WHERE dictHas('squash_dict', (site_id, distinct_id_hash))`,
          { settings: { mutations_sync: 2 } },
        );
      }
    }
  }

  if (merges > 0) {
    for (const entry of FOLDED) {
      await ch.command(
        `INSERT INTO ${entry.table} ${visitRollupSelect({
          build: 0,
          fold: true,
          where: "(site_id, distinct_id_hash) IN (SELECT site_id, distinct_id_hash FROM squash_snapshot) AND visitor_no != 0",
        })}`,
      );
    }
  }

  const restamped = await restamp(ch, cutoff);
  await markChangedDays(ch, STALE_PERSONS(cutoff), new Date());
  // A device merged into an excluded person brings its history: their rollup corrections take it in.
  await copyExcludedRows(ch, `SELECT site_id, person_id FROM (${STALE_PERSONS(cutoff)}) WHERE dictHas('excluded_persons_dict', (toUInt64(site_id), person_id))`);

  if (merges > 0) {
    await ch.command(
      `ALTER TABLE person_overrides_pending DELETE
       WHERE (site_id, distinct_id_hash, version) IN (SELECT site_id, distinct_id_hash, version FROM squash_snapshot)`,
      { settings: { mutations_sync: 2 } },
    );
  }
  await ch.command(`ALTER TABLE credit_pending DELETE WHERE created_at < toDateTime64('${cutoff}', 3, 'UTC')`, { settings: { mutations_sync: 2 } });
  await ch.command("TRUNCATE TABLE squash_snapshot");
  return { merges, partitions, restamped };
}

const STALE_PERSONS = (cutoff: string) => `
  SELECT site_id, argMax(person_id, version) AS person_id FROM squash_snapshot GROUP BY site_id, distinct_id_hash
  UNION DISTINCT
  SELECT site_id, person_id FROM credit_pending WHERE created_at < toDateTime64('${cutoff}', 3, 'UTC')`;

const TOUCH_VALUES = [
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

async function restamp(ch: ClickHouseHttp, cutoff: string): Promise<number> {
  await ch.command("TRUNCATE TABLE restamp_timeline");
  await ch.command(
    `INSERT INTO restamp_timeline
     SELECT site_id, person_id, valid_from_ms,
       leadInFrame(valid_from_ms, 1, toUInt64(18446744073709551615)) OVER (PARTITION BY site_id, person_id ORDER BY valid_from_ms ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING) AS valid_until_ms,
       touch_ts, session_id, ${TOUCH_VALUES.map(([name]) => name).join(", ")}
     FROM (
       SELECT site_id, person_id, timestamp AS touch_ts, toUInt64(toUnixTimestamp64Milli(timestamp)) AS valid_from_ms,
         argMax(session_id, event_id) AS session_id, ${TOUCH_VALUES.map(([name]) => `argMax(${name}, event_id) AS ${name}`).join(", ")}
       FROM device_touches FINAL
       WHERE (site_id, person_id) IN (${STALE_PERSONS(cutoff)})
       GROUP BY site_id, person_id, timestamp
     )`,
  );
  const [persons] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (${STALE_PERSONS(cutoff)})`, new Map());
  if (Number(persons?.n ?? 0) === 0) return 0;
  await ch.command("SYSTEM RELOAD DICTIONARY restamp_dict");

  const key = "(toUInt64(site_id), person_id)";
  const at = "toUInt64(toUnixTimestamp64Milli(timestamp))";
  const get = (attribute: string, fallback: string) => `dictGetOrDefault('restamp_dict', '${attribute}', ${key}, ${at}, ${fallback})`;
  const touchTs = get("touch_ts", "toDateTime64(0, 3, 'UTC')");
  const has = `(${touchTs} > toDateTime64(0, 3, 'UTC'))`;
  const same = `(${has} AND ${get("session_id", "toUUID('00000000-0000-0000-0000-000000000000')")} = session_id AND ${TOUCH_VALUES.map(
    ([name, own]) => `${get(name, "''")} = toString(${own})`,
  ).join(" AND ")})`;
  const sets = [
    `touch_kind = multiIf(NOT ${has}, 'none', ${same}, 'same', 'other')`,
    `touch_age_ms = if(${has}, toUInt64(toUnixTimestamp64Milli(timestamp) - toUnixTimestamp64Milli(${touchTs})), 0)`,
    ...TOUCH_VALUES.map(([name]) => `touch_${name} = if(${has} AND NOT ${same}, ${get(name, "''")}, '')`),
  ];
  const partitions = await ch.select<{ partition: string }>(
    `SELECT DISTINCT _partition_id AS partition FROM events_v2 WHERE (site_id, person_id) IN (SELECT site_id, person_id FROM restamp_timeline) ORDER BY partition`,
    new Map(),
  );
  for (const { partition } of partitions) {
    await ch.command(
      `ALTER TABLE events_v2 UPDATE ${sets.join(", ")}
       IN PARTITION ID '${partitionId(partition)}'
       WHERE (site_id, person_id) IN (${STALE_PERSONS(cutoff)})`,
      { settings: { mutations_sync: 2 } },
    );
  }
  return Number(persons!.n);
}

function partitionId(partition: string): string {
  return partition.replace(/[^0-9A-Za-z_-]/g, "");
}
