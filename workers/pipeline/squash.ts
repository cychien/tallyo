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
 * 3. Partitions holding affected rows: SELECT DISTINCT _partition_id FROM events
 *    WHERE dictHas('squash_dict', (site_id, distinct_id_hash)).
 * 4. Per partition: UPDATE person_id = dictGet('squash_dict', 'person_id', (site_id, distinct_id_hash))
 *    as a lightweight update (patch parts, ClickHouse 26.x) or ALTER TABLE ... UPDATE ... IN
 *    PARTITION with mutations_sync = 2 where unsupported; only person_id is rewritten.
 * 5. DELETE FROM person_overrides_pending WHERE (site_id, distinct_id_hash, version) IN snapshot;
 *    a merge that arrived after the snapshot has another version and stays.
 * 6. TRUNCATE squash_snapshot.
 *
 * Idempotent: a run that dies at any step leaves pending rows in place and the next run reapplies
 * the same mapping. Concurrent runs are prevented by the cron spacing plus a check for running
 * mutations on `events` at step 1.
 */
export const SQUASH_GRACE_MS = 10 * 60 * 1000;

export interface SquashReport {
  readonly merges: number;
  readonly partitions: readonly string[];
}

export async function squash(ch: ClickHouseHttp, now: Date): Promise<SquashReport> {
  void ch;
  void now;
  throw new Error("not implemented");
}
