import {
  type DimensionName,
  type PairFilterDimension,
  ROLLUP_DIMENSIONS,
  ROLLUP_PAIRS,
  type RollupDimension,
  ROWS_MAX_DAYS,
  WIDE_DIMENSIONS,
} from "./catalog.js";
import { isSubDay } from "./intervals.js";
import { CREDIT_PAIR_FILTERS, CREDIT_PAIRED, CREDITED_COLUMNS, type CreditedDimension } from "../clickhouse/conversion-days.js";
import { attributedFilter } from "./compile/source.js";
import { stampsCredit } from "./compile/stamp.js";
import { cannotMatchPageview } from "./matcher.js";
import type { ResolvedRange } from "./model.js";
import { addDays, type FilterGroup, localMidnight, type ResolvedDimension, type ResolvedQuery, type ResolvedReport } from "./resolve.js";

type FunnelQuery = ResolvedQuery & { readonly report: Extract<ResolvedReport, { kind: "funnel" }> };

export interface FunnelPlan {
  readonly source: "events" | "conversion_events" | "events_v2";
  readonly creditsFirstStep: boolean;
  /**
   * `stamped` past ROWS_MAX_DAYS on a ready site: first-step credit from each row's stored touch,
   * and from the touches at query time only for persons whose stamp may be stale.
   */
  readonly credit: "query_time" | "stamped";
}

export function planFunnel(query: FunnelQuery): FunnelPlan {
  const report = query.report;
  const steps = report.steps ?? [];
  const creditsFirstStep = report.breakdown !== undefined || query.filters.some((group) => attributedFilter(group.dimension));
  const creditedDimensions = [...query.filters.filter((group) => attributedFilter(group.dimension)).map((group) => group.dimension), ...(report.breakdown ? [report.breakdown.dimension] : [])];
  if (creditsFirstStep && stampsCredit(query, report.attribution, creditedDimensions)) return { source: "events_v2", creditsFirstStep, credit: "stamped" };
  if (query.site.rollups.ready && windowDays(query) > ROWS_MAX_DAYS) return { source: "events_v2", creditsFirstStep, credit: "query_time" };
  return {
    source: steps.length > 0 && cannotMatchPageview(steps.map((step) => step.matcher)) ? "conversion_events" : "events",
    creditsFirstStep,
    credit: "query_time",
  };
}

export type VisitPlan = RollupVisits | RowVisits;

export interface RowVisits {
  readonly source: "rows";
  readonly why: RowsReason;
}

export type RowsReason =
  | "not_ready"
  | "recent"
  | "other_timezone"
  | "first_touch_grouping"
  | "property"
  | "event_level_filter"
  | "two_dimensions"
  | "pair_sessions"
  | "daily_series"
  | "sub_day_series"
  | "no_rollup_slice";

export interface RollupVisits {
  readonly source: "rollups";
  readonly gen: number;
  readonly build: number;
  readonly slice: RollupDimension;
  /** The report counts events: every part carries them, so no edge day reads session_hours. */
  readonly events: boolean;
  /** The report counts bounced sessions: its sessions minus the range's continued slice. */
  readonly bounces: boolean;
  readonly values: FilterGroup | undefined;
  readonly pair: { readonly filter: PairFilterDimension; readonly values: FilterGroup } | undefined;
  readonly segments: readonly RangeSegment[];
  readonly geoContainment: FilterGroup | undefined;
  readonly decode: "all_values" | "shown_rows" | undefined;
}

export interface LocalCalendar {
  readonly gen: number;
  readonly timezone: string;
}

export interface DayRun {
  readonly from: string;
  readonly to: string;
}

export interface LocalMonthSegment {
  readonly kind: "local_month";
  readonly month: string;
  readonly calendar: LocalCalendar;
}

export interface LocalDaysSegment extends DayRun {
  readonly kind: "local_days";
  readonly calendar: LocalCalendar;
}

export interface FineDaysSegment extends DayRun {
  readonly kind: "fine_days";
  readonly source: FineSource;
  readonly start: Date;
  readonly end: Date;
}

export type FineSource = "session_hours" | "events";
export type LocalSegment = LocalMonthSegment | LocalDaysSegment;
export type RangeSegment = LocalSegment | FineDaysSegment;

export interface SplitShape {
  readonly months: boolean;
  readonly days: "rollup" | FineSource;
  readonly firstWholeDay: string | undefined;
}

