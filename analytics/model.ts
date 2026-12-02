import { z } from "zod";

import { type GoalId, goalIdSchema, type SiteId, siteIdSchema } from "../tenancy/index.js";
import {
  ATTRIBUTION_MODELS,
  type AttributionModel,
  DEFAULT_FUNNEL_WINDOW_DAYS,
  DIMENSION_NAMES,
  DIMENSIONS,
  type DimensionName,
  GOAL_MEASURES,
  type GoalMeasure,
  METRIC_NAMES,
  METRICS,
  MAX_FUNNEL_WINDOW_DAYS,
  type MetricName,
  OPERATORS,
  supportsFirstTouch,
} from "./catalog.js";
import { INTERVALS, isSubDay, MAX_HOURLY_DAYS, MAX_MINUTE_DAYS } from "./intervals.js";
import { matcherSchema, propertyKeySchema } from "./matcher.js";

/**
 * The one query model (D18) shared by every report and the funnel, from the UI, MCP, HTTP and
 * saved reports alike. This file is the boundary: it parses wire input into these types, and
 * `checkAgainstCatalog` rejects combinations the catalog does not support with `invalid_input`
 * issues an agent can act on. Everything downstream trusts the types.
 */

const isoDate = z.iso.date().describe("YYYY-MM-DD in the site's timezone");

/** The ranges the app offers by name, each a `rangeSchema` `last` or `preset`: what a person can keep as the range their site pages open on. */
export const NAMED_RANGES = ["today", "yesterday", "7d", "30d", "90d", "this_month", "last_month", "12mo", "all_time"] as const;
export type NamedRange = (typeof NAMED_RANGES)[number];

export const rangeSchema = z
  .union([
    z.object({ last: z.enum(["7d", "14d", "30d", "90d", "12mo"]) }),
    z.object({ preset: z.enum(["today", "yesterday", "this_month", "last_month", "this_year", "all_time"]) }),
    z.object({ from: isoDate, to: isoDate }).describe("Inclusive on both ends"),
  ])
  .describe(
    "Dates are cut in the site's timezone. `last: 30d` is the 30 days ending today. `all_time` runs from the site's first retained event to today.",
  );

export const dimensionRefSchema = z
  .union([z.enum(DIMENSION_NAMES), z.object({ property: propertyKeySchema })])
  .describe(
    "A built-in dimension, or { property } for a custom event property. `source` reads `<referrer domain> · <channel>` (e.g. `google.com · Organic Search`), or the channel alone without a referrer",
  );

/**
 * D18. Filters on different dimensions AND together; filters on the same dimension OR together.
 * Within one filter, `is`/`contains`/`regex` match any of `values`, `is_not` matches none of them.
 * Visit metrics count the sessions a filter selects: a session-level dimension by its value, an
 * event-level one by whether the session contains a matching event (D41). Conversion metrics read
 * session-level and geo filters through the attribution model, exactly as a ranking credits them,
 * so a filtered view equals the matching ranking row (A10).
 */
export const filterSchema = z.object({
  dimension: dimensionRefSchema,
  op: z.enum(OPERATORS),
  values: z.array(z.string().max(500)).min(1).max(50),
});

export const metricRefSchema = z
  .union([
    z.enum(METRIC_NAMES),
    z.object({ goal: goalIdSchema, measure: z.enum(GOAL_MEASURES) }),
  ])
  .describe('A metric name, or { goal, measure: "conversions" | "rate" } for a goal');

export const funnelStepSchema = z.union([
  z.object({ goal: goalIdSchema }),
  z.object({ match: matcherSchema, label: z.string().max(80).optional() }),
]);

export const reportSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("trend"),
      interval: z
        .enum(INTERVALS)
        .default("day")
        .describe(
          `Bucket size. \`hour\` covers a range of at most ${MAX_HOURLY_DAYS} days and \`minute\` one day (today, yesterday or from = to), counted by the longest the range can ever be: \`all_time\` and \`this_year\` never qualify for \`hour\` however short they are now, so use from/to`,
        ),
      metrics: z.array(metricRefSchema).min(1).max(16),
    })
    .describe("Totals over the range plus one row per interval"),
  z
    .object({
      kind: z.literal("ranking"),
      dimension: dimensionRefSchema,
      metrics: z.array(metricRefSchema).min(1).max(16),
      sort: metricRefSchema.optional().describe("One of `metrics`; defaults to the first"),
      order: z.enum(["desc", "asc"]).default("desc"),
      limit: z.number().int().min(1).max(500).default(50),
    })
    .describe("One row per dimension value, e.g. channel ranking by revenue"),
  z
    .object({
      kind: z.literal("funnel"),
      steps: z.array(funnelStepSchema).min(2).max(8),
      window: z
        .object({ days: z.number().int().min(1).max(MAX_FUNNEL_WINDOW_DAYS) })
        .default({ days: DEFAULT_FUNNEL_WINDOW_DAYS })
        .describe("Days from step 1 to the last step (D54: default 30)"),
      breakdown: dimensionRefSchema
        .optional()
        .describe("Any dimension; credited relative to step 1 by `attribution`"),
      breakdownLimit: z.number().int().min(1).max(50).default(10),
    })
    .describe(
      "Person-based (D19): steps in order within the window from step 1, other events allowed between. " +
        "Filters and the breakdown apply to the session of step 1, credited by `attribution`.",
    ),
]);

