import {
  type DimensionName,
  METRICS,
  type PairFilterDimension,
  ROLLUP_DIMENSIONS,
  ROLLUP_PAIRS,
  type RollupDimension,
  ROWS_MAX_DAYS,
  WIDE_DIMENSIONS,
} from "./catalog.js";
import { attributedFilter } from "./compile/source.js";
import { cannotMatchPageview } from "./matcher.js";
import type { ResolvedRange } from "./model.js";
import { addDays, type FilterGroup, localMidnight, type ResolvedDimension, type ResolvedQuery, type ResolvedReport } from "./resolve.js";

/**
 * Path selection (AT-D7): which stored rows answer a report, decided once from the resolved query and
 * the site's rollup readiness, before any SQL is written. Pure, so specs can enumerate the plans a
 * definition gets and require each to equal the raw-event oracle; the compiler reads the plan and
 * never re-decides.
 */
type FunnelQuery = ResolvedQuery & { readonly report: Extract<ResolvedReport, { kind: "funnel" }> };

export interface FunnelPlan {
  readonly source: "events" | "conversion_events";
  readonly creditsFirstStep: boolean;
}

export function planFunnel(query: FunnelQuery): FunnelPlan {
  const report = query.report;
  const steps = report.steps ?? [];
  return {
    source: steps.length > 0 && cannotMatchPageview(steps.map((step) => step.matcher)) ? "conversion_events" : "events",
    creditsFirstStep: report.breakdown !== undefined || query.filters.some((group) => attributedFilter(group.dimension)),
  };
}

/**
 * The visit side of a trend or ranking: `rollups` when that is provably identical to the rows, else
 * `rows` with the reason. The conversion side keeps today's rows and query-time credit here.
 *
 * Rollups answer a ready site's window over ROWS_MAX_DAYS (shorter ones keep today's rows, so recent
 * views stay exactly as fast and as fresh as today, AT5) when:
 * - one slice holds the answer: a trend with no filter or one group on a session-level or geo
 *   dimension; a ranking of a built-in dimension, not grouped by first touch, with no filter or one
 *   group on its own session-level or geo dimension;
 * - or one pair: a ranking of D with one group on a pair filter F != D (ROLLUP_PAIRS), from the month
 *   rows keyed by F's values; pair rows hold no sessions, so a ranking that shows them reads rows.
 * A session-level group is a row predicate, so its slice rows are the selected rows. A geo group
 * selects sessions by containment: over the window visitors and sessions equal the slice, and the
 * other rows of geo-mixed sessions are added back (`geoContainment`). A page, event, hostname or
 * property filter selects sessions by containment the slices cannot see, and reads rows.
 */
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
  | "daily_series";

export interface RollupVisits {
  readonly source: "rollups";
  /** Rows of build 0 and of this build are trusted. */
  readonly build: number;
  /** The one slice read: the ranking's dimension, else the trend's filter dimension, else `total`. */
  readonly slice: RollupDimension;
  /** The filter group on the slice, applied to its values; undefined when unfiltered or for a pair. */
  readonly values: FilterGroup | undefined;
  /** A ranking filtered on a pair dimension: its month rows `fdim = filter` with the group on `fvalue`. */
  readonly pair: { readonly filter: PairFilterDimension; readonly values: FilterGroup } | undefined;
  readonly segments: readonly RangeSegment[];
  /** A geo filter: the other rows of geo-mixed sessions are added back. */
  readonly geoContainment: FilterGroup | undefined;
  /** Rankings only: `shown_rows` ranks a wide dimension by its additive sort first, then decodes visitors for the shown values. */
  readonly decode: "all_values" | "shown_rows" | undefined;
}

/**
 * The calendar a rollup row was bucketed under. Only rollup segments carry one, and the compiler reads
 * `tz_gen` from the segment it compiles, so no statement can read rows bucketed in another timezone
 * than the window it answers (AT-D6).
 */
export interface LocalCalendar {
  readonly gen: number;
  readonly timezone: string;
}

/** A run of whole local days, inclusive at both ends. */
export interface DayRun {
  readonly from: string;
  readonly to: string;
}

/** A whole local month (its first day), read from month rows of `calendar`. */
export interface LocalMonthSegment {
  readonly kind: "local_month";
  readonly month: string;
  readonly calendar: LocalCalendar;
}

/** A run of whole local days read from day rows of `calendar`. */
export interface LocalDaysSegment extends DayRun {
  readonly kind: "local_days";
  readonly calendar: LocalCalendar;
}

/**
 * A run of local days read from a calendar-free source, bucketed at query time with the published
 * calendar: `session_hours` (UTC hours, only where local midnights are whole UTC hours) or `events`.
 */
