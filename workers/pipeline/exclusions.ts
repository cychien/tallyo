import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { markConversionDays } from "./conversions.js";

/**
 * Visitor exclusions (排除訪客) as the rollups need them. Visit rollups count everyone, and a read
 * subtracts the excluded people's rows, which `excluded_events` copies: here for the history, by
 * `excluded_events_mv` for what arrives after. Conversion rollups leave excluded people out as they
 * build, so an exclusion or a restore marks that person's conversion days for rebuilding.
 * `exclusion_states` records each state applied; until it is, the app reads the site from rows.
 */

const COPIED = [
  "site_id",
  "event_id",
  "timestamp",
  "distinct_id_hash",
  "visitor_no",
  "session_no",
  "is_session_entry",
  "event",
  "hostname",
  "url_path",
  "session_entry_channel",
  "session_entry_referrer_domain",
  "session_entry_utm_source",
  "session_entry_utm_medium",
  "session_entry_utm_campaign",
  "session_entry_utm_content",
  "session_entry_utm_term",
  "session_entry_keyword",
  "session_landing_page",
  "country",
  "region",
  "city",
] as const;

/** Copies the rows of `persons` (a query of `site_id, person_id`) into `excluded_events`; a row copied twice is one row there. */
export async function copyExcludedRows(ch: ClickHouseHttp, persons: string): Promise<void> {
  await ch.command(
    `INSERT INTO excluded_events (${COPIED.join(", ")}, person_id)
     SELECT ${COPIED.map((column) => `e.${column} AS ${column}`).join(", ")}, e.person_id AS person_id FROM events_v2 AS e
     WHERE e.site_id IN (SELECT site_id FROM (${persons})) AND (e.site_id, e.person_id) IN (${persons})`,
    { settings: { max_execution_time: 0 } },
  );
}

/**
 * Copies, under the excluded person, the rows of devices merged into one that the squash has not
 * restamped yet and whose rows are not copied: they keep their old person id until it does.
 */
async function copyMergingDevices(ch: ClickHouseHttp): Promise<number> {
  const devices = `SELECT site_id, distinct_id_hash, person_id FROM (
      SELECT site_id, distinct_id_hash, argMax(person_id, version) AS person_id FROM person_overrides_pending GROUP BY site_id, distinct_id_hash)
    WHERE dictHas('excluded_persons_dict', (toUInt64(site_id), person_id))
      AND (site_id, distinct_id_hash) NOT IN (SELECT DISTINCT site_id, distinct_id_hash FROM excluded_events)`;
  const [found] = await ch.select<{ n: string }>(`SELECT count() AS n FROM (${devices})`, new Map());
  if (Number(found?.n ?? 0) === 0) return 0;
  await ch.command(
    `INSERT INTO excluded_events (${COPIED.join(", ")}, person_id)
     SELECT ${COPIED.map((column) => `e.${column} AS ${column}`).join(", ")}, d.person_id AS person_id FROM events_v2 AS e
     INNER JOIN (${devices}) AS d ON d.site_id = e.site_id AND d.distinct_id_hash = e.distinct_id_hash
     WHERE e.site_id IN (SELECT site_id FROM (${devices}))`,
    { settings: { max_execution_time: 0 } },
  );
  return Number(found!.n);
}

export interface ExclusionReport {
  readonly applied: number;
  /** Devices of excluded people, merged but not restamped yet, whose rows this run copied. */
  readonly merging: number;
}

/** Applies every exclusion and restore ClickHouse holds that is not applied yet. */
export async function applyExclusions(ch: ClickHouseHttp, now: Date): Promise<ExclusionReport> {
  const pending = await ch.select<{ site_id: number; person_id: string; version: string; excluded: number }>(
    `SELECT site_id, toString(person_id) AS person_id, toString(version) AS version, excluded FROM visitor_exclusions FINAL
     WHERE (site_id, person_id, version) NOT IN (SELECT site_id, person_id, version FROM exclusion_states)`,
    new Map(),
  );
  if (pending.length === 0) return { applied: 0, merging: await copyMergingDevices(ch) };
  // The view copies new rows of whoever the dictionary holds; reload it before copying the history so no row falls between.
  await ch.command("SYSTEM RELOAD DICTIONARY excluded_persons_dict");
  const tuples = (rows: typeof pending) => rows.map((row) => `(${Number(row.site_id)}, toUInt64(${BigInt(row.person_id)}))`).join(", ");
  const persons = (rows: typeof pending) => `SELECT tupleElement(t, 1) AS site_id, tupleElement(t, 2) AS person_id FROM (SELECT arrayJoin([${tuples(rows)}]) AS t)`;
  const excluded = pending.filter((row) => Number(row.excluded) === 1);
  if (excluded.length > 0) await copyExcludedRows(ch, persons(excluded));
  const sites = [...new Set(pending.map((row) => Number(row.site_id)))];
  await markConversionDays(
    ch,
    `site_id IN (${sites.join(", ")}) AND ((site_id, person_id) IN (${persons(pending)}) OR (site_id, distinct_id_hash) IN (
      SELECT site_id, distinct_id_hash FROM person_overrides_pending WHERE (site_id, person_id) IN (${persons(pending)})))`,
    "exclusion",
    now,
  );
  const merging = await copyMergingDevices(ch);
  await ch.insert(
    "exclusion_states",
    pending.map((row) => ({ site_id: Number(row.site_id), person_id: row.person_id, version: row.version, excluded: Number(row.excluded), applied_at: instant(now) })),
  );
  return { applied: pending.length, merging };
}

function instant(at: Date): string {
  return at.toISOString().replace("T", " ").replace("Z", "");
}
