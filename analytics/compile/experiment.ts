import type { Interval } from "../intervals.js";
import type { Matcher } from "../matcher.js";
import type { FilterGroup } from "../resolve.js";
import type { SiteHandle } from "../../tenancy/index.js";
import { and, carries, dimensionExpr, groupPredicate, matcherPredicate } from "./predicates.js";
import { bucketExpr } from "./reports.js";
import { type RowSource, rowsSource } from "./source.js";
import { join, raw, sql, type TenantQuery, tenantQuery } from "./sql.js";

/** Experiments are read from rows over days to months: never minute by minute. */
export type ExperimentInterval = Exclude<Interval, "minute">;

export interface ExperimentQuery {
  readonly site: SiteHandle;
  readonly start: Date;
  readonly end: Date;
  /** Per arm, in order, the groups an event must match to expose its person to the arm (shared ones included). */
  readonly arms: readonly (readonly FilterGroup[])[];
  /** The groups exposing a person to the site average (the shared ones), when the experiment compares against it; its rows come as arm `arms.length`. */
  readonly baseline?: readonly FilterGroup[] | undefined;
  readonly metric: Matcher;
  readonly source: RowSource;
  /** The bucket exposures are counted by, on the site's local clock. */
  readonly interval: ExperimentInterval;
}

/** One arm's persons by the bucket of their exposure. */
export interface ExperimentRow {
  readonly arm: number;
  readonly bucket: string;
  readonly exposed: string;
  readonly converted: string;
  readonly conversions: string;
}

const NO_ARM = 255;

/**
 * A person joins the arm of their first exposing event in the window, an event that matches every
 * group of the arm; an event matching several arms exposes to the first. Their conversions are the
 * metric's events at or after that exposure, up to the window's end. The baseline, the site
 * average, exposes everyone on their first event matching its groups, whatever arm they are in.
 */
export function compileExperiment(query: ExperimentQuery): TenantQuery<ExperimentRow> {
  const matches = (groups: readonly FilterGroup[]) => and(groups.map((group) => and([carries(group.dimension), groupPredicate(group, dimensionExpr(group.dimension))])));
  const exposes = query.arms.map(matches);
  const base = query.baseline ? matches(query.baseline) : raw("0");
  const arm = sql`multiIf(${join(
    exposes.map((predicate, index) => sql`${predicate}, ${raw(String(index))}`),
    ", ",
  )}, ${raw(String(NO_ARM))})`;
  const hit = matcherPredicate(query.metric);
  const rows = rowsSource(query.source, {
    window: { start: query.start, end: query.end },
    columns: [raw("toUInt64(toUnixTimestamp64Milli(e.timestamp)) AS t"), raw("e.timestamp AS ts"), sql`${arm} AS arm`, sql`${base} AS base`, sql`${hit} AS hit`],
    where: sql`(${join(exposes, " OR ")} OR ${base} OR ${hit})`,
  });
  const exposed = raw(`arm < ${NO_ARM}`);
  const persons = sql`SELECT pid, countIf(${exposed}) > 0 AS in_arm, argMinIf(arm, (t, arm), ${exposed}) AS a, minIf(t, ${exposed}) AS t0, minIf(ts, ${exposed}) AS first,
  countIf(base) > 0 AS in_base, minIf(t, base) AS b0, minIf(ts, base) AS base_first, groupArrayIf(t, hit) AS hits
FROM (${rows})
GROUP BY pid
HAVING in_arm OR in_base`;
  const baselineArm = raw(`toUInt8(${query.arms.length})`);
  const bucket = bucketExpr(query.interval, query.site.timezone, raw("x.2"));
  const exposures = sql`arrayConcat(if(in_arm, [(a, first, t0)], []), if(in_base, [(${baselineArm}, base_first, b0)], []))`;
  return tenantQuery(
    query.site,
    sql`SELECT x.1 AS arm, ${bucket} AS bucket, count() AS exposed, countIf(n > 0) AS converted, sum(n) AS conversions
FROM (SELECT x, arrayCount(h -> h >= x.3, hits) AS n FROM (SELECT arrayJoin(${exposures}) AS x, hits FROM (${persons})))
GROUP BY arm, bucket
ORDER BY arm, bucket`,
  );
}
