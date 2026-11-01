import type { GoalId, SiteHandle } from "../tenancy/index.js";
import {
  type AttributionModel,
  DEFAULT_ATTRIBUTION,
  type DimensionSpec,
  type GoalMeasure,
  LAST_NON_DIRECT_LOOKBACK_DAYS,
  type MetricName,
  type Operator,
} from "./catalog.js";
import type { Matcher } from "./matcher.js";
import type {
  DimensionRef,
  MetricKey,
  Range,
  ReportDefinition,
  ResolvedRange,
  ResultIssue,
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
  | { readonly key: string; readonly kind: "builtin"; readonly spec: DimensionSpec }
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
      readonly interval: "day" | "week" | "month";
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
  // TODO: goal ids from report.metrics (trend, ranking) and report.steps (funnel), de-duplicated.
  void definition;
  throw new Error("not implemented");
}

export interface GoalRecord {
  readonly id: GoalId;
  readonly name: string;
  readonly matcher: Matcher;
  /** Goals are never edited (D9); a deleted goal stays as a tombstone so reports can name it. */
  readonly deletedAt: Date | null;
}

export function resolveQuery(
  site: SiteHandle,
  definition: ReportDefinition,
  goals: ReadonlyMap<GoalId, GoalRecord>,
  now: Date,
): ResolvedQuery {
  // TODO:
  // window   = resolveRange(definition.range, site.timezone, now)
  // filters  = group definition.filters by dimensionKey, keep group order canonical (sorted by
  //            key, clauses sorted) so equivalent inputs compile to identical SQL
  // metrics  = each ref -> base | goal; a goal id missing from `goals` -> issue goal_not_found and
  //            dropped; a tombstone -> issue goal_deleted and dropped
  // ranking  = attribution: definition.attribution ?? DEFAULT_ATTRIBUTION; lookbackDays:
  //            LAST_NON_DIRECT_LOOKBACK_DAYS; sort defaults to the first metric
  // funnel   = steps: goal refs inlined (label = goal name); any deleted -> steps undefined + issue
  //            breakdown attribution relative to step 1: same three models
  void site;
  void definition;
  void goals;
  void now;
  void DEFAULT_ATTRIBUTION;
  void LAST_NON_DIRECT_LOOKBACK_DAYS;
  throw new Error("not implemented");
}

/**
 * D13: dates are site-local. `last: 30d` is the 30 local days ending today; `this_month` runs to
 * today. Both ends are inclusive local dates; the UTC window is [start of from, start of to+1).
 */
export function resolveRange(range: Range, timezone: string, now: Date): UtcWindow {
  // TODO: compute local dates with Intl.DateTimeFormat(timezone); local midnight -> UTC instant
  // by offset lookup at that date (DST-safe: resolve the offset at the target local time).
  void range;
  void timezone;
  void now;
  throw new Error("not implemented");
}

export function resolveDimension(ref: DimensionRef): ResolvedDimension {
  // TODO: string -> builtin with DIMENSIONS[ref]; { property } -> property (event level).
  void ref;
  throw new Error("not implemented");
}
