import type { EventColumn } from "../../clickhouse/tables.js";
import { DIRECT } from "../../ingest/index.js";
import { dimensionParts, type FirstTouchField, supportsFirstTouch } from "../catalog.js";
import type { FilterGroup, ResolvedDimension, UtcWindow } from "../resolve.js";
import { and, carries, dimensionExpr, groupPredicate, qualifiedValue } from "./predicates.js";
import { canonicalSession, join, p, PENDING_HASHES, PENDING_PERSONS, raw, SITE_PARAM, type SharedSubqueries, type Sql, sql } from "./sql.js";

/**
 * The only way compiled SQL reads events. It reads the site's tenant view and resolves each
 * event's person through the pending overrides (C3), so no report can skip either:
 *
 *   SELECT <columns>, transform(e.distinct_id_hash, <pending hashes>, <pending persons>, e.person_id) AS pid
 *   FROM site_events(site_id = {site_id:UInt32}) AS e
 *   WHERE e.timestamp >= {start} AND e.timestamp < {end} AND <where>
 *
 * The pending overrides are two scalars of the statement (`tenantQuery` defines them), evaluated once
 * into constant arrays that `transform` hashes once, so a row costs one probe instead of a join.
 * It reads the 8-byte hash, never the distinct_id string (C3's point).
 */
export interface EventsSourceOptions {
  readonly window: Pick<UtcWindow, "start" | "end">;
  /** Extra row predicate, such as `event IN (...)` to read only conversions and entries. */
  readonly where?: Sql | undefined;
  /** Columns the caller reads besides `pid`; fewer columns, fewer bytes from disk. */
  readonly columns: readonly Sql[];
}

export function eventsSource(options: EventsSourceOptions): Sql {
  return rowsSource(EVENTS, options);
}

/**
 * The same read over the session-entry rows only (`session_entries`, a narrow copy of the events
 * with `is_session_entry = 1`): the columns of a credited dimension, geo and `properties` included.
 */
export function sessionEntriesSource(options: EventsSourceOptions): Sql {
  return rowsSource({ view: "site_session_entries", time: "timestamp" }, options);
}

/** A view of event-shaped rows, and its time column (`hour` on session_hours: the hour a row covers). */
export interface RowSource {
  readonly view: "site_events" | "site_events_v2" | "site_session_entries" | "site_session_hours" | "site_conversion_events";
  readonly time: "timestamp" | "hour";
}

export const EVENTS: RowSource = { view: "site_events", time: "timestamp" };
/** The re-sorted events with their stored touches; holds a site's whole history once it is ready for rollups. */
export const EVENTS_V2: RowSource = { view: "site_events_v2", time: "timestamp" };
/**
 * The events aggregated per session, distinct id, hour and session-level and geo values, with
 * `pageviews` per row (0007_session_hours.sql). A window read from it starts and ends on whole hours.
 */
export const SESSION_HOURS: RowSource = { view: "site_session_hours", time: "hour" };
/**
 * The events that are not pageviews plus every row with an order, with the columns of a goal, an
 * order and a credited dimension (0008_conversion_events.sql).
 */
export const CONVERSION_EVENTS: RowSource = { view: "site_conversion_events", time: "timestamp" };

const SESSION_HOURS_COLUMNS: ReadonlySet<string> = new Set<EventColumn>([
  "session_entry_channel",
  "session_entry_referrer_domain",
  "session_entry_utm_source",
  "session_entry_utm_medium",
  "session_entry_utm_campaign",
  "session_entry_utm_content",
  "session_entry_utm_term",
  "session_entry_keyword",
  "session_landing_page",
  "session_entry_link",
  "session_browser",
  "session_os",
  "session_device",
  "country",
  "region",
  "city",
]);

/** Whether session_hours stores the dimension's columns (every session-level dimension and geo). */
export function inSessionHours(dimension: ResolvedDimension): boolean {
  return dimension.kind === "builtin" && dimensionParts(dimension.spec).every((part) => SESSION_HOURS_COLUMNS.has(part.column));
}

/** A row holding an event besides its session's entry, as the source records it (0020_bounce.sql). */
export function continuedRow(source: RowSource, alias = "e"): Sql {
  return raw(source === SESSION_HOURS ? `${alias}.continued = 1` : `${alias}.is_session_entry = 0`);
}

