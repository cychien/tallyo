export interface DerivedTable {
  readonly table: string;
  readonly time: TimeKeying;
  readonly identity: IdentityUpkeep;
}

export type TimeKeying =
  | { readonly kind: "event_time"; readonly column: "timestamp" }
  /** Keyed for lookups by another column, so not partitioned by month: the horizon deletes its rows. */
  | { readonly kind: "event_time_unpartitioned"; readonly column: "timestamp" }
  | { readonly kind: "event_hour"; readonly column: "hour" }
  | { readonly kind: "local_bucket"; readonly column: "bucket" }
  | { readonly kind: "earliest_retained"; readonly column: "first_seen"; readonly source: "session_entries" }
  | { readonly kind: "ttl" }
  | { readonly kind: "site_state" };

export type IdentityUpkeep =
  | { readonly kind: "rewrite"; readonly columns: readonly ("person_id" | "visitor_no")[] }
  | { readonly kind: "restamp"; readonly columns: readonly ("person_id" | "visitor_no")[] }
  | { readonly kind: "fold" }
  | { readonly kind: "none" };

export const DERIVED_TABLES = [
  { table: "events", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "events_v2", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "restamp", columns: ["person_id", "visitor_no"] } },
  { table: "session_entries", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "session_hours", time: { kind: "event_hour", column: "hour" }, identity: { kind: "rewrite", columns: ["person_id", "visitor_no"] } },
  { table: "conversion_events", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "device_touches", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "recent_browser_events", time: { kind: "ttl" }, identity: { kind: "rewrite", columns: ["person_id"] } },
  { table: "geo_mixed_rows", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "rewrite", columns: ["person_id", "visitor_no"] } },
  { table: "link_clicks", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "none" } },
  { table: "page_titles", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "visit_rollups", time: { kind: "local_bucket", column: "bucket" }, identity: { kind: "fold" } },
  { table: "credit_rollups", time: { kind: "local_bucket", column: "bucket" }, identity: { kind: "none" } },
  { table: "conversion_rollup_days", time: { kind: "local_bucket", column: "bucket" }, identity: { kind: "none" } },
  { table: "conversion_rollup_dirty", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "order_index", time: { kind: "event_time_unpartitioned", column: "timestamp" }, identity: { kind: "none" } },
  { table: "first_touch", time: { kind: "earliest_retained", column: "first_seen", source: "session_entries" }, identity: { kind: "none" } },
  { table: "visitor_numbers", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "session_numbers", time: { kind: "ttl" }, identity: { kind: "none" } },
  { table: "number_counters", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "number_tombstones", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "rollup_builds", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "rollup_build_chunks", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "history_session_numbers", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "number_aliases", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "credit_pending", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "order_events", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "site_extents", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "event_extents", time: { kind: "site_state" }, identity: { kind: "none" } },
  // Re-copied for an excluded person after a merge (squash), so not rewritten in place.
  { table: "excluded_events", time: { kind: "event_time", column: "timestamp" }, identity: { kind: "none" } },
  { table: "visitor_exclusions", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "exclusion_states", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "site_calendars", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "person_overrides", time: { kind: "site_state" }, identity: { kind: "none" } },
  { table: "person_overrides_pending", time: { kind: "site_state" }, identity: { kind: "none" } },
] as const satisfies readonly DerivedTable[];

export type DerivedTableName = (typeof DERIVED_TABLES)[number]["table"];

export const EVENT_TABLES = ["events", "events_v2"] as const satisfies readonly DerivedTableName[];

export const REWRITTEN: readonly DerivedTable[] = DERIVED_TABLES.filter(
  (entry: DerivedTable) => entry.identity.kind === "rewrite" || entry.identity.kind === "restamp",
);

export const FOLDED: readonly DerivedTable[] = DERIVED_TABLES.filter((entry: DerivedTable) => entry.identity.kind === "fold");

export const LOCAL_CUT: readonly DerivedTable[] = DERIVED_TABLES.filter((entry: DerivedTable) => entry.time.kind === "local_bucket");

export const TIME_CUT: readonly DerivedTable[] = DERIVED_TABLES.filter(
  (entry: DerivedTable) => entry.time.kind === "event_time" || entry.time.kind === "event_hour",
);

export const UNPARTITIONED_TIME_CUT: readonly DerivedTable[] = DERIVED_TABLES.filter((entry: DerivedTable) => entry.time.kind === "event_time_unpartitioned");

export const REDERIVED_AT_CUT: readonly DerivedTable[] = DERIVED_TABLES.filter((entry: DerivedTable) => entry.time.kind === "earliest_retained");

export const SITE_TABLES: readonly DerivedTable[] = DERIVED_TABLES;
