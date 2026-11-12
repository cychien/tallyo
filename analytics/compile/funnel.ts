import { ROWS_MAX_DAYS } from "../catalog.js";
import { type FunnelPlan, planFunnel, windowDays } from "../plan.js";
import type { ResolvedQuery, ResolvedReport } from "../resolve.js";
import { and, dimensionExpr, groupedValue, groupPredicate, matcherPredicate } from "./predicates.js";
import { creditAndFilter } from "./reports.js";
import { anyPending, pendingDevices, pendingRow } from "./conversions.js";
import { stampedValue } from "./stamp.js";
import { attributedFilter, CONVERSION_EVENTS, EVENTS, EVENTS_V2, eventSelection, rowsSource } from "./source.js";
import { join, p, raw, SharedSubqueries, type Sql, sql, type TenantQuery, tenantQuery } from "./sql.js";

type FunnelQuery = ResolvedQuery & { readonly report: Extract<ResolvedReport, { kind: "funnel" }> };

export type FunnelRow = Readonly<Record<`step_${number}`, string>> &
  Readonly<Record<`median_${number}`, number | null>> & { readonly value: string; readonly is_total: number };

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
    const value = report.breakdown ? groupedValue(report.breakdown.dimension, raw("cr_dim")) : raw("''");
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
  const attempts = sql`SELECT pid, a.1 AS t, a.2 AS v, a.3 AS chain, toUInt8(1 + arrayCount(x -> x - a.1 <= ${raw(String(Math.trunc(report.windowMs)))}, arrayPopFront(a.3))) AS level
FROM (
  SELECT pid, ${raw(stepChains(steps.length))}, arrayFilter((a, x) -> x.2, arrayZip(ts, arrayMap(x -> x.3, ev), d1), ev) AS attempts
  FROM (SELECT pid, arraySort(x -> x.1, groupArray((t, s1, v${raw(names.slice(1).map((name) => `, ${name}`).join(""))}))) AS ev FROM (${flagged}) WHERE pid IN (SELECT pid FROM ${reachesStep2}) GROUP BY pid HAVING max(s1))
)
ARRAY JOIN attempts AS a`;
  const laterSteps = names.slice(1).map((_, index) => index + 1);

  if (!report.breakdown) {
    const persons = sql`SELECT best.1 AS level, ${raw(gapsOf("best.2", "best.1"))} AS gaps FROM (SELECT pid, argMin((level, chain), (-toInt16(level), t)) AS best FROM (${attempts}) GROUP BY pid)`;
    const later = laterSteps.flatMap((step) => [`countIf(level >= ${step + 1}) AS step_${step}`, `${medianGap(step, "gaps")} AS median_${step}`]).join(", ");
    return tenantQuery(
      query.site,
      sql`SELECT 1 AS is_total, '' AS value, a.step_0 AS step_0, ${raw(laterSteps.map((step) => `b.step_${step} AS step_${step}, b.median_${step} AS median_${step}`).join(", "))}
FROM (SELECT uniqExact(pid) AS step_0 FROM (${starters})) AS a
CROSS JOIN (SELECT ${raw(later)} FROM (${persons})) AS b`,
      shared,
    );
  }

  const byValue = sql`SELECT pid, v, max(level) AS lv, min(t) AS fa, argMin((chain, t), (-toInt16(level), t)) AS reached FROM (${attempts}) GROUP BY pid, v`;
  const evaluated = sql`SELECT best.1 AS level, best.2 AS value, ${raw(gapsOf("best.3", "best.1"))} AS value_gaps, ${raw(gapsOf("overall.2", "overall.1"))} AS total_gaps FROM (
  SELECT pid, argMin((lv, v, reached.1), (-toInt16(lv), fa, v)) AS best, argMin((lv, reached.1), (-toInt16(lv), reached.2)) AS overall FROM (${byValue}) GROUP BY pid
)`;
  const stoppedAtFirst = sql`SELECT toUInt8(1) AS level, argMin(v, (t, v)) AS value, CAST([], 'Array(Int64)') AS value_gaps, CAST([], 'Array(Int64)') AS total_gaps
FROM (${starters}) WHERE pid NOT IN (SELECT pid FROM ${reachesStep2}) GROUP BY pid`;
  const counts = [
    ...names.map((_, index) => `countIf(level >= ${index + 1}) AS step_${index}`),
    ...laterSteps.map((step) => `if(grouping(value) = 1, ${medianGap(step, "total_gaps")}, ${medianGap(step, "value_gaps")}) AS median_${step}`),
  ].join(", ");
  return tenantQuery(
    query.site,
    sql`SELECT grouping(value) AS is_total, value, ${raw(counts)} FROM (${stoppedAtFirst} UNION ALL ${evaluated})
GROUP BY GROUPING SETS ((value), ())
ORDER BY is_total DESC, step_0 DESC, value ASC
LIMIT ${p.uint32(report.breakdown.limit + 1)}`,
    shared,
  );
}

/**
 * Each step-1 row's attempt as `d1`: the time of every step it reaches, taking at each step the
 * earliest row strictly after the previous one (the oracle's greedy order; the window applies after).
 * Built from the last step back over a person's rows in time order (`ev`: t, s1, v, s2, ...): `d<k>`
 * is the attempt from a step-k row, its own time then the `d<k+1>` of the first step-(k+1) row at a
 * later time. A reverse fill finds that row for every row at once, in time linear in the rows; the
 * fill is read at the start of the next distinct time, so rows sharing a time never follow each other.
 */
function stepChains(stepCount: number): string {
  const flag = (step: number) => `x.${step === 1 ? 2 : step + 2}`;
  const none = "emptyArrayUInt64()";
  const atNextTime = (chains: string) =>
    `arrayMap(b -> b.2, arrayPushBack(arrayPopFront(arrayReverseFill(b -> b.1, arrayMap((s, c) -> if(s, (1, c), (0, ${none})), starts, arrayReverseFill(c -> notEmpty(c), ${chains})))), (0, ${none})))`;
  const columns = [
    "arrayMap(x -> x.1, ev) AS ts",
    "arrayMap((t, previous, i) -> i = 1 OR t != previous, ts, arrayPushFront(arrayPopBack(ts), toUInt64(0)), arrayEnumerate(ts)) AS starts",
    `arrayMap((x, t) -> if(${flag(stepCount)}, [t], ${none}), ev, ts) AS d${stepCount}`,
  ];
  for (let step = stepCount - 1; step >= 1; step--) {
    columns.push(`arrayMap((x, t, c) -> if(${flag(step)}, arrayConcat([t], c), ${none}), ev, ts, ${atNextTime(`d${step + 1}`)}) AS d${step}`);
  }
  return columns.join(",\n    ");
}

/** The milliseconds between consecutive steps of an attempt, cut to the steps it reached. */
function gapsOf(chain: string, level: string): string {
  return `arrayPopFront(arrayDifference(arraySlice(${chain}, 1, ${level})))`;
}

/** The median of the step-to-next-step gaps (the mean of the two middle ones for an even count), NULL when nobody made the step. */
function medianGap(step: number, gaps: string): string {
  return `if(countIf(level >= ${step + 1}) = 0, NULL, quantileExactInclusiveIf(0.5)(toFloat64(${gaps}[${step}]), level >= ${step + 1}))`;
}