/**
 * The window's sessions with an event besides their entry: a session of the window that is not
 * among them bounced. As ids, or past ROWS_MAX_DAYS as one bitmap of canonical session numbers.
 */
export function continuedSessions(source: RowSource, window: Pick<UtcWindow, "start" | "end">, numbered: boolean): Sql {
  const rows = sql`FROM ${raw(source.view)}(site_id = ${SITE_PARAM}) AS e WHERE ${and([windowPredicate(window, "e", source.time), continuedRow(source)])}`;
  return numbered
    ? sql`SELECT groupBitmapState(${canonicalSession(raw("e.session_no"))}) ${rows} AND e.session_no != 0`
    : sql`SELECT e.session_id ${rows}`;
}

/** `eventsSource` over any `RowSource`. */
export function rowsSource(source: RowSource, options: EventsSourceOptions): Sql {
  return sql`SELECT ${join([...options.columns, PID], ", ")}
FROM ${raw(source.view)}(site_id = ${SITE_PARAM}) AS e
WHERE ${windowPredicate(options.window, "e", source.time)}${options.where ? sql` AND ${options.where}` : raw("")}`;
}

const PID = sql`transform(e.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, e.person_id) AS pid`;

export function windowPredicate(window: Pick<UtcWindow, "start" | "end">, alias = "e", time: RowSource["time"] = "timestamp"): Sql {
  const column = raw(`${alias}.${time}`);
  return sql`${column} >= ${p.instant(window.start)} AND ${column} < ${p.instant(window.end)}`;
}

/**
 * Sessions that contain an event matching every event-level group (D41): one semi-join per group
 * on the window's rows carrying the dimension. `undefined` when there are none. With `shared`, each
 * group's session set is computed once for every statement part that selects by it.
 */
export function eventSelection(
  groups: readonly FilterGroup[],
  window: Pick<UtcWindow, "start" | "end">,
  alias = "e",
  shared?: SharedSubqueries,
  source: RowSource = EVENTS,
  numbered = false,
): Sql | undefined {
  if (groups.length === 0) return undefined;
  if (numbered) return numberedSelection(groups, window, alias, shared, source === EVENTS ? EVENTS_V2 : source);
  return and(
    groups.map((group) => {
      const sessions = sql`SELECT e.session_id AS session_id FROM ${raw(source.view)}(site_id = ${SITE_PARAM}) AS e WHERE ${and([
        windowPredicate(window, "e", source.time),
        carries(group.dimension),
        groupPredicate(group, dimensionExpr(group.dimension)),
      ])}`;
      const set = shared ? sql`SELECT session_id FROM ${shared.share(group, sessions)}` : sessions;
      return sql`${raw(alias === "" ? "session_id" : `${alias}.session_id`)} IN (${set})`;
    }),
  );
}

/**
 * Which sessions the filters keep for visit metrics (D18), as SQL on a row of `options.source`
 * (semi-joins read the same source), for the models that read a session's own values (converting
 * session, last non-direct):
 * - session-level groups become a row predicate, exact because the value is on every event;
 * - event-level groups (page, event, hostname, property, geo) become semi-joins (D41).
 * Under first touch, the attributed groups (session-level and geo) select persons by their
 * first-touch values instead; the compiler applies those after joining `firstTouchSource`.
 */
export interface Selection {
  readonly predicate: Sql;
}

export function selectSessions(
  groups: readonly FilterGroup[],
  window: Pick<UtcWindow, "start" | "end">,
  options: { readonly firstTouch: boolean; readonly source: RowSource; readonly numbered?: boolean },
  shared?: SharedSubqueries,
): Selection | undefined {
  const sessionGroups = groups.filter((group) => isSessionLevel(group.dimension));
  const eventGroups = groups.filter(
    (group) => !isSessionLevel(group.dimension) && !(options.firstTouch && attributedFilter(group.dimension)),
  );
  const parts = [
    ...(options.firstTouch ? [] : sessionGroups.map((group) => groupPredicate(group, dimensionExpr(group.dimension)))),
    eventSelection(eventGroups, window, "e", shared, options.source, options.numbered),
  ].filter((part): part is Sql => part !== undefined);
  return parts.length === 0 ? undefined : { predicate: and(parts) };
}

