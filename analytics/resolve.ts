import { addDays, localDate, localMidnight, offsetMs } from "../ingest/index.js";
import type { Interval } from "./intervals.js";
import type { GoalId, SiteHandle, SiteHistory } from "../tenancy/index.js";

export { addDays, localDate, localMidnight, offsetMs };
import {
  type AttributionModel,
  DEFAULT_ATTRIBUTION,
  DIMENSIONS,
  type DimensionSpec,
  isLinkDimension,
  type GoalMeasure,
  LAST_NON_DIRECT_LOOKBACK_DAYS,
  type MetricName,
  type Operator,
} from "./catalog.js";
import { EMPTY_LINK_CATALOG, type LinkCatalog, linkClause, type LinkLookup, lookupOf } from "./links.js";
import { describeMatcher, type Matcher } from "./matcher.js";
import {
  type DimensionRef,
  type Filter,
  type MetricKey,
  metricKey,
  type MetricRef,
  type Range,
  type ReportDefinition,
  type ResolvedRange,
  type ResultIssue,
} from "./model.js";

/**
 * A query with everything a compiler needs and nothing it has to look up: dates turned into UTC
 * instants in the site's timezone, filters grouped per dimension (the OR-within / AND-across rule
 * applied once, here), goals inlined as matchers, deleted goals turned into issues, defaults
 * filled. Equal specs resolve to equal values, which keeps compiled SQL stable for the cache.
 */
export interface ResolvedQuery {
  readonly site: SiteHandle;
  readonly window: UtcWindow;
  readonly firstRetainedDay: string | undefined;
  readonly filters: readonly FilterGroup[];
  readonly report: ResolvedReport;
  readonly issues: readonly ResultIssue[];
}

export interface UtcWindow {
  /** Inclusive start, the site-local midnight of `dates.from`, as a UTC instant. */
  readonly start: Date;
  /** Exclusive end, the site-local midnight after `dates.to`. */
  readonly end: Date;
  readonly dates: ResolvedRange;
  /** True when the window reaches today in the site's timezone, so results are still moving. */
  readonly live: boolean;
}

export type ResolvedDimension =
  | {
      readonly key: string;
      readonly kind: "builtin";
      readonly spec: DimensionSpec;
      /** A link owner or tag ranking: the link id each row credits, turned into the grouped value. */
      readonly lookup?: LinkLookup;
    }
  | { readonly key: string; readonly kind: "property"; readonly property: string };

/** All filters on one dimension: their clauses OR together. Groups AND together. */
export interface FilterGroup {
  readonly dimension: ResolvedDimension;
  readonly clauses: readonly { readonly op: Operator; readonly values: readonly string[] }[];
}

export type ResolvedMetric =
  | { readonly key: MetricKey; readonly kind: "base"; readonly name: MetricName }
  | {
      readonly key: MetricKey;
      readonly kind: "goal";
      readonly measure: GoalMeasure;
      readonly goalId: GoalId;
      readonly matcher: Matcher;
    };

export interface ResolvedStep {
  readonly label: string;
  readonly matcher: Matcher;
}

export type ResolvedReport =
  | {
      readonly kind: "trend";
      readonly interval: Interval;
      /** Credits conversions for session-level and geo filters (A10); totals without them ignore it. */
      readonly attribution: AttributionModel;
      readonly lookbackDays: number;
      readonly metrics: readonly ResolvedMetric[];
      /** Keys asked for but not computable (deleted goals): returned as null. */
      readonly dropped: readonly MetricKey[];
    }
  | {
      readonly kind: "ranking";
      readonly dimension: ResolvedDimension;
      readonly attribution: AttributionModel;
      /** LAST_NON_DIRECT_LOOKBACK_DAYS, measured back from each conversion (D49). */
      readonly lookbackDays: number;
      readonly metrics: readonly ResolvedMetric[];
      readonly dropped: readonly MetricKey[];
      readonly sort: MetricKey;
      readonly order: "desc" | "asc";
      readonly limit: number;
    }
  | {
      readonly kind: "funnel";
      /** Undefined when a step's goal was deleted: the engine answers with the issue only. */
      readonly steps: readonly ResolvedStep[] | undefined;
      /** Credits step 1 for session-level and geo filters and the breakdown (A10). */
      readonly attribution: AttributionModel;
      readonly lookbackDays: number;
      /** The funnel's own window, DEFAULT_FUNNEL_WINDOW_DAYS unless it sets one (D54). */
      readonly windowMs: number;
      readonly breakdown:
        | {
            readonly dimension: ResolvedDimension;
            readonly attribution: AttributionModel;
            readonly limit: number;
          }
        | undefined;
    };