export function planVisits(query: ResolvedQuery): VisitPlan {
  const report = query.report;
  if (report.kind === "funnel") throw new Error("planVisits: a funnel has no visit side");
  const rollups = query.site.rollups;
  if (!rollups.ready) return { source: "rows", why: "not_ready" };
  if (report.kind === "trend" && isSubDay(report.interval)) return { source: "rows", why: "sub_day_series" };
  if (windowDays(query) <= ROWS_MAX_DAYS) return { source: "rows", why: "recent" };
  if (query.window.dates.timezone !== rollups.timezone) return { source: "rows", why: "other_timezone" };
  const named = [...query.filters.map((group) => group.dimension), ...(report.kind === "ranking" ? [report.dimension] : [])];
  if (named.some((dimension) => dimension.kind === "builtin" && sliceOf(dimension) === undefined)) return { source: "rows", why: "no_rollup_slice" };
  if (report.kind === "trend" && report.interval !== "month") {
    const slice = query.filters[0] ? sliceOf(query.filters[0].dimension) : "total";
    if (slice === undefined || !ROLLUP_DIMENSIONS[slice].daily) return { source: "rows", why: "daily_series" };
  }

  const groups = query.filters;
  if (groups.some((group) => group.dimension.kind === "property")) return { source: "rows", why: "property" };
  if (groups.length > 1) return { source: "rows", why: "two_dimensions" };
  const group = groups[0];
  if (group && !selectsByRow(group.dimension) && !isGeo(group.dimension)) return { source: "rows", why: "event_level_filter" };

  let slice: RollupDimension = "total";
  let values: FilterGroup | undefined;
  let pair: RollupVisits["pair"];
  if (report.kind === "ranking") {
    if (report.attribution === "first_touch") return { source: "rows", why: "first_touch_grouping" };
    const name = sliceOf(report.dimension);
    if (name === undefined) return { source: "rows", why: "property" };
    slice = name;
    if (group) {
      const filter = sliceOf(group.dimension)!;
      if (filter === name) values = group;
      else if ((ROLLUP_PAIRS as readonly string[]).includes(filter) && ROLLUP_DIMENSIONS[name].paired) pair = { filter: filter as PairFilterDimension, values: group };
      else return { source: "rows", why: "two_dimensions" };
    }
    if (pair && (countsBounces(query) || report.metrics.some((metric) => metric.kind === "base" && metric.name === "sessions"))) return { source: "rows", why: "pair_sessions" };
  } else if (group) {
    slice = sliceOf(group.dimension)!;
    values = group;
  }

  const calendar = { gen: rollups.gen, timezone: rollups.timezone };
  const daily = ROLLUP_DIMENSIONS[slice].daily && pair === undefined;
  const events = countsEvents(query);
  const fine = ROLLUP_DIMENSIONS[slice].fine === "session_hours" && midnightsOnWholeHours(query.window.dates) && !events ? "session_hours" : "events";
  const segments = splitRange(query.window.dates, calendar, {
    months: report.kind === "ranking" || report.interval === "month",
    days: daily ? "rollup" : fine,
    firstWholeDay: query.firstRetainedDay,
  });
  const geo = group && isGeo(group.dimension) ? group : undefined;
  const decode = report.kind === "ranking" ? (WIDE_DIMENSIONS.includes(slice as DimensionName) && sortsAdditively(report.sort) ? "shown_rows" : "all_values") : undefined;
  return { source: "rollups", gen: rollups.gen, build: rollups.build, slice, events, bounces: countsBounces(query), values, pair, segments, geoContainment: geo, decode };
}

/** Whether the report asks for `bounce_rate`, which counts the sessions that did not continue. */
export function countsBounces(query: ResolvedQuery): boolean {
  const report = query.report;
  return report.kind !== "funnel" && report.metrics.some((metric) => metric.kind === "base" && metric.name === "bounce_rate");
}

/** Whether the report asks for the `events` metric, which session_hours rows do not hold. */
export function countsEvents(query: ResolvedQuery): boolean {
  const report = query.report;
  return report.kind !== "funnel" && report.metrics.some((metric) => metric.kind === "base" && metric.name === "events");
}

/** The dimension's visit rollup slice; undefined for a property and a dimension that has none. */
function sliceOf(dimension: ResolvedDimension): Exclude<RollupDimension, "total"> | undefined {
  return dimension.kind === "builtin" && dimension.key in ROLLUP_DIMENSIONS ? (dimension.key as Exclude<RollupDimension, "total">) : undefined;
}

function selectsByRow(dimension: ResolvedDimension): boolean {
  return dimension.kind === "builtin" && dimension.spec.level === "session";
}

function isGeo(dimension: ResolvedDimension): boolean {
  return dimension.kind === "builtin" && dimension.spec.level === "event" && dimension.spec.firstTouch !== undefined;
}

/** A sort the rollups' additive columns rank by, so only the shown rows need their visitors decoded. */
function sortsAdditively(sort: string): boolean {
  return sort === "pageviews" || sort === "events";
}