const definitionShape = {
  range: rangeSchema,
  filters: z.array(filterSchema).max(20).default([]),
  attribution: z
    .enum(ATTRIBUTION_MODELS)
    .optional()
    .describe(
      "How rankings, funnel breakdowns and filtered conversion metrics credit conversions; default " +
        "last_non_direct (latest non-Direct visit source within 90 days before each conversion)",
    ),
  report: reportSchema,
};

/** A report without its site: what a saved report stores and what a dashboard widget runs. */
export const reportDefinitionSchema = z
  .object(definitionShape)
  .superRefine((definition, issues) => checkAgainstCatalog(definition, issues));

/** The `query` action's input. */
export const queryInputSchema = z
  .object({ siteId: siteIdSchema, ...definitionShape })
  .superRefine((definition, issues) => checkAgainstCatalog(definition, issues));

export type Range = z.output<typeof rangeSchema>;
export type DimensionRef = z.output<typeof dimensionRefSchema>;
export type Filter = z.output<typeof filterSchema>;
export type MetricRef = z.output<typeof metricRefSchema>;
export type FunnelStep = z.output<typeof funnelStepSchema>;
export type ReportSpec = z.output<typeof reportSchema>;
export type ReportDefinition = z.output<typeof reportDefinitionSchema>;
export type ReportDefinitionInput = z.input<typeof reportDefinitionSchema>;
export type QueryInput = z.input<typeof queryInputSchema>;
export type QuerySpec = z.output<typeof queryInputSchema>;

/**
 * Rules the shapes cannot express, all derived from the catalog:
 * - `first_touch` with a dimension the first-touch tuple does not record (`supportsFirstTouch`);
 * - a ranking `sort` that is not one of its `metrics`;
 * - a funnel broken down by `link_tag`, a multi-valued dimension;
 * - an explicit range longer than the longest plan's retention or with `from` after `to`;
 * - an hourly trend over more than MAX_HOURLY_DAYS days, or a minute trend over more than one.
 */
function checkAgainstCatalog(
  definition: {
    readonly range: Range;
    readonly filters: readonly Filter[];
    readonly attribution?: AttributionModel | undefined;
    readonly report: ReportSpec;
  },
  context: z.RefinementCtx,
): void {
  const attribution = definition.attribution;
  const report = definition.report;
  if (attribution === "first_touch") {
    const dimension = report.kind === "ranking" ? report.dimension : report.kind === "funnel" ? report.breakdown : undefined;
    const field = report.kind === "ranking" ? "dimension" : "breakdown";
    if (dimension !== undefined && !firstTouchDimension(dimension)) {
      context.addIssue({
        code: "custom",
        path: ["report", field],
        message: `first_touch cannot credit ${dimensionKey(dimension)}: only session dimensions and geo record a first touch; use last_non_direct or converting_session`,
      });
    }
  }
  if (report.kind === "funnel" && report.breakdown === "link_tag") {
    context.addIssue({
      code: "custom",
      path: ["report", "breakdown"],
      message: "A funnel cannot break down by link_tag, because one visit counts under every tag of its link; break down by link, or filter by link_tag",
    });
  }
  if (report.kind === "ranking" && report.sort !== undefined) {
    const sortKey = metricKey(report.sort);
    if (!report.metrics.some((metric) => metricKey(metric) === sortKey)) {
      context.addIssue({ code: "custom", path: ["report", "sort"], message: `sort must be one of metrics; add ${sortKey} to metrics or sort by another` });
    }
  }
  if (report.kind === "trend" && isSubDay(report.interval)) {
    const limit = report.interval === "hour" ? MAX_HOURLY_DAYS : MAX_MINUTE_DAYS;
    if (longestDays(definition.range) > limit) {
      context.addIssue({
        code: "custom",
        path: ["report", "interval"],
        message:
          report.interval === "hour"
            ? `interval hour covers a range of at most ${MAX_HOURLY_DAYS} days, counted by the longest the range can ever be; pick last 7d, 14d, 30d, this_month, a from/to of at most ${MAX_HOURLY_DAYS} days, or interval day`
            : "interval minute covers one day; pick today, yesterday or a range with from = to, or interval hour",
      });
    }
  }
  if ("from" in definition.range) {
    const { from, to } = definition.range;
    if (from > to) context.addIssue({ code: "custom", path: ["range"], message: "range.from is after range.to" });
    else if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > MAX_RANGE_DAYS) {
      context.addIssue({ code: "custom", path: ["range"], message: `A range covers at most ${MAX_RANGE_DAYS} days` });
    }
  }
}

export const MAX_RANGE_DAYS = 1125;

const LAST_DAYS = { "7d": 7, "14d": 14, "30d": 30, "90d": 90, "12mo": 366 } as const;
const PRESET_DAYS = { today: 1, yesterday: 1, this_month: 31, last_month: 31, this_year: 366, all_time: Number.POSITIVE_INFINITY } as const;

