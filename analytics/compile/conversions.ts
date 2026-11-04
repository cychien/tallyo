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
  /** Days computed because an order with a row on an unbuilt day has a row on them. */
  readonly rekeyedDays: readonly string[];
  /** Every stored row of the orders on unbuilt days that have more than one: any other order there has no earlier row. */
  readonly repeatOrders: { readonly ids: readonly string[]; readonly times: readonly string[]; readonly events: readonly string[] };
  /** Months with a valid month row whose every day is covered and inside the window. */
  readonly wholeMonths: readonly string[];
}

export interface CoverageRow {
  readonly merged_devices: readonly string[];
  readonly stale_devices: readonly string[];
  readonly stale_persons: readonly string[];
  readonly stale_from: readonly string[];
  readonly built_days: readonly string[];
  /** (order id, time, event id, local day) */
  readonly repeat_order_rows: readonly (readonly [string, string, string, string])[];
  readonly months: readonly string[];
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

export function conversionCoverageQuery(query: ResolvedQuery, plan: ConversionRollupPlan): Sql {
  const from = p.string(query.window.dates.from);
  const to = p.string(query.window.dates.to);
  const window = sql`e.timestamp >= ${p.instant(query.window.start)} AND e.timestamp < ${p.instant(query.window.end)}`;
  const gen = p.uint32(plan.gen);
  const devices = pendingDevices();
  const pendingDays = scalar(
    "cov_pending_days",
    sql`SELECT groupArray(DISTINCT ${LOCAL_DAY("e.timestamp")}) FROM ${conversionRows(sql`${window} AND ${pendingRow("e", devices)}`)} AS e`,
  );
  const built = scalar(
    "cov_built_days",
    sql`SELECT groupArray(day) FROM site_conversion_coverage(site_id = ${SITE_PARAM})
      WHERE tz_gen = ${gen} AND day BETWEEN toDate(${from}) AND toDate(${to}) AND NOT has(${pendingDays}, day)`,
  );
  const unbuilt = scalar(
    "cov_unbuilt_days",
    sql`SELECT arrayFilter(d -> NOT has(b, d), arrayMap(i -> toDate(${from}) + i, range(toUInt32(dateDiff('day', toDate(${from}), toDate(${to})) + 1)))) FROM (SELECT ${built} AS b)`,
  );
  const span = scalar(
    "cov_unbuilt_span",
    sql`SELECT (arrayDistinct(arrayFlatten(arrayMap(x -> [toYYYYMM(x - 1), toYYYYMM(x), toYYYYMM(x + 1)], d))),
        toDateTime64(arrayMin(d), 3, 'UTC') - toIntervalHour(14), toDateTime64(arrayMax(d) + 1, 3, 'UTC') + toIntervalHour(12))
      FROM (SELECT ${unbuilt} AS d)`,
  );
  const repeats = sql`(SELECT groupArray((order_id, toString(timestamp), toString(event_id), toString(${LOCAL_DAY("timestamp")}))) FROM (
      SELECT o.order_id AS order_id, o.timestamp AS timestamp, o.event_id AS event_id, count() OVER (PARTITION BY o.order_id) AS rows
      FROM site_order_index(site_id = ${SITE_PARAM}) AS o
      WHERE o.order_id IN (SELECT e.order_id FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
        WHERE ${window} AND has(${span}.1, toYYYYMM(e.timestamp)) AND e.timestamp >= ${span}.2 AND e.timestamp < ${span}.3
          AND e.order_id != '' AND has(${unbuilt}, ${LOCAL_DAY("e.timestamp")})))
    WHERE rows > 1)`;
  return sql`SELECT ${devices.merged} AS merged_devices, ${devices.stale} AS stale_devices, ${devices.persons} AS stale_persons, ${devices.from} AS stale_from,
      ${built} AS built_days, ${repeats} AS repeat_order_rows,
      (SELECT groupArray(month) FROM site_conversion_months(site_id = ${SITE_PARAM}) WHERE tz_gen = ${gen} AND month >= toDate(${from}) AND month <= toDate(${to})) AS months`;
}

export function coverageOf(query: ResolvedQuery, row: CoverageRow | undefined): ConversionCoverage {
  const windowDays = daysBetween(query.window.dates.from, query.window.dates.to);
  const built = new Set(row?.built_days ?? []);
  const repeats = row?.repeat_order_rows ?? [];
  // A late earlier row of an order moves where its later rows count, so every day holding a row of an order with a row on an unbuilt day is computed.
  const rekeyedDays = [...new Set(repeats.map(([, , , day]) => day).filter((day) => built.has(day)))].sort();
  for (const day of rekeyedDays) built.delete(day);
  const coveredDays = windowDays.filter((day) => built.has(day));
  const computedDays = windowDays.filter((day) => !built.has(day));
  const wholeMonths = (row?.months ?? []).filter((month) => {
    const days = daysBetween(month, lastDayOfMonth(month));
    return days[0]! >= query.window.dates.from && days.at(-1)! <= query.window.dates.to && days.every((day) => built.has(day));
  });
  return {
    mergedDevices: row?.merged_devices ?? [],
    staleDevices: row?.stale_devices ?? [],
    stalePersons: row?.stale_persons ?? [],
    staleFrom: row?.stale_from ?? [],
    coveredDays,
    computedDays,
    rekeyedDays,
    repeatOrders: { ids: repeats.map(([id]) => id), times: repeats.map(([, time]) => time), events: repeats.map(([, , event]) => event) },
    wholeMonths,
  };
}

/** Every day computed from rows: correct with no coverage read, for a statement compiled before its coverage is known. */
export function uncovered(query: ResolvedQuery): ConversionCoverage {
  return coverageOf(query, undefined);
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
  const rekeyedSpan = localDaysSpan(coverage.rekeyedDays);
  const repeatIds = p.strings(coverage.repeatOrders.ids);
  const repeatRows = sql`SELECT o.1 AS order_id, toDateTime64(o.2, 3, 'UTC') AS timestamp, toUUID(o.3) AS event_id
      FROM (SELECT arrayJoin(arrayZip(${repeatIds}, ${p.strings(coverage.repeatOrders.times)}, ${p.strings(coverage.repeatOrders.events)})) AS o)`;
  const rekeyedRows = sql`SELECT order_id, timestamp, event_id FROM site_order_index(site_id = ${SITE_PARAM})
    WHERE NOT has(${repeatIds}, order_id) AND order_id IN (SELECT e.order_id FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
      WHERE ${window} AND has(${p.uint32s(rekeyedSpan.months)}, toYYYYMM(e.timestamp)) AND e.timestamp >= ${p.instant(rekeyedSpan.start)} AND e.timestamp < ${p.instant(rekeyedSpan.end)}
        AND e.order_id != '' AND has(${p.dates(coverage.rekeyedDays)}, ${LOCAL_DAY("e.timestamp")}))`;
  const noOrders = raw("SELECT '' AS order_id, toDateTime64(0, 3, 'UTC') AS timestamp, toUUID('00000000-0000-0000-0000-000000000000') AS event_id WHERE 0");
  const orderParts = [...(coverage.repeatOrders.ids.length > 0 ? [repeatRows] : []), ...(coverage.rekeyedDays.length > 0 ? [rekeyedRows] : [])];
  const orderIndex = sql`(${orderParts.length > 0 ? join(orderParts, "\n    UNION ALL\n    ") : noOrders})`;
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
      orderIndex: "__ORDERS__",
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
    return sql`SELECT ${rollupColumns} FROM (${substitute(computedCredit, { __EVENTS__: rows, __ORDERS__: orderIndex, __START__: sql`${start}`, __END__: sql`${end}`, __COVERED__: coveredDays })})`;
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
