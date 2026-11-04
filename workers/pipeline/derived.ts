/**
 * Every ClickHouse table whose rows derive from events or describe a site's event data, with what
 * each needs from the jobs that change events after the fact. Materialized views fire on INSERT
 * only, so a merge, a retention cut and a site deletion reach a derived table only through these
 * jobs: `squash` and `enforceRetention` iterate this list and nothing else, so a new table cannot be
 * left out of a job by forgetting a second list. `site_usage_hourly` is billing, not analytics, and
 * is absent on purpose: billing counts late and deleted-site events in the period they arrived.
 * `site_policies` is the app's projection, which says a site is deleted; it is not removed here.
 */
export interface DerivedTable {
  readonly table: string;
  readonly time: TimeKeying;
  readonly identity: IdentityUpkeep;
}

/**
 * How a table's rows map to event time, which decides how retention removes them:
 * - `event_time`: per-site `DELETE ... WHERE <column> < cut` at the site's local-midnight cut, and
 *   UTC-month partitions dropped with the events' (same partition ids).
 * - `event_hour`: as `event_time` on an hour column, the cut floored to the hour.
 * - `earliest_retained`: one row per device holding its earliest `source` row, in a
 *   ReplacingMergeTree whose version falls with time, so deleting before the cut would lose the
 *   device's next retained row. Retention re-derives it from `source` instead, so the table always
 *   holds the oracle's earliest retained row.
 * - `ttl`: ages out by itself; removed early only with its site.
 * - `site_state`: no event time; removed only with its site.
 */
export type TimeKeying =
  | { readonly kind: "event_time"; readonly column: "timestamp" }
  | { readonly kind: "event_hour"; readonly column: "hour" }
  | { readonly kind: "earliest_retained"; readonly column: "first_seen"; readonly source: "session_entries" }
  | { readonly kind: "ttl" }
  | { readonly kind: "site_state" };

/**
 * How an identity merge reaches a table:
 * - `rewrite`: the squash rewrites these columns by mutation, per affected partition, to the merged
 *   person's values (squash_dict, squash_numbers_dict). Only for columns outside the sort key.
 * - `restamp`: as `rewrite`, and the squash recomputes the touch stamps of the merged and the
 *   credit-pending persons' rows.
 * - `none`: no person in the rows, or keyed by device.
 */
export type IdentityUpkeep =
  | { readonly kind: "rewrite"; readonly columns: readonly ("person_id" | "visitor_no")[] }
  | { readonly kind: "restamp"; readonly columns: readonly ("person_id" | "visitor_no")[] }
  | { readonly kind: "none" };

export const DERIVED_TABLES = [
  { table: "events", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "events_v2", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "restamp", columns: ["person_id", "visitor_no"] } },
  { table: "session_entries", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "session_hours", time: { kind: "event_hour", column: "hour" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "conversion_events", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "device_touches", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "recent_browser_events", time: { kind: "ttl" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "first_touch", time: { kind: "earliest_retained", column: "first_seen", source: "session_entries" }, identity: { kind: "none" } },
  { table: "visitor_numbers", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "session_numbers", time: { kind: "ttl" }, identity: { kind: "none" } },
  { table: "number_counters", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "history_session_numbers", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "number_aliases", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "credit_pending", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "order_events", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "site_extents", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "site_calendars", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "person_overrides", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "person_overrides_pending", time: { kind: "site_state" }, identity: { kind: "none" } },
] as const satisfies readonly DerivedTable[];

export type DerivedTableName = (typeof DERIVED_TABLES)[number]["table"];

/** The base event tables: `events` until the history backfill empties it, then `events_v2` alone. */
export const EVENT_TABLES = ["events", "events_v2"] as const satisfies readonly DerivedTableName[];

/** Tables whose person columns the squash rewrites, in the UTC-month partitions it finds on the event tables. */
export const REWRITTEN: readonly DerivedTable[] = DERIVED_TABLES.filter((entry: DerivedTable) => entry.identity.kind !== "none");

/** Tables retention cuts per site by event time and whose UTC-month partitions it drops with the events'. */
export const TIME_CUT: readonly DerivedTable[] = DERIVED_TABLES.filter(
  (entry: DerivedTable) => entry.time.kind === "event_time" || entry.time.kind === "event_hour",
);

/** Tables retention re-derives at the cut, after the time cuts of their sources. */
export const REDERIVED_AT_CUT: readonly DerivedTable[] = DERIVED_TABLES.filter((entry: DerivedTable) => entry.time.kind === "earliest_retained");

/** Every table holding a site's rows: what a deleted site is removed from. */
export const SITE_TABLES: readonly DerivedTable[] = DERIVED_TABLES;
