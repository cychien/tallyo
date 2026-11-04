import { addDays } from "../../ingest/index.js";
import { CONVERSION_ROW_BRANCHES, creditDaysSelect, CREDITED_COLUMNS } from "../../clickhouse/conversion-days.js";
import type { ConversionRollupPlan } from "../plan.js";
import type { ResolvedQuery } from "../resolve.js";
import { groupPredicate } from "./predicates.js";
import { join, p, PENDING_HASHES, PENDING_PERSONS, raw, scalar, type SharedSubqueries, SITE_PARAM, type Sql, sql, visitorsOf } from "./sql.js";

/**
 * Which days of a long window the conversion rollups answer, read before the report so the report
 * carries it as constants: the analyzer copies a WITH scalar's dependencies at every reference, so
 * coverage derived inside the report grows it exponentially.
 */
export interface ConversionCoverage {
  readonly mergedDevices: readonly string[];
  readonly staleDevices: readonly string[];
  readonly stalePersons: readonly string[];
  readonly staleFrom: readonly string[];
  readonly coveredDays: readonly string[];
  readonly computedDays: readonly string[];
  /** Months with a valid month row whose every day is covered and inside the window. */
  readonly wholeMonths: readonly string[];
}

/** One part of the coverage read; the parts run in parallel, each filling its own column. */
export interface CoverageRow {
  readonly part: "merged" | "stale" | "covered" | "pending" | "months";
  readonly devices: readonly string[];
  readonly persons: readonly string[];
  readonly since: readonly string[];
  readonly days: readonly string[];
}

const LOCAL_DAY = (time: string) =>
  raw(`toDate(toDateTime(${time}, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64({site_id:UInt32}), toDateTime(${time}, 'UTC'), toInt32(0))), 'UTC')`);

function conversionRows(where: Sql): Sql {
  return sql`(${join(CONVERSION_ROW_BRANCHES.map((branch) => sql`SELECT * FROM site_events_v2(site_id = ${SITE_PARAM}) AS e WHERE ${raw(branch)} AND ${where}`), " UNION ALL ")})`;
}

export interface PendingDevices {
  readonly merged: Sql;
  readonly stale: Sql;
  readonly persons: Sql;
  readonly from: Sql;
}

/** The devices whose stamped credit may be stale, as scalars of the statement. */
export function pendingDevices(): PendingDevices {
  const mergedPersons = `SELECT person_id FROM site_overrides_pending(site_id = ${SITE_PARAM.text}) WHERE person_id != 0`;
  const stalePending = `SELECT person_id, stale_from FROM site_credit_pending(site_id = ${SITE_PARAM.text}) ORDER BY person_id`;
  const stale = scalar("cov_stale", raw(`SELECT (groupArray(person_id), groupArray(stale_from)) FROM (${stalePending})`));
  return {
    merged: scalar(
      "cov_merged_devices",
      raw(`SELECT groupArray(DISTINCT h) FROM (
        SELECT distinct_id_hash AS h FROM site_overrides_pending(site_id = ${SITE_PARAM.text})
        UNION ALL SELECT person_id AS h FROM (${mergedPersons})
        UNION ALL SELECT distinct_id_hash AS h FROM site_overrides_all(site_id = ${SITE_PARAM.text}) WHERE person_id IN (${mergedPersons}))`),
    ),
    stale: scalar(
      "cov_stale_devices",
      raw(`SELECT groupArray(DISTINCT h) FROM (
        SELECT person_id AS h FROM site_credit_pending(site_id = ${SITE_PARAM.text})
        UNION ALL SELECT distinct_id_hash AS h FROM site_overrides_all(site_id = ${SITE_PARAM.text}) WHERE person_id IN (SELECT person_id FROM site_credit_pending(site_id = ${SITE_PARAM.text})))`),
    ),
    persons: sql`${stale}.1`,
    from: sql`${stale}.2`,
  };
}

/** Whether any device's stamped credit may be stale: false, it lets a statement skip the touches read. */
export function anyPending(devices: PendingDevices): Sql {
  return sql`(length(${devices.merged}) + length(${devices.stale}) > 0)`;
}

/** Rows whose stored credit may be stale: a pending merge's devices, and a credit-pending person's rows from its new touch on. */
export function pendingRow(alias: string, devices: PendingDevices): Sql {
  const pid = sql`transform(${raw(alias)}.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, ${raw(alias)}.person_id)`;
  return sql`(${raw(alias)}.distinct_id_hash IN (SELECT arrayJoin(${devices.merged})) OR (${raw(alias)}.distinct_id_hash IN (SELECT arrayJoin(${devices.stale}))
      AND ${raw(alias)}.timestamp >= transform(${pid}, ${devices.persons}, ${devices.from}, toDateTime64('2200-01-01 00:00:00', 3, 'UTC'))))`;
}