export function splitRange(dates: ResolvedRange, calendar: LocalCalendar, shape: SplitShape): readonly RangeSegment[] {
  if (dates.timezone !== calendar.timezone) {
    throw new Error(`splitRange: a window in ${dates.timezone} cannot read rollups bucketed in ${calendar.timezone}`);
  }
  const start = shape.firstWholeDay !== undefined && shape.firstWholeDay > dates.from ? shape.firstWholeDay : dates.from;
  let firstWhole = start.endsWith("-01") ? start : nextMonth(start);
  const months: string[] = [];
  for (let month = firstWhole; monthEnd(month) <= dates.to; month = nextMonth(month)) months.push(month);
  if (months.length === 0) firstWhole = addDays(dates.to, 1);
  const afterMonths = months.length === 0 ? firstWhole : nextMonth(months.at(-1)!);
  const run = (from: string, to: string): RangeSegment =>
    shape.days === "rollup"
      ? { kind: "local_days", from, to, calendar }
      : { kind: "fine_days", from, to, source: shape.days, start: localMidnight(from, dates.timezone), end: localMidnight(addDays(to, 1), dates.timezone) };
  const segments: RangeSegment[] = [];
  if (months.length === 0 || !shape.months) return [run(dates.from, dates.to)];
  if (dates.from < firstWhole) segments.push(run(dates.from, addDays(firstWhole, -1)));
  for (const month of months) segments.push({ kind: "local_month", month, calendar });
  if (afterMonths <= dates.to) segments.push(run(afterMonths, dates.to));
  return segments;
}

function nextMonth(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

function monthEnd(month: string): string {
  return addDays(nextMonth(month), -1);
}

function midnightsOnWholeHours(dates: ResolvedRange): boolean {
  for (let date = dates.from; date <= addDays(dates.to, 1); date = addDays(date, 1)) {
    if (localMidnight(date, dates.timezone).getTime() % 3_600_000 !== 0) return false;
  }
  return true;
}

export function windowDays(query: Pick<ResolvedQuery, "window">): number {
  const { from, to } = query.window.dates;
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
}

export type ConversionPlan = ConversionRollupPlan | { readonly source: "rows"; readonly why: ConversionRowsReason };

export interface ConversionRollupPlan {
  readonly source: "rollups";
  readonly gen: number;
  readonly model: "any" | "last_non_direct" | "converting_session";
  readonly dim: CreditedDimension | "total";
  /** The filter's dimension when it is not `dim`: the rollups' pair rows. */
  readonly fdim: CreditedDimension | "";
  readonly values: FilterGroup | undefined;
  /** The event of each goal metric, in the order the compiler numbers goals. */
  readonly goalEvents: readonly string[];
}

export type ConversionRowsReason = "not_ready" | "sub_day_series" | "recent" | "other_timezone" | "first_touch" | "event_level_filter" | "two_dimensions" | "uncredited_dimension" | "goals";

export function planConversions(query: ResolvedQuery): ConversionPlan {
  const report = query.report;
  if (report.kind === "funnel") throw new Error("planConversions: a funnel has no conversion side");
  const rollups = query.site.rollups;
  if (!rollups.ready) return { source: "rows", why: "not_ready" };
  if (report.kind === "trend" && isSubDay(report.interval)) return { source: "rows", why: "sub_day_series" };
  if (windowDays(query) <= ROWS_MAX_DAYS) return { source: "rows", why: "recent" };
  if (query.window.dates.timezone !== rollups.timezone) return { source: "rows", why: "other_timezone" };
  if (report.attribution === "first_touch") return { source: "rows", why: "first_touch" };
  if (query.filters.length > 1) return { source: "rows", why: "two_dimensions" };
  const group = query.filters[0];
  const credited = (dimension: ResolvedDimension): CreditedDimension | undefined =>
    dimension.kind === "builtin" && dimension.key in CREDITED_COLUMNS ? (dimension.key as CreditedDimension) : undefined;
  if (group && !credited(group.dimension)) return { source: "rows", why: "event_level_filter" };
  const goals = report.metrics.flatMap((metric) => (metric.kind === "goal" ? [metric] : []));
  const uniqueGoals = goals.filter((goal, index) => goals.findIndex((other) => other.goalId === goal.goalId) === index);
  const goalEvents = uniqueGoals.map((goal) => (goal.matcher.kind === "event" && goal.matcher.where.length === 0 && goal.matcher.event !== "$pageview" ? goal.matcher.event : undefined));
  if (goalEvents.some((event) => event === undefined)) return { source: "rows", why: "goals" };
  const common = { source: "rollups", gen: rollups.gen, values: group, goalEvents: goalEvents as string[] } as const;
  if (report.kind === "ranking") {
    const dim = credited(report.dimension);
    if (!dim) return { source: "rows", why: "uncredited_dimension" };
    const fdim = group ? credited(group.dimension)! : dim;
    if (fdim === dim) return { ...common, model: report.attribution, dim, fdim: "" };
    if (!(CREDIT_PAIR_FILTERS as readonly string[]).includes(fdim) || !(CREDIT_PAIRED as readonly string[]).includes(dim)) return { source: "rows", why: "two_dimensions" };
    return { ...common, model: report.attribution, dim, fdim };
  }
  if (!group) return { ...common, model: "any", dim: "total", fdim: "" };
  return { ...common, model: report.attribution, dim: credited(group.dimension)!, fdim: "" };
}
