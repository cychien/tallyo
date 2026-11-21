import { z } from "zod";

import { addDays, localDate } from "../ingest/index.js";
import type { SiteHandle } from "../tenancy/index.js";
import { isLinkDimension, ROWS_MAX_DAYS } from "./catalog.js";
import { compileExperiment, type ExperimentInterval, type ExperimentRow } from "./compile/experiment.js";
import { EVENTS, EVENTS_V2 } from "./compile/source.js";
import type { AnalyticsDeps } from "./engine.js";
import { bucketsOf, isSubDay, subDayBucket } from "./intervals.js";
import { EMPTY_LINK_CATALOG } from "./links.js";
import type { Matcher } from "./matcher.js";
import { type Filter, filterSchema, funnelStepSchema, type Range, type ResolvedRange, type ResultIssue } from "./model.js";
import { resolveFilterGroups, resolveRange } from "./resolve.js";

/**
 * An experiment compares two or more ways of bringing people in (its arms) on one metric. A person
 * joins the arm of their first event in the experiment's window that matches every condition of
 * the arm and every shared condition, evaluated on that event; an event matching several arms
 * joins the first. Conversions are the metric's events at or after the person's exposure.
 */
export const EXPERIMENT_MEASURES = ["count", "rate"] as const;
export type ExperimentMeasure = (typeof EXPERIMENT_MEASURES)[number];

export const MAX_EXPERIMENT_ARMS = 6;
export const MAX_ARM_CONDITIONS = 10;

export const experimentArmSchema = z.object({
  label: z.string().trim().min(1).max(60),
  filters: z.array(filterSchema).min(1).max(MAX_ARM_CONDITIONS),
});

export const experimentSpecSchema = z.object({
  metric: funnelStepSchema.describe("What counts as a conversion: a goal, or a pageview or event match"),
  measure: z
    .enum(EXPERIMENT_MEASURES)
    .describe("`count`: the metric's events after exposure; `rate`: the share of exposed persons with at least one"),
  shared: z.array(filterSchema).max(MAX_ARM_CONDITIONS).default([]).describe("Conditions every arm's exposing event must also match"),
  arms: z.array(experimentArmSchema).min(1).max(MAX_EXPERIMENT_ARMS),
  baseline: z
    .boolean()
    .default(false)
    .describe("Also measure the site average: everyone, in an arm or not, exposed on their first event matching the shared conditions"),
}).refine((spec) => spec.arms.length + (spec.baseline ? 1 : 0) >= 2, { message: "Compare at least two arms, or one arm with the site average", path: ["arms"] });

export type ExperimentSpec = z.output<typeof experimentSpecSchema>;
export type ExperimentSpecInput = z.input<typeof experimentSpecSchema>;

export interface ExperimentPoint {
  /** The bucket's local start, named as trend series name it: `2026-11-05`, or `2026-11-05T13:00` by the hour. */
  readonly bucket: string;
  /** The arm's value over the persons exposed up to and including this bucket; null for a rate with nobody yet. */
  readonly value: number | null;
}

export interface ExperimentArmResult {
  readonly label: string;
  readonly exposed: number;
  readonly converted: number;
  readonly conversions: number;
  /** `conversions` for a count, `converted / exposed` for a rate (null when nobody was exposed). */
  readonly value: number | null;
  readonly series: readonly ExperimentPoint[];
}

export interface ExperimentResult {
  readonly measure: ExperimentMeasure;
  readonly range: { readonly from: string; readonly to: string; readonly timezone: string };
  readonly arms: readonly ExperimentArmResult[];
  /** The site average the arms are compared against, when the experiment asks for it; its label is empty. */
  readonly baseline: ExperimentArmResult | null;
  readonly issues: readonly ResultIssue[];
}

export interface ExperimentWindow {
  readonly start: Date;
  readonly end: Date;
}

/**
 * A report range's local dates, and the part of an experiment's run (from its start to its end,
 * or now) inside it: null when they don't meet.
 */
export function experimentWindow(
  site: SiteHandle,
  run: ExperimentWindow,
  range: Range,
  now: Date,
): { readonly dates: ResolvedRange; readonly window: ExperimentWindow | null } {
  const selected = resolveRange(range, site.timezone, now, site.history);
  const start = Math.max(run.start.getTime(), selected.start.getTime());
  const end = Math.min(run.end.getTime(), selected.end.getTime());
  return { dates: selected.dates, window: end > start ? { start: new Date(start), end: new Date(end) } : null };
}

export type { ExperimentInterval };