/** The goals a definition names, so the engine loads them in one query. */
export function referencedGoals(definition: ReportDefinition): readonly GoalId[] {
  const report = definition.report;
  const ids =
    report.kind === "funnel"
      ? report.steps.flatMap((step) => ("goal" in step ? [step.goal] : []))
      : [...report.metrics, ...(report.kind === "ranking" && report.sort ? [report.sort] : [])].flatMap((ref) =>
          typeof ref === "string" ? [] : [ref.goal],
        );
  return [...new Set(ids)];
}

export interface GoalRecord {
  readonly id: GoalId;
  readonly name: string;
  readonly matcher: Matcher;
  /** Goals are never edited (D9); a deleted goal stays as a tombstone so reports can name it. */
  readonly deletedAt: Date | null;
  /** Set while the goal is archived: reports name it and leave it out until it is restored. */
  readonly archivedAt?: Date | null | undefined;
}

/** Why a report cannot compute a goal it names, or undefined when it can. */
export function goalIssue(goalId: GoalId, goal: GoalRecord | undefined): ResultIssue | undefined {
  if (!goal) return { kind: "goal_not_found", goalId };
  if (goal.deletedAt) return { kind: "goal_deleted", goalId, goalName: goal.name };
  if (goal.archivedAt) return { kind: "goal_archived", goalId, goalName: goal.name };
  return undefined;
}

export function resolveQuery(
  site: SiteHandle,
  definition: ReportDefinition,
  goals: ReadonlyMap<GoalId, GoalRecord>,
  now: Date,
  links: LinkCatalog = EMPTY_LINK_CATALOG,
): ResolvedQuery {
  const window = resolveRange(definition.range, site.timezone, now, site.history);
  const issues: ResultIssue[] = [];
  const noteIssue = (goalId: GoalId): GoalRecord | undefined => {
    const goal = goals.get(goalId);
    const issue = goalIssue(goalId, goal);
    if (issue && !issues.some((existing) => existing.goalId === goalId)) issues.push(issue);
    return issue ? undefined : goal;
  };
  const resolveMetrics = (refs: readonly MetricRef[]) => {
    const metrics: ResolvedMetric[] = [];
    const dropped: MetricKey[] = [];
    for (const ref of dedupe(refs)) {
      const key = metricKey(ref);
      if (typeof ref === "string") {
        metrics.push({ key, kind: "base", name: ref });
        continue;
      }
      const goal = noteIssue(ref.goal);
      if (goal) metrics.push({ key, kind: "goal", measure: ref.measure, goalId: ref.goal, matcher: goal.matcher });
      else dropped.push(key);
    }
    return { metrics, dropped };
  };
  const attribution = definition.attribution ?? DEFAULT_ATTRIBUTION;
  const report = definition.report;
  let resolved: ResolvedReport;
  switch (report.kind) {
    case "trend":
      resolved = {
        kind: "trend",
        interval: report.interval,
        attribution,
        lookbackDays: LAST_NON_DIRECT_LOOKBACK_DAYS,
        ...resolveMetrics(report.metrics),
      };
      break;
    case "ranking":
      resolved = {
        kind: "ranking",
        dimension: groupedDimension(report.dimension, links),
        attribution,
        lookbackDays: LAST_NON_DIRECT_LOOKBACK_DAYS,
        ...resolveMetrics(report.metrics),
        sort: metricKey(report.sort ?? report.metrics[0]!),
        order: report.order,
        limit: report.limit,
      };
      break;
    case "funnel": {
      const steps: ResolvedStep[] = [];
      let missing = false;
      for (const step of report.steps) {
        if ("goal" in step) {
          const goal = noteIssue(step.goal);
          if (goal) steps.push({ label: goal.name, matcher: goal.matcher });
          else missing = true;
        } else {
          steps.push({ label: step.label ?? describeMatcher(step.match), matcher: step.match });
        }
      }
      resolved = {
        kind: "funnel",
        steps: missing ? undefined : steps,
        attribution,
        lookbackDays: LAST_NON_DIRECT_LOOKBACK_DAYS,
        windowMs: report.window.days * DAY_MS,
        breakdown: report.breakdown
          ? { dimension: groupedDimension(report.breakdown, links), attribution, limit: report.breakdownLimit }
          : undefined,
      };
      break;
    }
  }
  return {
    site,
    window,
    firstRetainedDay: allTimeFrom(site.timezone, now, site.history),
    filters: resolveFilterGroups(definition.filters, links),
    report: resolved,
    issues,
  };
}

/** Filters grouped per dimension, a link tag filter turned into one on the session's link id. */
export function resolveFilterGroups(filters: readonly Filter[], links: LinkCatalog): readonly FilterGroup[] {
  return groupFilters(filters).map((group) => linkFilterGroup(group, links));
}

/** A dimension a report groups by: a link tag carries its lookup, every other one is as resolved. */
function groupedDimension(ref: DimensionRef, links: LinkCatalog): ResolvedDimension {
  const dimension = resolveDimension(ref);
  if (ref === "link_tag") return { ...dimension, kind: "builtin", spec: DIMENSIONS.link, lookup: lookupOf(links) };
  return dimension;
}

