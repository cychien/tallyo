import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { visitRollupSelect } from "./rollups.js";

export const GRACE_MS = 3 * 60 * 1000;
/** A chunk started this long ago and not done belongs to a run that died, not one still running. */
export const CHUNK_LEASE_MS = 10 * 60 * 1000;

export interface BuiltRollups {
  readonly site: number;
  readonly gen: number;
  readonly build: number;
}

/**
 * Builds each site's visit rollups for its current calendar generation in chunks of one UTC week,
 * resuming the generation's unfinished build, and stops starting chunks at `deadline` (after at least
 * one, so every run makes progress), so a build of any length finishes over several job runs.
 */
export async function rebuildRollups(ch: ClickHouseHttp, now: Date, deadline = new Date(Date.now() + 4 * 60_000)): Promise<readonly BuiltRollups[]> {
  const due = await ch.select<{ site_id: number; gen: number }>(
    `SELECT c.site_id AS site_id, c.gen AS gen
     FROM (SELECT site_id, max(gen) AS gen, max(published_at) AS published FROM site_calendars GROUP BY site_id) AS c
     LEFT JOIN (SELECT DISTINCT site_id, gen FROM rollup_builds FINAL WHERE completed_at IS NOT NULL) AS b ON b.site_id = c.site_id AND b.gen = c.gen
     WHERE b.site_id = 0 AND c.published < {before:DateTime64(3, 'UTC')}
       AND dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(c.site_id), now(), toUInt32(0)) = c.gen`,
    new Map([["before", instant(new Date(now.getTime() - GRACE_MS))]]),
  );
  const built: BuiltRollups[] = [];
  let wrote = false;
  for (const row of due) {
    if (wrote && Date.now() >= deadline.getTime()) break;
    const site = Number(row.site_id);
    const gen = Number(row.gen);
    const [unmoved] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (SELECT 1 FROM events WHERE site_id = ${site} LIMIT 1)`, new Map());
    if (Number(unmoved?.n ?? 0) > 0) continue;
    const resumed = await unfinishedBuild(ch, site, gen);
    if (resumed === "in_flight") continue;
    const build = resumed ?? 1 + Math.floor(Math.random() * 2 ** 31);
    if (resumed === undefined) await ch.insert("rollup_builds", [{ site_id: site, gen, build, started_at: instant(new Date()) }]);
    const done = new Set(
      (await ch.select<{ chunk: string }>(`SELECT chunk FROM rollup_build_chunks FINAL WHERE site_id = ${site} AND gen = ${gen} AND build = ${build} AND done_at IS NOT NULL`, new Map())).map(
        (chunk) => chunk.chunk,
      ),
    );
    const chunks = (await chunksOf(ch, site, gen)).filter((chunk) => !done.has(chunk.id));
    for (const chunk of chunks) {
      if (wrote && Date.now() >= deadline.getTime()) break;
      wrote = true;
      const startedAt = instant(new Date());
      await ch.insert("rollup_build_chunks", [{ site_id: site, gen, build, chunk: chunk.id, started_at: startedAt }]);
      await ch.command(
        `INSERT INTO visit_rollups ${visitRollupSelect({
          build,
          fold: false,
          where: `_partition_id = '${chunk.month}' AND site_id = ${site} AND timestamp >= toDateTime64('${instant(chunk.from)}', 3, 'UTC') AND timestamp < toDateTime64('${instant(chunk.to)}', 3, 'UTC') AND NOT (tz_gen = ${gen} AND backfilled = 0)`,
        })}`,
        { settings: { max_execution_time: 0, max_bytes_ratio_before_external_group_by: 0.5 } },
      );
      await ch.insert("rollup_build_chunks", [{ site_id: site, gen, build, chunk: chunk.id, started_at: startedAt, done_at: instant(new Date()) }]);
      done.add(chunk.id);
    }
    if (chunks.some((chunk) => !done.has(chunk.id))) continue;
    const [current] = await ch.select<{ gen: number }>(`SELECT dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(${site}), now(), toUInt32(0)) AS gen`, new Map());
    if (Number(current?.gen) !== gen) continue;
    const [started] = await ch.select<{ at: string }>(
      `SELECT toString(started_at) AS at FROM rollup_builds FINAL WHERE site_id = ${site} AND gen = ${gen} AND build = ${build}`,
      new Map(),
    );
    await ch.insert("rollup_builds", [{ site_id: site, gen, build, started_at: started!.at, completed_at: instant(new Date()) }]);
    built.push({ site, gen, build });
  }
  return built;
}

/** The generation's latest unfinished build to resume, "in_flight" while a run may still be writing it, or undefined to start one. */
async function unfinishedBuild(ch: ClickHouseHttp, site: number, gen: number): Promise<number | "in_flight" | undefined> {
  const [latest] = await ch.select<{ build: number; open_chunk: string }>(
    `SELECT b.build AS build, toString(max(c.started_at)) AS open_chunk
     FROM (SELECT build, started_at FROM rollup_builds FINAL WHERE site_id = ${site} AND gen = ${gen} AND completed_at IS NULL ORDER BY started_at DESC LIMIT 1) AS b
     LEFT JOIN (SELECT build, started_at FROM rollup_build_chunks FINAL WHERE site_id = ${site} AND gen = ${gen} AND done_at IS NULL) AS c ON c.build = b.build
     GROUP BY b.build`,
    new Map(),
  );
  if (!latest) return undefined;
  const open = Date.parse(`${latest.open_chunk.replace(" ", "T")}Z`);
  if (open > 0 && Date.now() - open < CHUNK_LEASE_MS) return "in_flight";
  return open > 0 ? undefined : Number(latest.build);
}

async function chunksOf(ch: ClickHouseHttp, site: number, gen: number): Promise<{ readonly id: string; readonly month: string; readonly from: Date; readonly to: Date }[]> {
  const partitions = await ch.select<{ partition: string }>(
    `SELECT DISTINCT _partition_id AS partition FROM events_v2 WHERE site_id = ${site} AND NOT (tz_gen = ${gen} AND backfilled = 0) ORDER BY partition`,
    new Map(),
  );
  return partitions.flatMap(({ partition }) => {
    const month = partition.replace(/[^0-9]/g, "");
    const first = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(4)) - 1, 1);
    const next = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(4)), 1);
    const weeks = [];
    for (let from = first; from < next; from += 7 * 86_400_000) {
      weeks.push({ id: `${month}:${new Date(from).toISOString().slice(0, 10)}`, month, from: new Date(from), to: new Date(Math.min(from + 7 * 86_400_000, next)) });
    }
    return weeks;
  });
}

/**
 * Once a generation has been ready long enough for every reader to have switched to it, deletes the
 * rollup rows of older generations and of its abandoned builds.
 */
export async function pruneGenerations(ch: ClickHouseHttp, now: Date): Promise<number> {
  const ready = await ch.select<{ site_id: number; gen: number; build: number }>(
    `SELECT site_id, gen, min(build) AS build FROM rollup_builds FINAL
     WHERE completed_at IS NOT NULL AND completed_at < {settled:DateTime64(3, 'UTC')}
       AND (site_id, gen) IN (SELECT site_id, max(gen) FROM site_calendars GROUP BY site_id)
     GROUP BY site_id, gen`,
    new Map([["settled", instant(new Date(now.getTime() - PRUNE_AFTER_MS))]]),
  );
  let pruned = 0;
  for (const row of ready) {
    const site = Number(row.site_id);
    const stale = {
      visit_rollups: `site_id = ${site} AND (tz_gen < ${row.gen} OR (tz_gen = ${row.gen} AND build NOT IN (0, ${row.build})))`,
      credit_rollups: `site_id = ${site} AND tz_gen < ${row.gen}`,
      conversion_rollup_days: `site_id = ${site} AND tz_gen < ${row.gen}`,
      conversion_rollup_dirty: `site_id = ${site} AND tz_gen < ${row.gen}`,
      rollup_build_chunks: `site_id = ${site} AND (gen < ${row.gen} OR build != ${row.build})`,
      rollup_builds: `site_id = ${site} AND (gen < ${row.gen} OR build != ${row.build})`,
    };
    for (const [table, where] of Object.entries(stale)) {
      const [left] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (SELECT 1 FROM ${table} WHERE ${where} LIMIT 1)`, new Map());
      if (Number(left?.n ?? 0) === 0) continue;
      await ch.command(`DELETE FROM ${table} WHERE ${where}`);
      pruned++;
    }
  }
  return pruned;
}

export const PRUNE_AFTER_MS = 15 * 60 * 1000;

function instant(at: Date): string {
  return at.toISOString().replace("T", " ").replace("Z", "");
}