/** One query over the experiment's window, from `start` to `end` (its end, or now while it runs). */
export async function runExperiment(
  deps: AnalyticsDeps,
  site: SiteHandle,
  spec: ExperimentSpec,
  window: ExperimentWindow,
  interval: ExperimentInterval,
  options: { readonly signal?: AbortSignal | undefined } = {},
): Promise<ExperimentResult> {
  const timezone = site.timezone;
  const from = localDate(window.start, timezone);
  const to = localDate(new Date(Math.max(window.start.getTime(), window.end.getTime() - 1)), timezone);
  const range = { from, to, timezone };
  const days = daysBetween(from, to);
  const buckets = bucketsWithin(window, from, to, interval, timezone);
  const filters: Filter[] = [...spec.shared, ...spec.arms.flatMap((arm) => arm.filters)];
  const needsLinks = filters.some((filter) => typeof filter.dimension === "string" && isLinkDimension(filter.dimension));
  const [metric, links] = await Promise.all([
    metricMatcher(deps, site, spec.metric),
    needsLinks && deps.links ? deps.links(site) : EMPTY_LINK_CATALOG,
  ]);
  const baselineOf = (rows: readonly ExperimentRow[]) => (spec.baseline ? shapeArm("", spec.measure, buckets, rows.filter((row) => Number(row.arm) === spec.arms.length)) : null);
  if ("issue" in metric) {
    return { measure: spec.measure, range, arms: spec.arms.map((arm) => emptyArm(arm.label, spec.measure, buckets)), baseline: baselineOf([]), issues: [metric.issue] };
  }

  const live = window.end.getTime() > deps.now().getTime() - 60_000;
  const longWindow = days.length > ROWS_MAX_DAYS;
  const query = compileExperiment({
    site,
    start: window.start,
    end: window.end,
    arms: spec.arms.map((arm) => resolveFilterGroups([...spec.shared, ...arm.filters], links)),
    baseline: spec.baseline ? resolveFilterGroups(spec.shared, links) : undefined,
    metric: metric.matcher,
    source: site.rollups.ready && longWindow ? EVENTS_V2 : EVENTS,
    interval,
  });
  const rows = await deps.clickhouse.run<ExperimentRow>(query, {
    cacheSeconds: live ? 10 : 300,
    executionSeconds: longWindow ? 30 : 10,
    signal: options.signal,
  });
  return {
    measure: spec.measure,
    range,
    arms: spec.arms.map((arm, index) => shapeArm(arm.label, spec.measure, buckets, rows.filter((row) => Number(row.arm) === index))),
    baseline: baselineOf(rows),
    issues: [],
  };
}

async function metricMatcher(
  deps: AnalyticsDeps,
  site: SiteHandle,
  metric: ExperimentSpec["metric"],
): Promise<{ readonly matcher: Matcher } | { readonly issue: ResultIssue }> {
  if (!("goal" in metric)) return { matcher: metric.match };
  const goalId = metric.goal;
  const [goal] = await deps.goals(site, [goalId]);
  if (!goal) return { issue: { kind: "goal_not_found", goalId } };
  if (goal.deletedAt) return { issue: { kind: "goal_deleted", goalId, goalName: goal.name } };
  return { matcher: goal.matcher };
}

function shapeArm(label: string, measure: ExperimentMeasure, buckets: readonly string[], rows: readonly ExperimentRow[]): ExperimentArmResult {
  const byBucket = new Map(rows.map((row) => [row.bucket, row]));
  let exposed = 0;
  let converted = 0;
  let conversions = 0;
  const series = buckets.map((bucket) => {
    const row = byBucket.get(bucket);
    if (row) {
      exposed += Number(row.exposed);
      converted += Number(row.converted);
      conversions += Number(row.conversions);
    }
    return { bucket, value: valueOf(measure, exposed, converted, conversions) };
  });
  return { label, exposed, converted, conversions, value: valueOf(measure, exposed, converted, conversions), series };
}

function emptyArm(label: string, measure: ExperimentMeasure, buckets: readonly string[]): ExperimentArmResult {
  return shapeArm(label, measure, buckets, []);
}

function valueOf(measure: ExperimentMeasure, exposed: number, converted: number, conversions: number): number | null {
  if (measure === "count") return conversions;
  return exposed === 0 ? null : converted / exposed;
}

function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** The window's buckets; sub-day ones only from the one its start falls in to the one its end does, so a live day stops at the current hour. */
function bucketsWithin(window: ExperimentWindow, from: string, to: string, interval: ExperimentInterval, timezone: string): string[] {
  const buckets = bucketsOf(from, to, interval, timezone);
  if (!isSubDay(interval)) return buckets;
  const first = subDayBucket(window.start, timezone, interval);
  const last = subDayBucket(new Date(Math.max(window.start.getTime(), window.end.getTime() - 1)), timezone, interval);
  return buckets.filter((bucket) => bucket >= first && bucket <= last);
}