/**
 * The coverage read, as independent parts in parallel. A late earlier row of an order moves where
 * the order's later rows count; the builder marks those days within its run (markRekeyedDays), so
 * the read needs no order lookup.
 */
export function conversionCoverageQuery(query: ResolvedQuery, plan: ConversionRollupPlan): Sql {
  const from = p.string(query.window.dates.from);
  const to = p.string(query.window.dates.to);
  const window = sql`e.timestamp >= ${p.instant(query.window.start)} AND e.timestamp < ${p.instant(query.window.end)}`;
  const gen = p.uint32(plan.gen);
  const devices = pendingDevices();
  const part = (name: CoverageRow["part"], columns: { devices?: Sql; persons?: Sql; since?: Sql; days?: Sql }, rest: Sql) =>
    sql`SELECT '${raw(name)}' AS part, ${columns.devices ?? raw("CAST([], 'Array(UInt64)')")} AS devices, ${columns.persons ?? raw("CAST([], 'Array(UInt64)')")} AS persons,
      ${columns.since ?? raw("CAST([], 'Array(DateTime64(3, \\'UTC\\'))')")} AS since, ${columns.days ?? raw("CAST([], 'Array(Date)')")} AS days ${rest}`;
  return join(
    [
      part("merged", { devices: devices.merged }, raw("")),
      part("stale", { devices: devices.stale, persons: sql`${devices.persons}`, since: sql`${devices.from}` }, raw("")),
      part("covered", { days: raw("groupArray(day)") }, sql`FROM site_conversion_coverage(site_id = ${SITE_PARAM}) WHERE tz_gen = ${gen} AND day BETWEEN toDate(${from}) AND toDate(${to})`),
      part("pending", { days: sql`groupArray(DISTINCT ${LOCAL_DAY("e.timestamp")})` }, sql`FROM ${conversionRows(sql`${window} AND ${pendingRow("e", devices)}`)} AS e`),
      part("months", { days: raw("groupArray(month)") }, sql`FROM site_conversion_months(site_id = ${SITE_PARAM}) WHERE tz_gen = ${gen} AND month >= toDate(${from}) AND month <= toDate(${to})`),
    ],
    "\nUNION ALL\n",
  );
}

export function coverageOf(query: ResolvedQuery, rows: readonly CoverageRow[]): ConversionCoverage {
  const of = (name: CoverageRow["part"]) => rows.find((row) => row.part === name);
  const windowDays = daysBetween(query.window.dates.from, query.window.dates.to);
  const pending = new Set(of("pending")?.days ?? []);
  const built = new Set((of("covered")?.days ?? []).filter((day) => !pending.has(day)));
  const coveredDays = windowDays.filter((day) => built.has(day));
  const computedDays = windowDays.filter((day) => !built.has(day));
  const wholeMonths = (of("months")?.days ?? []).filter((month) => {
    const days = daysBetween(month, lastDayOfMonth(month));
    return days[0]! >= query.window.dates.from && days.at(-1)! <= query.window.dates.to && days.every((day) => built.has(day));
  });
  return {
    mergedDevices: of("merged")?.devices ?? [],
    staleDevices: of("stale")?.devices ?? [],
    stalePersons: of("stale")?.persons ?? [],
    staleFrom: of("stale")?.since ?? [],
    coveredDays,
    computedDays,
    wholeMonths,
  };
}

/** Every day computed from rows: correct with no coverage read, for a statement compiled before its coverage is known. */
export function uncovered(query: ResolvedQuery): ConversionCoverage {
  return coverageOf(query, []);
}

function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

function lastDayOfMonth(month: string): string {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year!, index!, 0)).toISOString().slice(0, 10);
}

/** The months and instants that hold the given local days under any UTC offset, for pruning only. */
function localDaysSpan(days: readonly string[]): { readonly months: readonly number[]; readonly start: Date; readonly end: Date } {
  if (days.length === 0) return { months: [], start: new Date(0), end: new Date(0) };
  const months = new Set(days.flatMap((day) => [addDays(day, -1), day, addDays(day, 1)].map((near) => Number(near.slice(0, 7).replace("-", "")))));
  const first = Date.parse(`${days[0]}T00:00:00Z`) - 14 * 3_600_000;
  const last = Date.parse(`${addDays(days.at(-1)!, 1)}T00:00:00Z`) + 12 * 3_600_000;
  return { months: [...months].sort((a, b) => a - b), start: new Date(first), end: new Date(last) };
}

