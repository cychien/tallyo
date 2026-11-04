import { type FunnelPlan, planFunnel } from "../plan.js";
import type { ResolvedQuery, ResolvedReport } from "../resolve.js";
import { and, dimensionExpr, groupPredicate, matcherPredicate } from "./predicates.js";
import { creditAndFilter } from "./reports.js";
import { attributedFilter, CONVERSION_EVENTS, EVENTS, eventSelection, rowsSource } from "./source.js";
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

  const firstStep = and([matcherPredicate(steps[0]!.matcher), sql`e.timestamp < ${p.instant(query.window.end)}`, eventSelection(otherGroups, query.window)]);
  const candidateRows = rowsSource(plan.source === "conversion_events" ? CONVERSION_EVENTS : EVENTS, {
    window: { start: query.window.start, end: new Date(query.window.end.getTime() + report.windowMs) },
    columns: [
      raw("toUInt64(toUnixTimestamp64Milli(e.timestamp)) AS t"),
      sql`${firstStep} AS s1`,
      ...steps.slice(1).map((step, index) => sql`${matcherPredicate(step.matcher)} AS ${raw(names[index + 1]!)}`),
      ...(plan.creditsFirstStep ? [raw("e.timestamp AS ts"), ...credited.map((column) => sql`${dimensionExpr(column.dimension)} AS own_${raw(column.name)}`)] : []),
    ],
    where: sql`(${join(steps.map((step) => matcherPredicate(step.matcher)), " OR ")})`,
  });
  let rows: Sql;
  if (plan.creditsFirstStep) {
    const credit = creditAndFilter(
      query,
      candidateRows,
      {
        attribution: report.attribution,
        lookbackDays: report.lookbackDays,
        credited,
        attributedGroups: [],
        passthrough: ["pid", "t", ...names],
        convertersOnly: steps[0]!.matcher.kind !== "pageview",
        creditedWhere: "s1",
      },
      shared,
    );
    const passes = and([raw("s1"), ...attributedGroups.map((group, index) => groupPredicate(group, raw(`cr_f${index}`)))]);
    const value = report.breakdown ? raw("cr_dim") : raw("''");
    rows = sql`SELECT pid, t, ${passes} AS first, ${laterNames ? raw(`${laterNames}, `) : raw("")}if(first, ${value}, '') AS v FROM (${credit})`;
  } else {
    rows = sql`SELECT pid, t, s1 AS first, ${laterNames ? raw(`${laterNames}, `) : raw("")}'' AS v FROM (${candidateRows})`;
  }
  const candidates = shared.share("funnel_candidates", sql`SELECT pid, t, first AS s1, ${laterNames ? raw(`${laterNames}, `) : raw("")}v FROM (${rows})`);
  const flagged = sql`SELECT pid, t, ${raw(names.join(", "))}, v FROM ${candidates}`;
  const starters = sql`SELECT pid, t, v FROM ${candidates} WHERE s1`;
  const reachesStep2 = shared.share("funnel_reach2", sql`SELECT DISTINCT pid FROM ${candidates} WHERE s2`);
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