/** The most local days a range can cover, before it is resolved against a site and today. */
function longestDays(range: Range): number {
  if ("last" in range) return LAST_DAYS[range.last];
  if ("preset" in range) return PRESET_DAYS[range.preset];
  return (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1;
}

function firstTouchDimension(ref: DimensionRef): boolean {
  return typeof ref === "string" && supportsFirstTouch(DIMENSIONS[ref]);
}

/**
 * The wire name of a metric in results: `revenue`, `goal:goal_x:rate`. Results key their values
 * by it so a table or an agent can read columns without re-deriving them.
 */
export type MetricKey = MetricName | `goal:${GoalId}:${GoalMeasure}`;

export function metricKey(ref: MetricRef): MetricKey {
  return typeof ref === "string" ? ref : `goal:${ref.goal}:${ref.measure}`;
}

/** A ranking by a count leaves out the values it counts none of; a rate of 0 is a measurement and stays. */
export function ranksOnlyNonZero(sort: MetricKey): boolean {
  return sort.startsWith("goal:") ? sort.endsWith(":conversions") : !METRICS[sort as MetricName].rate;
}

export function dimensionKey(ref: DimensionRef): DimensionName | `property:${string}` {
  return typeof ref === "string" ? ref : `property:${ref.property}`;
}

// ---------------------------------------------------------------------------------------------
// Results

export interface ResolvedRange {
  readonly from: string;
  readonly to: string;
  readonly timezone: string;
}

export interface ResultMeta {
  readonly siteId: SiteId;
  readonly range: ResolvedRange;
  readonly currency: string;
  /** Present when the report credits conversions through a model; the UI names it on every number (D49). */
  readonly attribution?: AttributionModel | undefined;
  /** `last_non_direct` only: 90, measured back from each conversion. */
  readonly lookbackDays?: number | undefined;
  readonly windowDays?: number | undefined;
  /** `last_non_direct` only: the Direct share line under a ranking (D49, research 4.4). */
  readonly direct?: DirectShare | undefined;
  /** How long a repeated identical query may return this same answer. */
  readonly cacheSeconds: number;
  /** The site's first day with retained data, when the range starts before it: earlier days hold no data, not zeros. */
  readonly firstDataDay?: string | undefined;
  /** Set when the site's size forced sampling; counts are scaled. Never set in v1. */
  readonly sampled?: number | undefined;
}

/**
 * Shares of the report's credited conversions, null when it has none: `onlyDirect` had no
 * non-Direct visit within the lookback (credited to Direct); `fromEarlierSource` happened in a
 * Direct visit and was credited to an earlier source. Converting session vs last non-direct in
 * one sentence, from the same scan as the ranking.
 */
export interface DirectShare {
  readonly onlyDirect: number | null;
  readonly fromEarlierSource: number | null;
}

/** A11: a saved report that names a deleted or archived goal says so, and the rest of it still runs. */
export type ResultIssue =
  | { readonly kind: "goal_deleted"; readonly goalId: GoalId; readonly goalName: string }
  | { readonly kind: "goal_archived"; readonly goalId: GoalId; readonly goalName: string }
  | { readonly kind: "goal_not_found"; readonly goalId: GoalId };

/** `null` for a rate whose denominator is zero, and for a metric of a deleted goal. */
export type MetricValues = Readonly<Partial<Record<MetricKey, number | null>>>;

export interface TrendResult {
  readonly kind: "trend";
  readonly meta: ResultMeta;
  readonly issues: readonly ResultIssue[];
  readonly metrics: readonly MetricKey[];
  readonly totals: MetricValues;
  readonly series: readonly { readonly start: string; readonly values: MetricValues }[];
}

export interface RankingResult {
  readonly kind: "ranking";
  readonly meta: ResultMeta;
  readonly issues: readonly ResultIssue[];
  readonly dimension: string;
  readonly metrics: readonly MetricKey[];
  readonly rows: readonly { readonly value: string; readonly values: MetricValues }[];
  /** More values exist beyond `limit`. */
  readonly truncated: boolean;
}

export interface FunnelCounts {
  /** Persons who reached each step, in order. */
  readonly counts: readonly number[];
  /** Last step over first step; null when nobody entered. */
  readonly conversion: number | null;
  /**
   * Per step after the first, the median seconds from the previous step, over the persons who made
   * it; null when nobody did. A person's times are those of their earliest attempt that reached
   * their furthest step (in a breakdown row, their earliest such attempt credited to the row's value).
   */
  readonly medianSeconds: readonly (number | null)[];
}

export interface FunnelResult {
  readonly kind: "funnel";
  readonly meta: ResultMeta;
  readonly issues: readonly ResultIssue[];
  readonly steps: readonly { readonly label: string }[];
  readonly total: FunnelCounts;
  readonly breakdown?:
    | {
        readonly dimension: string;
        readonly rows: readonly (FunnelCounts & { readonly value: string })[];
      }
    | undefined;
}

export type QueryResult = TrendResult | RankingResult | FunnelResult;
