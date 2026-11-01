import type { FilterGroup, UtcWindow } from "../resolve.js";
import { groupPredicate } from "./predicates.js";
import { SITE_PARAM, type Sql, p, sql } from "./sql.js";

/**
 * The only way compiled SQL reads events. It reads the site's tenant view and resolves each
 * event's person through the pending overrides (C3), so no report can skip either:
 *
 *   SELECT e.*, if(pm.person_id = 0, e.person_id, pm.person_id) AS pid
 *   FROM site_events(site_id = {site_id:UInt32}) AS e
 *   LEFT JOIN site_overrides_pending(site_id = {site_id:UInt32}) AS pm
 *     ON pm.distinct_id_hash = e.distinct_id_hash
 *   WHERE e.timestamp >= {start} AND e.timestamp < {end} AND <selection>
 *
 * The join reads the 8-byte hash, never the distinct_id string (C3's point). ClickHouse moves the
 * WHERE into PREWHERE on the underlying table through the view.
 */
export interface EventsSourceOptions {
  readonly window: Pick<UtcWindow, "start" | "end">;
  /** Extra row predicate, such as `event IN (...)` to read only conversions and entries. */
  readonly where?: Sql | undefined;
  /** Session selection from the query's filters; omit to read every session. */
  readonly selection?: Selection | undefined;
  /** Columns the caller reads besides `pid`; fewer columns, fewer bytes from disk. */
  readonly columns: readonly Sql[];
}

export function eventsSource(options: EventsSourceOptions): Sql {
  void options;
  void SITE_PARAM;
  void p;
  void sql;
  throw new Error("not implemented");
}

/**
 * Which sessions the filters keep (D18), as SQL on an events row:
 * - session-level groups become a row predicate, exact because the value is on every event;
 * - event-level groups (page, event, hostname, property, geo) become `session_id IN (SELECT
 *   session_id FROM site_events(...) WHERE <window> AND <group>)`, one semi-join per group, so
 *   "page is /pricing" keeps whole sessions that viewed /pricing (D41).
 * The same selection feeds every report's visit metrics and the funnel's step-1 session; the
 * conversion side applies the session-level and geo groups to attributed values instead
 * (`lastNonDirectCredit`), which together make a filter mean the same thing everywhere (A10).
 */
export interface Selection {
  readonly predicate: Sql;
}

export function selectSessions(
  groups: readonly FilterGroup[],
  window: Pick<UtcWindow, "start" | "end">,
): Selection | undefined {
  // TODO: partition groups by dimension level; session -> AND of groupPredicate; event -> AND of
  // semi-joins.
  void groups;
  void window;
  void groupPredicate;
  throw new Error("not implemented");
}

/**
 * Each person's first touch over all history (first_touch table, per distinct id), resolved to
 * persons through the full override map, as `(pid, entry)` where `entry` is the first-touch tuple.
 * Restricted to `pids` when given (persons active in the window), which bounds the read by
 * activity instead of by all-time visitors (prototype section 9.6).
 */
export function firstTouchSource(pids?: Sql): Sql {
  // TODO:
  // SELECT pid, argMin(entry, first_seen) AS entry FROM
  //   (SELECT if(o.person_id = 0, f.distinct_id_hash, o.person_id) AS pid, f.first_seen, f.entry
  //    FROM site_first_touch(site_id = {site_id:UInt32}) AS f
  //    LEFT JOIN site_overrides_all(site_id = {site_id:UInt32}) AS o USING distinct_id_hash)
  // [WHERE pid IN (<pids>)] GROUP BY pid
  // Relies on the identity invariant in ingest/identity.ts: an unmerged distinct id's person id
  // equals its distinct_id_hash (both are cityHash64 of the distinct id).
  void pids;
  throw new Error("not implemented");
}

/**
 * D49 last non-direct, the one implementation used by rankings, A10's filtered conversion metrics
 * and funnel breakdowns. Each conversion is ASOF-joined to the person's latest non-Direct
 * session-entry row (a touch) at or before it, and takes the touch's columns when the touch is
 * within the lookback measured back from that conversion, else its own row's:
 *
 *   SELECT c.*, t.ts AS touch_ts,
 *          if(t.ts >= c.ts - INTERVAL {lookbackDays} DAY, t.<col>, c.<col>) AS credited_<col>, ...
 *   FROM (<conversions>) AS c
 *   ASOF LEFT JOIN (
 *     SELECT pid, timestamp AS ts, <columns> FROM <eventsSource over
 *       [window.start - lookbackDays, window.end) WHERE is_session_entry = 1
 *       AND session_entry_channel != 'Direct' [AND pid IN converting persons]>
 *   ) AS t ON c.pid = t.pid AND c.ts >= t.ts
 *
 * An unmatched conversion gets the default touch time (epoch), which fails the lookback test, so
 * it keeps its own value (Direct when its visit was Direct). Measured in prototype section 11: the
 * ASOF join replaces C3's per-person touch arrays, whose cost grew with the lookback.
 */
export interface LastNonDirectCreditOptions {
  readonly window: Pick<UtcWindow, "start" | "end">;
  readonly lookbackDays: number;
  /** The conversions to credit, a subquery yielding at least `pid` and `ts`. */
  readonly conversions: Sql;
  /** Columns read from the touch and credited: the ranking's dimension, or every filtered session-level and geo column. */
  readonly columns: readonly Sql[];
  /**
   * Read touches only of persons with a conversion in the window (semi-join). It pays when
   * converters are a minority (event and revenue matchers); a pageview matcher converts most
   * persons, where it costs more than it saves, so the compiler turns it off then.
   */
  readonly convertersOnly: boolean;
}

export function lastNonDirectCredit(options: LastNonDirectCreditOptions): Sql {
  void options;
  throw new Error("not implemented");
}
