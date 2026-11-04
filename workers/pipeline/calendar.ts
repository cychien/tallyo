import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { visitRollupSelect } from "./rollups.js";

/**
 * Visit rollup builds, every five minutes. The view of migration 0015 writes rollup rows for every
 * live row under the calendar generation in force when it lands; a build writes, under a fresh build
 * id, exactly the rows the view did not cover at the site's current generation G: rows the history
 * move brought in (`backfilled`) and rows stamped under an older calendar. Readers trust build 0 plus
 * the smallest completed build of (site, G), a rule edge's readiness publication shares, so a repeated
 * or abandoned attempt is never counted twice and no lock is needed.
 *
 * A site is built once its history has left `events` (rows there have no numbers) and its calendar
 * has been in force for GRACE_MS, so no consumer still stamps rows under the previous generation.
 */
export const GRACE_MS = 3 * 60 * 1000;

export async function rebuildRollups(ch: ClickHouseHttp, now: Date): Promise<readonly { readonly site: number; readonly gen: number; readonly build: number }[]> {
  const due = await ch.select<{ site_id: number; gen: number }>(
    `SELECT c.site_id AS site_id, c.gen AS gen
     FROM (SELECT site_id, max(gen) AS gen, max(published_at) AS published FROM site_calendars GROUP BY site_id) AS c
     LEFT JOIN (SELECT DISTINCT site_id, gen FROM rollup_builds FINAL WHERE completed_at IS NOT NULL) AS b ON b.site_id = c.site_id AND b.gen = c.gen
     WHERE b.site_id = 0 AND c.published < {before:DateTime64(3, 'UTC')}
       AND dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(c.site_id), now(), toUInt32(0)) = c.gen`,
    new Map([["before", instant(new Date(now.getTime() - GRACE_MS))]]),
  );
  const built: { site: number; gen: number; build: number }[] = [];
  for (const row of due) {
    const site = Number(row.site_id);
    const gen = Number(row.gen);
    const [unmoved] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (SELECT 1 FROM events WHERE site_id = ${site} LIMIT 1)`, new Map());
    if (Number(unmoved?.n ?? 0) > 0) continue;
    const build = 1 + Math.floor(Math.random() * 2 ** 31);
    await ch.insert("rollup_builds", [{ site_id: site, gen, build, started_at: instant(now) }]);
    // A week of one UTC month per statement: states of one local bucket from several statements merge in the table.
    const partitions = await ch.select<{ partition: string }>(
      `SELECT DISTINCT _partition_id AS partition FROM events_v2 WHERE site_id = ${site} AND NOT (tz_gen = ${gen} AND backfilled = 0) ORDER BY partition`,
      new Map(),
    );
    for (const { partition } of partitions) {
      const month = partition.replace(/[^0-9]/g, "");
      const first = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(4)) - 1, 1);
      const next = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(4)), 1);
      for (let from = first; from < next; from += 7 * 86_400_000) {
        const to = Math.min(from + 7 * 86_400_000, next);
        await ch.command(
          `INSERT INTO visit_rollups ${visitRollupSelect({
            build,
            fold: false,
            where: `_partition_id = '${month}' AND site_id = ${site} AND timestamp >= toDateTime64('${instant(new Date(from))}', 3, 'UTC') AND timestamp < toDateTime64('${instant(new Date(to))}', 3, 'UTC') AND NOT (tz_gen = ${gen} AND backfilled = 0)`,
          })}`,
          { settings: { max_execution_time: 0, max_bytes_ratio_before_external_group_by: 0.5 } },
        );
      }
    }
    const [current] = await ch.select<{ gen: number }>(`SELECT dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(${site}), now(), toUInt32(0)) AS gen`, new Map());
    if (Number(current?.gen) !== gen) continue;
    await ch.insert("rollup_builds", [{ site_id: site, gen, build, started_at: instant(now), completed_at: instant(new Date()) }]);
    built.push({ site, gen, build });
  }
  return built;
}

function instant(at: Date): string {
  return at.toISOString().replace("T", " ").replace("Z", "");
}
