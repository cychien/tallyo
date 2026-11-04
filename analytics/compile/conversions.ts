import { creditDaysSelect, CREDITED_COLUMNS, goalDaysSelect } from "../../clickhouse/conversion-days.js";
import type { ConversionRollupPlan } from "../plan.js";
import type { ResolvedQuery } from "../resolve.js";
import { groupPredicate } from "./predicates.js";
import { join, p, PENDING_HASHES, PENDING_PERSONS, raw, SITE_PARAM, type Sql, sql, visitorsOf } from "./sql.js";

/**
 * The conversion side of a report over a ready site's long window, from the conversion rollups, in
 * the columns today's conversion side aggregates to: `bucket` or `value`, `goal_<i>`, `orders`,
 * `revenue_raw`, `paying`, `n_conv`, `only_direct`, `from_earlier`.
 *
 * A day is read from the rollups when it is built at the plan's generation, not marked since, and
 * holds no conversion of a person whose stored credit may be stale (a pending merge or a credit-pending
 * touch). Every other day of the window is computed on the fly with the builder's own select, and
 * those persons' rows are credited from their devices' touches at query time, so the answer is
 * exact at once. Orders count `_new` plus the continuation entries keyed before the window starts.
 */
export function rollupConversionSide(query: ResolvedQuery, plan: ConversionRollupPlan, shape: { readonly kind: "trend" | "ranking"; readonly bucket: (day: Sql) => Sql }): Sql {
  const from = p.string(query.window.dates.from);
  const to = p.string(query.window.dates.to);
  const start = p.instant(query.window.start);
  const end = p.instant(query.window.end);
  const gen = p.uint32(plan.gen);
  const window = sql`e.timestamp >= ${start} AND e.timestamp < ${end}`;
  // Rows whose stored credit may be stale: every row of a device whose merge is pending (and of the
  // persons those merges touch), and a credit-pending person's rows from the instant its new touch applies.
  const mergedPersons = sql`(SELECT person_id FROM site_overrides_pending(site_id = ${SITE_PARAM}) WHERE person_id != 0)`;
  const mergedDevices = sql`(SELECT distinct_id_hash FROM site_overrides_pending(site_id = ${SITE_PARAM})
    UNION ALL SELECT person_id FROM ${mergedPersons}
    UNION ALL SELECT distinct_id_hash FROM site_overrides_all(site_id = ${SITE_PARAM}) WHERE person_id IN ${mergedPersons})`;
  const staleDevices = sql`(SELECT person_id FROM site_credit_pending(site_id = ${SITE_PARAM})
    UNION ALL SELECT distinct_id_hash FROM site_overrides_all(site_id = ${SITE_PARAM}) WHERE person_id IN (SELECT person_id FROM site_credit_pending(site_id = ${SITE_PARAM})))`;
  const pendingDevices = sql`(SELECT * FROM ${mergedDevices} UNION ALL SELECT * FROM ${staleDevices})`;
  const pid = (alias: string) => sql`transform(${raw(alias)}.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, ${raw(alias)}.person_id)`;
  const staleFrom = (alias: string) =>
    sql`transform(${pid(alias)}, (SELECT groupArray(person_id) FROM site_credit_pending(site_id = ${SITE_PARAM})), (SELECT groupArray(stale_from) FROM site_credit_pending(site_id = ${SITE_PARAM})), toDateTime64('2200-01-01 00:00:00', 3, 'UTC'))`;
  const pendingRow = (alias: string) =>
    sql`(${raw(alias)}.distinct_id_hash IN ${mergedDevices} OR (${raw(alias)}.distinct_id_hash IN ${staleDevices} AND ${raw(alias)}.timestamp >= ${staleFrom(alias)}))`;
  const conversionRow = raw("(e.event != '$pageview' OR e.order_id != '')");
  const localDay = (time: string) =>
    raw(`toDate(toDateTime(${time}, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64({site_id:UInt32}), toDateTime(${time}, 'UTC'), toInt32(0))), 'UTC')`);
  const pendingDays = sql`SELECT DISTINCT ${localDay("e.timestamp")} FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
    WHERE e.distinct_id_hash IN ${pendingDevices} AND ${window} AND ${conversionRow} AND ${pendingRow("e")}`;
  // Each set is one scalar array of the statement, evaluated once wherever it is read.
  const windowDays = sql`arrayMap(i -> toDate(${from}) + i, range(toUInt32(dateDiff('day', toDate(${from}), toDate(${to})) + 1)))`;
  const built = sql`(SELECT groupArray(day) FROM site_conversion_coverage(site_id = ${SITE_PARAM})
    WHERE tz_gen = ${gen} AND day BETWEEN toDate(${from}) AND toDate(${to}) AND day NOT IN (${pendingDays}))`;
  const builtMonths = sql`arrayDistinct(arrayMap(d -> toYYYYMM(d), arrayFilter(d -> NOT has(${built}, d), ${windowDays})))`;
  // An order with a row on a day computed now may have changed where its other rows count (a late
  // earlier row), so every day holding a row of such an order is computed too.
  const rekeyed = sql`(SELECT groupArray(DISTINCT ${localDay("o.timestamp")}) FROM site_order_index(site_id = ${SITE_PARAM}) AS o
    WHERE o.order_id IN (SELECT e.order_id FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
      WHERE ${window} AND has(${builtMonths}, toYYYYMM(e.timestamp)) AND e.order_id != '' AND NOT has(${built}, ${localDay("e.timestamp")})))`;
  const coveredDays = sql`arrayFilter(d -> NOT has(${rekeyed}, d), ${built})`;
  const computedMonths = sql`arrayDistinct(arrayMap(d -> toYYYYMM(d), arrayFilter(d -> NOT has(${coveredDays}, d), ${windowDays})))`;
  const computedWindow = sql`${window} AND has(${computedMonths}, toYYYYMM(e.timestamp))`;

  const own = Object.values(CREDITED_COLUMNS).map(([column]) => column);
  const touch = Object.values(CREDITED_COLUMNS).map(([, column]) => column);
  const columns = ["timestamp", "event_id", "event", "order_id", "revenue", "currency", "visitor_no", "session_id", ...own];
  const stored = sql`SELECT ${raw([...columns, "touch_kind", "touch_age_ms", ...touch].map((column) => `e.${column} AS ${column}`).join(", "))}
    FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
    WHERE ${computedWindow} AND ${conversionRow} AND NOT ${pendingRow("e")}`;
  const touches = sql`SELECT transform(t.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, t.person_id) AS pid, t.timestamp AS ts, t.session_id AS touch_session,
      ${raw(Object.values(CREDITED_COLUMNS).map(([column], index) => `toString(t.${["channel", "referrer_domain", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "keyword", "landing_page", "country", "region", "city"][index]}) AS t_${column}`).join(", "))}
    FROM site_device_touches(site_id = ${SITE_PARAM}) AS t
    WHERE t.distinct_id_hash IN ${pendingDevices} AND t.timestamp < ${end}`;
  const same = own.map((column) => `toString(r.${column}) = c.t_${column}`).join(" AND ");
  const restamped = sql`SELECT ${raw(columns.map((column) => `r.${column} AS ${column}`).join(", "))},
      multiIf(c.ts = toDateTime64(0, 3, 'UTC'), 'none', c.touch_session = r.session_id AND ${raw(same)}, 'same', 'other') AS touch_kind,
      if(c.ts = toDateTime64(0, 3, 'UTC'), toUInt64(0), toUInt64(toUnixTimestamp64Milli(r.timestamp) - toUnixTimestamp64Milli(c.ts))) AS touch_age_ms,
      ${raw(own.map((column, index) => `c.t_${column} AS ${touch[index]}`).join(", "))}
    FROM (SELECT e.*, transform(e.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, e.person_id) AS pid FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
          WHERE ${computedWindow} AND ${conversionRow} AND e.distinct_id_hash IN ${pendingDevices} AND ${pendingRow("e")}) AS r
    ASOF LEFT JOIN (${touches}) AS c ON r.pid = c.pid AND r.timestamp >= c.ts`;
  const events = sql`(${stored} UNION ALL ${restamped})`;

  const slice = { model: plan.model, dim: plan.dim };
  const computedCredit = raw(
    creditDaysSelect({
      events: "__EVENTS__",
      orderIndex: "site_order_index(site_id = {site_id:UInt32})",
      site: "{site_id:UInt32}",
      start: "__START__",
      end: "__END__",
      days: "NOT has(__COVERED__, day)",
      slices: [slice],
      gen: "0",
      version: "0",
    }),
  );
  const credit = join(
    [
      sql`SELECT bucket, value, orders_new, only_direct_new, from_earlier_new, orders_cont, revenue_new, revenue_cont, paying_new, paying_cont
        FROM site_credit_rollups(site_id = ${SITE_PARAM})
        WHERE model = ${p.string(plan.model)} AND dim = ${p.string(plan.dim)} AND tz_gen = ${gen} AND tier = 'day'
          AND bucket BETWEEN toDate(${from}) AND toDate(${to}) AND has(${coveredDays}, bucket)`,
      sql`SELECT bucket, value, orders_new, only_direct_new, from_earlier_new, orders_cont, revenue_new, revenue_cont, paying_new, paying_cont
        FROM (${substitute(computedCredit, { __EVENTS__: events, __START__: sql`${start}`, __END__: sql`${end}`, __COVERED__: coveredDays })})`,
    ],
    "\nUNION ALL\n",
  );
  const valueFilter = plan.values ? sql` WHERE ${groupPredicate(plan.values, raw("value"))}` : raw("");
  const currency = p.string(query.site.currency);
  const fx = (ccy: string, day: string) => sql`if(${raw(ccy)} = ${currency} OR ${raw(ccy)} = '', 1, tallyo_fx(${raw(ccy)}, ${currency}, ${raw(day)}))`;
  const key = shape.kind === "trend" ? shape.bucket(raw("bucket")) : raw("value");
  const creditAggregates = sql`${key} AS k,
      sum(orders_new) + sum(arraySum(arrayMap(x -> x.1, mapValues(mapFilter((d, x) -> d < toDate(${from}), orders_cont))))) AS orders,
      sum(only_direct_new) + sum(arraySum(arrayMap(x -> x.2, mapValues(mapFilter((d, x) -> d < toDate(${from}), orders_cont))))) AS only_direct,
      sum(from_earlier_new) + sum(arraySum(arrayMap(x -> x.3, mapValues(mapFilter((d, x) -> d < toDate(${from}), orders_cont))))) AS from_earlier,
      sum(arraySum(arrayMap((k, v) -> toFloat64(v) * ${fx("k.2", "k.1")}, mapKeys(revenue_new), mapValues(revenue_new))))
        + sum(arraySum(arrayMap((k, v) -> if(k.1 < toDate(${from}), toFloat64(v) * ${fx("k.3", "k.2")}, 0), mapKeys(revenue_cont), mapValues(revenue_cont)))) AS revenue_raw,
      ${visitorsOf(sql`bitmapOr(groupBitmapMergeState(paying_new), bitmapBuild(groupArrayArray(arrayFlatten(mapValues(mapFilter((d, v) -> d < toDate(${from}), paying_cont))))))`)} AS paying,
      orders AS n_conv`;
  const grouping = shape.kind === "trend" ? raw("GROUP BY GROUPING SETS ((k), ())") : raw("GROUP BY k");
  const creditSide = sql`SELECT ${creditAggregates} FROM (${credit})${valueFilter} ${grouping}`;
  if (plan.goalEvents.length === 0) return sql`SELECT k AS ${raw(shape.kind === "trend" ? "bucket" : "value")}, orders, revenue_raw, paying, n_conv, only_direct, from_earlier FROM (${creditSide})`;

  const computedGoals = raw(goalDaysSelect({ events: "__EVENTS__", site: "{site_id:UInt32}", start: "__START__", end: "__END__", days: "NOT has(__COVERED__, day)", gen: "0", version: "0" }));
  const goals = join(
    [
      sql`SELECT bucket, event, converters FROM site_goal_rollups(site_id = ${SITE_PARAM})
        WHERE tz_gen = ${gen} AND tier = 'day' AND event IN ${p.strings(plan.goalEvents)} AND bucket BETWEEN toDate(${from}) AND toDate(${to}) AND has(${coveredDays}, bucket)`,
      sql`SELECT bucket, event, converters FROM (${substitute(computedGoals, {
        __EVENTS__: sql`(SELECT * FROM site_events_v2(site_id = ${SITE_PARAM}) AS e WHERE e.event IN ${p.strings(plan.goalEvents)} AND ${computedWindow})`,
        __START__: sql`${start}`,
        __END__: sql`${end}`,
        __COVERED__: coveredDays,
      })})`,
    ],
    "\nUNION ALL\n",
  );
  const goalSide = sql`SELECT ${key} AS k, ${join(
    plan.goalEvents.map((event, index) => sql`${visitorsOf(sql`groupBitmapMergeStateIf(converters, event = ${p.string(event)})`)} AS goal_${raw(String(index))}`),
    ", ",
  )} FROM (${goals}) ${grouping}`;
  const goalColumns = plan.goalEvents.map((_, index) => `g.goal_${index} AS goal_${index}`).join(", ");
  return sql`SELECT k AS ${raw(shape.kind === "trend" ? "bucket" : "value")}, ${raw(goalColumns)}, c.orders AS orders, c.revenue_raw AS revenue_raw, c.paying AS paying,
      c.n_conv AS n_conv, c.only_direct AS only_direct, c.from_earlier AS from_earlier
    FROM (${creditSide}) AS c FULL OUTER JOIN (${goalSide}) AS g USING (k)`;
}

/** Puts fragments into a SQL template by placeholder, so the shared select keeps its parameters. */
function substitute(template: Sql, parts: Readonly<Record<string, Sql>>): Sql {
  const pieces = template.text.split(/(__[A-Z]+__)/);
  return join(
    pieces.map((piece) => parts[piece] ?? raw(piece)),
    "",
  );
}
