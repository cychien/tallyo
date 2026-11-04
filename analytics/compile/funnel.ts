import { ROWS_MAX_DAYS } from "../catalog.js";
import { type FunnelPlan, planFunnel, windowDays } from "../plan.js";
import type { ResolvedQuery, ResolvedReport } from "../resolve.js";
import { and, dimensionExpr, groupPredicate, matcherPredicate } from "./predicates.js";
import { creditAndFilter } from "./reports.js";
import { anyPending, pendingDevices, pendingRow } from "./conversions.js";
import { stampedValue } from "./stamp.js";
import { attributedFilter, CONVERSION_EVENTS, EVENTS, EVENTS_V2, eventSelection, rowsSource } from "./source.js";
import { join, p, raw, SharedSubqueries, type Sql, sql, type TenantQuery, tenantQuery } from "./sql.js";

type FunnelQuery = ResolvedQuery & { readonly report: Extract<ResolvedReport, { kind: "funnel" }> };

/** A person's attempts as (level, first step-1 time, value): furthest level, then earliest, then smallest value first, as the oracle ranks them. */
const BEST_ATTEMPT_FIRST = "x -> (-toInt16(x.1), x.2, x.3)";

export type FunnelRow = Readonly<Record<`step_${number}`, string>> & { readonly value: string; readonly is_total: number };

