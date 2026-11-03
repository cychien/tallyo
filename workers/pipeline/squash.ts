import type { ClickHouseHttp } from "../../clickhouse/http.js";

/**
 * D35 squash: folds pending identity merges into `events.person_id`, then removes them from the
 * pending table, so the query-time join stays small (prototype section 9.7). Hourly.
 *
 * 1. Snapshot pending overrides created before `now - GRACE` into `squash_snapshot`
 *    (site_id, distinct_id_hash, person_id, version). The grace outlasts any consumer's
 *    lookup-to-insert window, so no event can be stamped with a pre-merge person after its
 *    override left the pending table.
 * 2. SYSTEM RELOAD DICTIONARY squash_dict (source: the snapshot).
 * 3. Partitions holding affected rows: SELECT DISTINCT _partition_id FROM events whose
 *    (site_id, distinct_id_hash) is in the snapshot.
 * 4. Per partition, on `events` and on each of its `EVENT_COPIES` (same partitions):
 *    ALTER TABLE ... UPDATE person_id = dictGet('squash_dict', ...) IN PARTITION with
 *    mutations_sync = 2; only person_id is rewritten.
 * 5. DELETE FROM person_overrides_pending WHERE (site_id, distinct_id_hash, version) IN snapshot;
 *    a merge that arrived after the snapshot has another version and stays.
 * 6. TRUNCATE squash_snapshot.
 *
 * Idempotent: a run that dies at any step leaves pending rows in place and the next run reapplies
 * the same mapping. Concurrent runs are prevented by the cron spacing plus a check for running
 * mutations on `events` and its copies at step 1.
 */
export const SQUASH_GRACE_MS = 10 * 60 * 1000;

/**
 * Tables materialized views fill from `events`, partitioned by its month: mutations and deletes on
 * `events` never reach them, so the squash and retention apply theirs to each.
 */
export const EVENT_COPIES = ["session_entries", "session_hours", "conversion_events"] as const;

export interface SquashReport {
  readonly merges: number;
  readonly partitions: readonly string[];
}

export async function squash(ch: ClickHouseHttp, now: Date): Promise<SquashReport> {
  const [running] = await ch.select<{ n: string }>(
    `SELECT count() AS n FROM system.mutations WHERE database = currentDatabase() AND table IN (${["events", ...EVENT_COPIES, "person_overrides_pending"].map((table) => `'${table}'`).join(", ")}) AND NOT is_done`,
    new Map(),
  );
  if (Number(running?.n ?? 0) > 0) return { merges: 0, partitions: [] };

  const cutoff = new Date(now.getTime() - SQUASH_GRACE_MS).toISOString().replace("T", " ").replace("Z", "");
  await ch.command("TRUNCATE TABLE squash_snapshot");
  await ch.command(
    `INSERT INTO squash_snapshot SELECT site_id, distinct_id_hash, person_id, version FROM person_overrides_pending WHERE created_at < toDateTime64('${cutoff}', 3, 'UTC')`,
  );
  const [snapshot] = await ch.select<{ n: string }>("SELECT count() AS n FROM squash_snapshot", new Map());
  const merges = Number(snapshot?.n ?? 0);
  if (merges === 0) return { merges: 0, partitions: [] };

  await ch.command("SYSTEM RELOAD DICTIONARY squash_dict");
  const partitions = (
    await ch.select<{ partition: string }>(
      `SELECT DISTINCT _partition_id AS partition FROM events
       WHERE (site_id, distinct_id_hash) IN (SELECT site_id, distinct_id_hash FROM squash_snapshot)`,
      new Map(),
    )
  ).map((row) => row.partition);
  for (const partition of partitions) {
    for (const table of ["events", ...EVENT_COPIES]) {
      await ch.command(
        `ALTER TABLE ${table} UPDATE person_id = dictGet('squash_dict', 'person_id', (site_id, distinct_id_hash))
         IN PARTITION ID '${partition.replace(/[^0-9A-Za-z_-]/g, "")}'
         WHERE dictHas('squash_dict', (site_id, distinct_id_hash))`,
        { settings: { mutations_sync: 2 } },
      );
    }
  }
  await ch.command(
    `ALTER TABLE person_overrides_pending DELETE
     WHERE (site_id, distinct_id_hash, version) IN (SELECT site_id, distinct_id_hash, version FROM squash_snapshot)`,
    { settings: { mutations_sync: 2 } },
  );
  await ch.command("TRUNCATE TABLE squash_snapshot");
  return { merges, partitions };
}