/**
 * `eventSelection` by session number, for a long window: each group's sessions as one bitmap of
 * canonical session numbers, a constant of the statement, so a selection of millions of sessions
 * costs a few megabytes instead of a hash set of ids.
 */
function numberedSelection(groups: readonly FilterGroup[], window: Pick<UtcWindow, "start" | "end">, alias: string, shared: SharedSubqueries | undefined, source: RowSource): Sql {
  const column = raw(alias === "" ? "session_no" : `${alias}.session_no`);
  return and(
    groups.map((group) => {
      const from = source === SESSION_HOURS && !inSessionHours(group.dimension) ? EVENTS_V2 : source;
      const sessions = sql`SELECT groupBitmapState(${canonicalSession(raw("e.session_no"))}) AS sessions FROM ${raw(from.view)}(site_id = ${SITE_PARAM}) AS e WHERE ${and([
        windowPredicate(window, "e", from.time),
        carries(group.dimension),
        groupPredicate(group, dimensionExpr(group.dimension)),
        raw("e.session_no != 0"),
        from === EVENTS_V2 ? knownPaths(group) : undefined,
      ])}`;
      const set = shared ? sql`(SELECT sessions FROM ${shared.share(`numbered:${JSON.stringify(group)}:${from.view}`, sessions)})` : sql`(${sessions})`;
      return sql`bitmapContains(${set}, ${canonicalSession(column)})`;
    }),
  );
}

/**
 * For a page group, the site's pages that pass it, from the page slice of the visit rollups (every
 * stored pageview's path is there): a sort-key set on events_v2, so a `contains` reads the matching
 * pages' rows instead of every page's path. The group still applies to each row.
 */
function knownPaths(group: FilterGroup): Sql | undefined {
  if (group.dimension.kind !== "builtin" || group.dimension.key !== "page") return undefined;
  return sql`e.url_path IN (SELECT DISTINCT value FROM site_visit_rollups(site_id = ${SITE_PARAM}) WHERE dim = 'page' AND fdim = '' AND ${groupPredicate(group, raw("value"))})`;
}

export function isSessionLevel(dimension: ResolvedDimension): boolean {
  return dimension.kind === "builtin" && dimension.spec.level === "session";
}

/** Session-level dimensions and geo are read through the attribution model on the conversion side (A10). */
export function attributedFilter(dimension: ResolvedDimension): boolean {
  return dimension.kind === "builtin" && supportsFirstTouch(dimension.spec);
}

/** The first-touch fields a dimension's value is read from. */
export function firstTouchFieldsOf(dimension: ResolvedDimension): readonly FirstTouchField[] {
  if (!attributedFilter(dimension) || dimension.kind !== "builtin") throw new Error(`The first-touch tuple does not record ${dimension.key}`);
  return dimensionParts(dimension.spec).map((part) => part.firstTouch!);
}

/**
 * Each person's first touch over all history (first_touch table, per distinct id), resolved to
 * persons through the full override map, as `(pid, <field>...)` for the fields a report names.
 * With `pids`, only for those persons: the read is restricted, by the first_touch primary key, to
 * their ids (other devices included). That pays for a small set (converters); for a window's
 * visitors, most of the site's persons, reading every id is cheaper than building the set.
 * Relies on the identity invariant in ingest/identity.ts: an unmerged distinct id's person id
 * equals its distinct_id_hash (both are cityHash64 of the distinct id).
 */
export function firstTouchSource(fields: readonly FirstTouchField[], pids?: Sql): Sql {
  // A person's ids are the person key itself (its hash is the person id) and every id merged into it.
  const ids =
    pids &&
    sql`SELECT pid FROM (${pids})
    UNION ALL SELECT oa.distinct_id_hash FROM site_overrides_all(site_id = ${SITE_PARAM}) AS oa WHERE oa.person_id IN (SELECT pid FROM (${pids}))`;
  const touches = ids
    ? sql`(SELECT * FROM site_first_touch(site_id = ${SITE_PARAM}) WHERE distinct_id_hash IN (${ids}))`
    : sql`site_first_touch(site_id = ${SITE_PARAM})`;
  const unique = [...new Set(fields)];
  return sql`SELECT pid${raw(unique.map((field) => `, argMin(${field}, first_seen) AS ${field}`).join(""))} FROM (
  SELECT if(o.person_id = 0, f.distinct_id_hash, o.person_id) AS pid, f.first_seen AS first_seen${raw(unique.map((field) => `, f.${field} AS ${field}`).join(""))}
  FROM ${touches} AS f
  LEFT JOIN site_overrides_all(site_id = ${SITE_PARAM}) AS o ON o.distinct_id_hash = f.distinct_id_hash
)
GROUP BY pid`;
}