export interface FineDaysSegment extends DayRun {
  readonly kind: "fine_days";
  readonly source: FineSource;
  /** The run as UTC instants, [start, end). */
  readonly start: Date;
  readonly end: Date;
}

export type FineSource = "session_hours" | "events";
export type LocalSegment = LocalMonthSegment | LocalDaysSegment;
export type RangeSegment = LocalSegment | FineDaysSegment;

export interface SplitShape {
  /** Whether whole months read month rows; a day or week series reads day rows throughout. */
  readonly months: boolean;
  /** Whether the edges read day rows, or a fine source. */
  readonly days: "rollup" | FineSource;
  /**
   * The first local day whose month row may be read: a month the retention cut passes through holds
   * deleted days in its month row, so it is read as days.
   */
  readonly firstWholeDay: string | undefined;
}

export function planVisits(query: ResolvedQuery): VisitPlan {
  const report = query.report;
  if (report.kind === "funnel") throw new Error("planVisits: a funnel has no visit side");
  const rollups = query.site.rollups;
  if (!rollups.ready) return { source: "rows", why: "not_ready" };
  if (windowDays(query) <= ROWS_MAX_DAYS) return { source: "rows", why: "recent" };
  if (query.window.dates.timezone !== rollups.timezone) return { source: "rows", why: "other_timezone" };
  if (report.kind === "trend" && report.interval !== "month") {
    const slice = query.filters[0] ? builtinName(query.filters[0].dimension) : "total";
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
    const name = builtinName(report.dimension);
    if (name === undefined) return { source: "rows", why: "property" };
    slice = name;
    if (group) {
      const filter = builtinName(group.dimension)!;
      if (filter === name) values = group;
      else if ((ROLLUP_PAIRS as readonly string[]).includes(filter) && ROLLUP_DIMENSIONS[name].paired) pair = { filter: filter as PairFilterDimension, values: group };
      else return { source: "rows", why: "two_dimensions" };
    }
    if (pair && report.metrics.some((metric) => metric.kind === "base" && metric.name === "sessions")) return { source: "rows", why: "pair_sessions" };
  } else if (group) {
    slice = builtinName(group.dimension)!;
    values = group;
  }

  const calendar = { gen: rollups.gen, timezone: rollups.timezone };
  const daily = ROLLUP_DIMENSIONS[slice].daily && pair === undefined;
  const fine = ROLLUP_DIMENSIONS[slice].fine === "session_hours" && midnightsOnWholeHours(query.window.dates) ? "session_hours" : "events";
  const segments = splitRange(query.window.dates, calendar, {
    months: report.kind === "ranking" || report.interval === "month",
    days: daily ? "rollup" : fine,
    firstWholeDay: query.firstRetainedDay,
  });
  const geo = group && isGeo(group.dimension) ? group : undefined;
  const decode = report.kind === "ranking" ? (WIDE_DIMENSIONS.includes(slice as DimensionName) && sortsAdditively(report.sort) ? "shown_rows" : "all_values") : undefined;
  return { source: "rollups", build: rollups.build, slice, values, pair, segments, geoContainment: geo, decode };
}

function builtinName(dimension: ResolvedDimension): DimensionName | undefined {
  return dimension.kind === "builtin" ? (dimension.key as DimensionName) : undefined;
}

/** Session-level values are on every row of a session, so a filter on one is a row predicate. */
function selectsByRow(dimension: ResolvedDimension): boolean {
  return dimension.kind === "builtin" && dimension.spec.level === "session";
}

function isGeo(dimension: ResolvedDimension): boolean {
  return dimension.kind === "builtin" && dimension.spec.level === "event" && dimension.spec.firstTouch !== undefined;
}

/** A ranking sorted by an additive metric can be ranked before any bitmap is decoded. */
function sortsAdditively(sort: string): boolean {
  return sort === "pageviews" || (sort in METRICS && METRICS[sort as keyof typeof METRICS].attributed);
}

/**
 * Cuts a window of local dates into whole local months and at most two edge runs. Rollup pieces
 * carry `calendar`, and the window must have been resolved in that calendar's timezone, else this
 * throws: a window of Tokyo days is never answered by rows bucketed in Taipei days.
 *
 * With days "rollup": 2024-03-15..2026-11-04 -> local_days 2024-03-15..2024-03-31, local_month
 * 2024-04-01 .. 2026-10-01, local_days 2026-11-01..2026-11-04; 2026-10-01..2026-10-31 -> one
 * local_month; 2026-10-03..2026-10-20 -> one local_days. With a fine source the edge runs are
 * fine_days. Months before `firstWholeDay`'s month, or that it falls inside after their first day,
 * are read as days.
 */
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

/** Length of the window in local days, both ends included. */
export function windowDays(query: Pick<ResolvedQuery, "window">): number {
  const { from, to } = query.window.dates;
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
}