/**
 * A filter on a link dimension as a filter on the session's link id (`linkClause`), keeping its own
 * key so it still ANDs with a filter on another link dimension.
 */
function linkFilterGroup(group: FilterGroup, links: LinkCatalog): FilterGroup {
  const key = group.dimension.key;
  if (group.dimension.kind !== "builtin" || !isLinkDimension(key)) return group;
  return {
    dimension: { key, kind: "builtin", spec: DIMENSIONS.link },
    clauses: group.clauses.map((clause) => linkClause(key, clause, links)),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dedupe(refs: readonly MetricRef[]): readonly MetricRef[] {
  const seen = new Set<string>();
  return refs.filter((ref) => {
    const key = metricKey(ref);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** One group per dimension, groups and clauses in canonical order, so equal specs compile alike. */
export function groupFilters(filters: readonly Filter[]): readonly FilterGroup[] {
  const groups = new Map<string, { dimension: ResolvedDimension; clauses: { op: Operator; values: readonly string[] }[] }>();
  for (const filter of filters) {
    const dimension = resolveDimension(filter.dimension);
    const group = groups.get(dimension.key) ?? { dimension, clauses: [] };
    group.clauses.push({ op: filter.op, values: [...new Set(filter.values)].sort() });
    groups.set(dimension.key, group);
  }
  return [...groups.values()]
    .sort((a, b) => a.dimension.key.localeCompare(b.dimension.key))
    .map((group) => ({
      dimension: group.dimension,
      clauses: group.clauses.sort((a, b) => `${a.op}:${a.values.join("\u0000")}`.localeCompare(`${b.op}:${b.values.join("\u0000")}`)),
    }));
}

export function allTimeFrom(timezone: string, now: Date, history: SiteHistory | undefined): string | undefined {
  if (!history?.firstEventAt) return undefined;
  const first = localDate(history.firstEventAt, timezone);
  const kept = localDate(new Date(now.getTime() - history.retentionDays * DAY_MS), timezone);
  const shown = visibleFrom(timezone, now, history);
  const cut = shown !== undefined && shown > kept ? shown : kept;
  return first > cut ? first : cut;
}

/** The first local day the org's plan shows: `visibleDays` days ending today. Undefined when the plan shows everything. */
export function visibleFrom(timezone: string, now: Date, history: SiteHistory | undefined): string | undefined {
  return history?.visibleDays === undefined ? undefined : addDays(localDate(now, timezone), -(history.visibleDays - 1));
}

/**
 * D13: dates are site-local. `last: 30d` is the 30 local days ending today; `this_month` runs to
 * today. Both ends are inclusive local dates; the UTC window is [start of from, start of to+1).
 * A range that reaches back past what the plan shows (`visibleFrom`) starts there instead, and one
 * that ends before it is empty: it starts there and ends the day before, so nothing older is read.
 */
export function resolveRange(range: Range, timezone: string, now: Date, history?: SiteHistory): UtcWindow {
  const today = localDate(now, timezone);
  let from: string;
  let to: string;
  if ("last" in range) {
    to = today;
    from =
      range.last === "12mo"
        ? addDays(addMonths(today, -12), 1)
        : addDays(today, -(Number(range.last.slice(0, -1)) - 1));
  } else if ("preset" in range) {
    switch (range.preset) {
      case "today":
        from = to = today;
        break;
      case "yesterday":
        from = to = addDays(today, -1);
        break;
      case "this_month":
        from = `${today.slice(0, 7)}-01`;
        to = today;
        break;
      case "last_month": {
        const firstOfThis = `${today.slice(0, 7)}-01`;
        to = addDays(firstOfThis, -1);
        from = `${to.slice(0, 7)}-01`;
        break;
      }
      case "this_year":
        from = `${today.slice(0, 4)}-01-01`;
        to = today;
        break;
      case "all_time":
        from = allTimeFrom(timezone, now, history) ?? today;
        to = today;
        break;
    }
  } else {
    from = range.from;
    to = range.to;
  }
  const shown = visibleFrom(timezone, now, history);
  if (shown !== undefined && from < shown) {
    from = shown;
    if (to < shown) to = addDays(shown, -1);
  }
  return {
    start: localMidnight(from, timezone),
    end: localMidnight(addDays(to, 1), timezone),
    dates: { from, to, timezone },
    live: to >= today,
  };
}

function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, lastDay))).toISOString().slice(0, 10);
}

export function resolveDimension(ref: DimensionRef): ResolvedDimension {
  if (typeof ref === "string") return { key: ref, kind: "builtin", spec: DIMENSIONS[ref] };
  return { key: `property:${ref.property}`, kind: "property", property: ref.property };
}