/** A dimension's value read from a joined `firstTouchSource`, as text. */
export function firstTouchValue(dimension: ResolvedDimension, alias = "ft"): Sql {
  const fields = firstTouchFieldsOf(dimension).map((field) => raw(`toString(${alias}.${field})`));
  return fields.length === 1 ? fields[0]! : qualifiedValue(fields[0]!, fields[1]!);
}

/**
 * D49 last non-direct, the one implementation used by rankings, A10's filtered conversion metrics
 * and funnel breakdowns. Each conversion is ASOF-joined to the person's latest non-Direct
 * session-entry row (a touch) at or before it, and takes the touch's columns when the touch is
 * within the lookback measured back from that conversion, else its own row's.
 *
 * `conversions` yields `pid`, `ts` and, for every credited column `k`, `own_k`; the result adds
 * `cr_k` (the credited value) and `has_touch`. An unmatched conversion gets the default touch time
 * (epoch), which fails the lookback test, so it keeps its own value.
 */
export interface LastNonDirectCreditOptions {
  readonly window: Pick<UtcWindow, "start" | "end">;
  readonly lookbackDays: number;
  /** The conversions to credit, a subquery yielding `pid`, `ts` and `own_<name>` per column. */
  readonly conversions: Sql;
  /** Credited columns by name, with the expression that reads each from a session-entry row. */
  readonly columns: readonly { readonly name: string; readonly expr: Sql }[];
  /** Columns of the conversion rows to carry through unchanged. */
  readonly passthrough: readonly string[];
  /**
   * Read touches only of persons with a conversion in the window (semi-join). It pays when
   * converters are a minority (event and revenue matchers); a pageview matcher converts most
   * persons, where it costs more than it saves, so the compiler turns it off then.
   */
  readonly convertersOnly: boolean;
  /** A constant of the statement that, when false, leaves no touch to read. */
  readonly touchesWhen?: Sql | undefined;
  readonly creditedWhere?: string | undefined;
}

/** A person id no row carries (cityHash64 of a person key is never 0 in practice), so a row keyed by it joins no touch. */
const NO_PERSON = "toUInt64(0)";

export function lastNonDirectCredit(options: LastNonDirectCreditOptions): Sql {
  const lookbackStart = new Date(options.window.start.getTime() - options.lookbackDays * 86_400_000);
  const touches = sessionEntriesSource({
    window: { start: lookbackStart, end: options.window.end },
    columns: [raw("e.timestamp AS ts"), ...options.columns.map((column) => sql`${column.expr} AS t_${raw(column.name)}`)],
    where: options.touchesWhen ? sql`e.session_entry_channel != ${p.string(DIRECT)} AND ${options.touchesWhen}` : sql`e.session_entry_channel != ${p.string(DIRECT)}`,
  });
  const restricted = options.convertersOnly ? sql`SELECT * FROM (${touches}) WHERE pid IN (SELECT pid FROM (${options.conversions}))` : touches;
  const inLookback = sql`t.ts >= c.ts - INTERVAL ${p.uint32(options.lookbackDays)} DAY`;
  return sql`SELECT ${join(
    [
      ...options.passthrough.map((name) => raw(`c.${name} AS ${name}`)),
      ...options.columns.map((column) => sql`if(${inLookback}, t.t_${raw(column.name)}, c.own_${raw(column.name)}) AS cr_${raw(column.name)}`),
      sql`${inLookback} AS has_touch`,
    ],
    ", ",
  )}
FROM (${options.creditedWhere ? sql`SELECT *, if(${raw(options.creditedWhere)}, pid, ${raw(NO_PERSON)}) AS credit_pid FROM (${options.conversions})` : options.conversions}) AS c
ASOF LEFT JOIN (${restricted}) AS t ON ${raw(options.creditedWhere ? "c.credit_pid" : "c.pid")} = t.pid AND c.ts >= t.ts`;
}