export function compileFunnel(query: FunnelQuery, plan: FunnelPlan = planFunnel(query)): TenantQuery<FunnelRow> {
  const report = query.report;
  const steps = report.steps!;
  const shared = new SharedSubqueries();
  const attributedGroups = query.filters.filter((group) => attributedFilter(group.dimension));
  const otherGroups = query.filters.filter((group) => !attributedFilter(group.dimension));
  const credited = [
    ...attributedGroups.map((group, index) => ({ name: `f${index}`, dimension: group.dimension })),
    ...(report.breakdown ? [{ name: "dim", dimension: report.breakdown.dimension }] : []),
  ];
  const names = steps.map((_, index) => `s${index + 1}`);
  const laterNames = names.slice(1).join(", ");

  const firstStep = and([
    matcherPredicate(steps[0]!.matcher),
    sql`e.timestamp < ${p.instant(query.window.end)}`,
    eventSelection(otherGroups, query.window, "e", undefined, EVENTS, plan.source === "events_v2"),
  ]);
  const source = plan.source === "events_v2" ? EVENTS_V2 : plan.source === "conversion_events" ? CONVERSION_EVENTS : EVENTS;
  const stepRows = sql`(${join(steps.map((step) => matcherPredicate(step.matcher)), " OR ")})`;
  const devices = plan.credit === "stamped" ? pendingDevices() : undefined;
  const candidatesWhere = (where: Sql | undefined, stampColumns: boolean) =>
    rowsSource(source, {
      window: { start: query.window.start, end: new Date(query.window.end.getTime() + report.windowMs) },
      columns: [
        raw("toUInt64(toUnixTimestamp64Milli(e.timestamp)) AS t"),
        sql`${firstStep} AS s1`,
        ...steps.slice(1).map((step, index) => sql`${matcherPredicate(step.matcher)} AS ${raw(names[index + 1]!)}`),
        ...(plan.creditsFirstStep ? [raw("e.timestamp AS ts"), ...credited.map((column) => sql`${dimensionExpr(column.dimension)} AS own_${raw(column.name)}`)] : []),
        ...(stampColumns ? credited.map((column) => sql`${stampedValue(column.dimension, report.attribution, report.lookbackDays)} AS cr_${raw(column.name)}`) : []),
      ],
      where: where ? sql`${stepRows} AND ${where}` : stepRows,
    });
  const candidateRows = devices ? candidatesWhere(pendingRow("e", devices), false) : candidatesWhere(undefined, false);
  let rows: Sql;
  if (plan.creditsFirstStep) {
    const queryTime = creditAndFilter(
      query,
      candidateRows,
      {
        attribution: report.attribution,
        lookbackDays: report.lookbackDays,
        credited,
        attributedGroups: [],
        passthrough: ["pid", "t", ...names],
        convertersOnly: devices !== undefined || steps[0]!.matcher.kind !== "pageview",
        touchesWhen: devices && anyPending(devices),
        creditedWhere: "s1",
      },
      shared,
    );
    // Stamped rows carry their credit; the rows of persons whose stamp may be stale are credited from the touches.
    const credit = devices
      ? sql`SELECT pid, t, ${raw(names.join(", "))}, ${raw(credited.map((column) => `cr_${column.name}`).join(", "))}, 0 AS has_touch
          FROM (${candidatesWhere(sql`NOT ${pendingRow("e", devices)}`, true)})
          UNION ALL ${queryTime}`
      : queryTime;
    const passes = and([raw("s1"), ...attributedGroups.map((group, index) => groupPredicate(group, raw(`cr_f${index}`)))]);
    const value = report.breakdown ? raw("cr_dim") : raw("''");
    rows = sql`SELECT pid, t, ${passes} AS first, ${laterNames ? raw(`${laterNames}, `) : raw("")}if(first, ${value}, '') AS v FROM (${credit})`;
  } else {
    rows = sql`SELECT pid, t, s1 AS first, ${laterNames ? raw(`${laterNames}, `) : raw("")}'' AS v FROM (${candidateRows})`;
  }
  const candidateSelect = sql`SELECT pid, t, first AS s1, ${laterNames ? raw(`${laterNames}, `) : raw("")}v FROM (${rows})`;
  // Past ROWS_MAX_DAYS the candidates are read again per use instead of held in memory, and step-2 persons come from step-2 rows alone.
  const streaming = windowDays(query) > ROWS_MAX_DAYS;
  const candidates = streaming ? sql`(${candidateSelect})` : shared.share("funnel_candidates", candidateSelect);
  const flagged = sql`SELECT pid, t, ${raw(names.join(", "))}, v FROM ${candidates}`;
  const starters = sql`SELECT pid, t, v FROM ${candidates} WHERE s1`;
  const reachesStep2 = shared.share(
    "funnel_reach2",
    streaming
      ? sql`SELECT DISTINCT pid FROM (${rowsSource(source, { window: { start: query.window.start, end: new Date(query.window.end.getTime() + report.windowMs) }, columns: [], where: matcherPredicate(steps[1]!.matcher) })})`
      : sql`SELECT DISTINCT pid FROM ${candidates} WHERE s2`,
  );
  const windowFunnel = `windowFunnel(${Math.trunc(report.windowMs)}, 'strict_increase', 'strict_once')`;

  if (!report.breakdown) {
    const laterCounts = names.slice(1).map((_, index) => `countIf(level >= ${index + 2}) AS step_${index + 1}`).join(", ");
    return tenantQuery(
      query.site,
      sql`SELECT 1 AS is_total, '' AS value, a.step_0 AS step_0, ${raw(names.slice(1).map((_, index) => `b.step_${index + 1} AS step_${index + 1}`).join(", "))}
FROM (SELECT uniqExact(pid) AS step_0 FROM (${starters})) AS a
CROSS JOIN (
  SELECT ${raw(laterCounts)} FROM (
    SELECT pid, ${raw(windowFunnel)}(t, ${raw(names.join(", "))}) AS level FROM (${flagged}) WHERE pid IN (SELECT pid FROM ${reachesStep2}) GROUP BY pid
  )
) AS b`,
      shared,
    );
  }

  const stepAt = (index: number) => `arrayMap(x -> x.${index + 3}, ev)`;
  const forValue = "arrayMap(x -> x.2 AND x.3 = bv, ev)";
  const levelOfValue = `arrayReduce('${windowFunnel.replaceAll("'", "\\'")}', arrayMap(x -> x.1, ev), ${forValue}${names
    .slice(1)
    .map((_, index) => `, ${stepAt(index + 1)}`)
    .join("")})`;
  const firstOfValue = "arrayMin(arrayMap(x -> x.1, arrayFilter(x -> x.2 AND x.3 = bv, ev)))";
  const evaluated = sql`SELECT pid, best.1 AS best_level, best.3 AS value FROM (
  SELECT pid, arraySort(${raw(BEST_ATTEMPT_FIRST)}, arrayMap(bv -> (${raw(levelOfValue)}, ${raw(firstOfValue)}, bv), arrayDistinct(arrayMap(x -> x.3, arrayFilter(x -> x.2, ev)))))[1] AS best
  FROM (SELECT pid, groupArray((t, s1, v${raw(names.slice(1).map((name) => `, ${name}`).join(""))})) AS ev FROM (${flagged}) WHERE pid IN (SELECT pid FROM ${reachesStep2}) GROUP BY pid HAVING max(s1))
)`;
  const stoppedAtFirst = sql`SELECT pid, toUInt8(1) AS best_level, argMin(v, (t, v)) AS value FROM (${starters}) WHERE pid NOT IN (SELECT pid FROM ${reachesStep2}) GROUP BY pid`;
  const counts = names.map((_, index) => `countIf(best_level >= ${index + 1}) AS step_${index}`).join(", ");
  return tenantQuery(
    query.site,
    sql`SELECT grouping(value) AS is_total, value, ${raw(counts)} FROM (${stoppedAtFirst} UNION ALL ${evaluated})
GROUP BY GROUPING SETS ((value), ())
ORDER BY is_total DESC, step_0 DESC, value ASC
LIMIT ${p.uint32(report.breakdown.limit + 1)}`,
    shared,
  );
}