export function rollupConversionSide(
  query: ResolvedQuery,
  plan: ConversionRollupPlan,
  coverage: ConversionCoverage,
  shape: { readonly kind: "trend" | "ranking"; readonly bucket: (day: Sql) => Sql; readonly months: boolean },
  shared: SharedSubqueries,
): Sql {
  const from = p.string(query.window.dates.from);
  const to = p.string(query.window.dates.to);
  const start = p.instant(query.window.start);
  const end = p.instant(query.window.end);
  const gen = p.uint32(plan.gen);
  const window = sql`e.timestamp >= ${start} AND e.timestamp < ${end}`;
  const devices: PendingDevices = {
    merged: sql`${p.uint64s(coverage.mergedDevices)}`,
    stale: sql`${p.uint64s(coverage.staleDevices)}`,
    persons: sql`${p.uint64s(coverage.stalePersons)}`,
    from: sql`${p.instants(coverage.staleFrom)}`,
  };
  const pendingDevices = sql`arrayConcat(${devices.merged}, ${devices.stale})`;
  const coveredDays = sql`${p.dates(coverage.coveredDays)}`;
  const wholeMonths = sql`${p.dates(shape.months ? coverage.wholeMonths : [])}`;
  const span = localDaysSpan(coverage.computedDays);
  const computedWindow = sql`${window} AND has(${p.uint32s(span.months)}, toYYYYMM(e.timestamp)) AND e.timestamp >= ${p.instant(span.start)} AND e.timestamp < ${p.instant(span.end)}`;

  const own = Object.values(CREDITED_COLUMNS).map(([column]) => column);
  const touch = Object.values(CREDITED_COLUMNS).map(([, column]) => column);
  const columns = ["timestamp", "event_id", "event", "order_id", "revenue", "currency", "visitor_no", "session_id", ...own];
  const pending = coverage.mergedDevices.length > 0 || coverage.staleDevices.length > 0;
  const stored = sql`SELECT ${raw([...columns, "touch_kind", "touch_age_ms", ...touch].map((column) => `e.${column} AS ${column}`).join(", "))}
    FROM ${conversionRows(pending ? sql`${computedWindow} AND NOT ${pendingRow("e", devices)}` : computedWindow)} AS e`;
  const touches = sql`SELECT transform(t.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, t.person_id) AS pid, t.timestamp AS ts, t.session_id AS touch_session,
      ${raw(Object.values(CREDITED_COLUMNS).map(([column], index) => `toString(t.${["channel", "referrer_domain", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "keyword", "landing_page", "country", "region", "city"][index]}) AS t_${column}`).join(", "))}
    FROM site_device_touches(site_id = ${SITE_PARAM}) AS t
    WHERE t.distinct_id_hash IN (SELECT arrayJoin(${pendingDevices})) AND t.timestamp < ${end}`;
  const same = own.map((column) => `toString(r.${column}) = c.t_${column}`).join(" AND ");
  const restamped = sql`SELECT ${raw(columns.map((column) => `r.${column} AS ${column}`).join(", "))},
      multiIf(c.ts = toDateTime64(0, 3, 'UTC'), 'none', c.touch_session = r.session_id AND ${raw(same)}, 'same', 'other') AS touch_kind,
      if(c.ts = toDateTime64(0, 3, 'UTC'), toUInt64(0), toUInt64(toUnixTimestamp64Milli(r.timestamp) - toUnixTimestamp64Milli(c.ts))) AS touch_age_ms,
      ${raw(own.map((column, index) => `c.t_${column} AS ${touch[index]}`).join(", "))}
    FROM (SELECT e.*, transform(e.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, e.person_id) AS pid
          FROM ${conversionRows(sql`${computedWindow} AND e.distinct_id_hash IN (SELECT arrayJoin(${pendingDevices})) AND ${pendingRow("e", devices)}`)} AS e) AS r
    ASOF LEFT JOIN (${touches}) AS c ON r.pid = c.pid AND r.timestamp >= c.ts`;

  const computedCredit = raw(
    creditDaysSelect({
      events: "__EVENTS__",
      orderIndex: "site_order_index(site_id = {site_id:UInt32})",
      site: "{site_id:UInt32}",
      start: "__START__",
      end: "__END__",
      days: "NOT has(__COVERED__, day)",
      slices: [{ model: plan.model, dim: plan.dim, fdim: plan.fdim }],
      gen: "0",
      version: "0",
    }),
  );
  const rollupColumns = raw(`bucket, value, fvalue, event, conversions, conversions_only_direct, conversions_from_earlier, converters,
      orders_new, only_direct_new, from_earlier_new, orders_cont, revenue_new, revenue_cont, paying_new, paying_cont`);
  const goalEvents = p.strings(plan.goalEvents);
  const relevant = plan.goalEvents.length > 0 ? sql`(order_id != '' OR event IN ${goalEvents})` : raw("order_id != ''");
  const computed = () => {
    const rows = shared.share("rollup_computed_rows", sql`SELECT * FROM (${pending ? sql`${stored} UNION ALL ${restamped}` : stored}) WHERE ${relevant}`);
    return sql`SELECT ${rollupColumns} FROM (${substitute(computedCredit, { __EVENTS__: rows, __START__: sql`${start}`, __END__: sql`${end}`, __COVERED__: coveredDays })})`;
  };
  const credit = join(
    [
      sql`SELECT ${rollupColumns} FROM site_credit_rollups(site_id = ${SITE_PARAM})
        WHERE model = ${p.string(plan.model)} AND dim = ${p.string(plan.dim)} AND fdim = ${p.string(plan.fdim)} AND tz_gen = ${gen} AND bucket BETWEEN toDate(${from}) AND toDate(${to})
          AND ((tier = 'day' AND has(${coveredDays}, bucket) AND NOT has(${wholeMonths}, toStartOfMonth(bucket))) OR (tier = 'month' AND has(${wholeMonths}, bucket)))`,
      ...(coverage.computedDays.length > 0 ? [computed()] : []),
    ],
    "\nUNION ALL\n",
  );
  const valueFilter = plan.values ? sql` WHERE ${groupPredicate(plan.values, raw(plan.fdim === "" ? "value" : "fvalue"))}` : raw("");
  const currency = p.string(query.site.currency);
  const fx = (ccy: string, day: string) => sql`if(${raw(ccy)} = ${currency} OR ${raw(ccy)} = '', 1, tallyo_fx(${raw(ccy)}, ${currency}, ${raw(day)}))`;
  const key = shape.kind === "trend" ? shape.bucket(raw("bucket")) : raw("value");
  const inGoals = sql`event IN ${goalEvents}`;
  const orderCount = (field: "orders" | "only_direct" | "from_earlier", where?: Sql) => {
    const index = { orders: 1, only_direct: 2, from_earlier: 3 }[field];
    const fresh = raw(field === "orders" ? "orders_new" : `${field}_new`);
    const continued = sql`arraySum(arrayMap(x -> x.${raw(String(index))}, mapValues(mapFilter((d, x) -> d < toDate(${from}), orders_cont))))`;
    return where ? sql`(sumIf(${fresh}, ${where}) + sumIf(${continued}, ${where}))` : sql`(sum(${fresh}) + sum(${continued}))`;
  };
  // A goal row that is also an order's first row in the window is one conversion.
  const conversionCount = (field: "orders" | "only_direct" | "from_earlier", rows: string) =>
    plan.goalEvents.length === 0 ? orderCount(field) : sql`(sumIf(${raw(rows)}, ${inGoals}) + ${orderCount(field)} - ${orderCount(field, inGoals)})`;
  const goals = plan.goalEvents.map((event, index) => sql`${visitorsOf(sql`groupBitmapMergeStateIf(converters, event = ${p.string(event)})`)} AS goal_${raw(String(index))}`);
  const aggregates = join(
    [
      sql`${key} AS k`,
      ...goals,
      sql`${orderCount("orders")} AS orders`,
      sql`sum(arraySum(arrayMap((k, v) -> toFloat64(v) * ${fx("k.2", "k.1")}, mapKeys(revenue_new), mapValues(revenue_new))))
        + sum(arraySum(arrayMap((k, v) -> if(k.1 < toDate(${from}), toFloat64(v) * ${fx("k.3", "k.2")}, 0), mapKeys(revenue_cont), mapValues(revenue_cont)))) AS revenue_raw`,
      sql`${visitorsOf(sql`bitmapOr(groupBitmapMergeState(paying_new), bitmapBuild(groupArrayArray(arrayFlatten(mapValues(mapFilter((d, v) -> d < toDate(${from}), paying_cont))))))`)} AS paying`,
      sql`${conversionCount("orders", "conversions")} AS n_conv`,
      sql`${conversionCount("only_direct", "conversions_only_direct")} AS only_direct`,
      sql`${conversionCount("from_earlier", "conversions_from_earlier")} AS from_earlier`,
    ],
    ",\n      ",
  );
  const grouping = shape.kind === "trend" ? raw("GROUP BY GROUPING SETS ((k), ())") : raw("GROUP BY k");
  const named = ["orders", "revenue_raw", "paying", "n_conv", "only_direct", "from_earlier", ...plan.goalEvents.map((_, index) => `goal_${index}`)];
  return sql`SELECT k AS ${raw(shape.kind === "trend" ? "bucket" : "value")}, ${raw(named.join(", "))} FROM (SELECT ${aggregates} FROM (${credit})${valueFilter} ${grouping})`;
}

function substitute(template: Sql, parts: Readonly<Record<string, Sql>>): Sql {
  const pieces = template.text.split(/(__[A-Z]+__)/);
  return join(
    pieces.map((piece) => parts[piece] ?? raw(piece)),
    "",
  );
}
