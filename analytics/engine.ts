import type { GoalId, SiteHandle } from "../tenancy/index.js";
import { type AttributionModel, LAST_NON_DIRECT_LOOKBACK_DAYS } from "./catalog.js";
import type { AnalyticsClickHouse } from "./clickhouse.js";
import { compileFunnel, compileRanking, compileTrend, type FunnelRow, type MetricRow, type RankingRow, type TrendRow } from "./compile/reports.js";
import type { FunnelResult, MetricKey, MetricValues, QueryResult, RankingResult, ReportDefinition, ResultMeta, TrendResult } from "./model.js";
import {
  addDays,
  type GoalRecord,
  type ResolvedMetric,
  type ResolvedReport,
  referencedGoals,
  resolveQuery,
  type UtcWindow,
} from "./resolve.js";

export interface AnalyticsDeps {
  readonly clickhouse: AnalyticsClickHouse;
  /** The site's goals by id, tombstones included (they are never hard-deleted). */
  readonly goals: (site: SiteHandle, ids: readonly GoalId[]) => Promise<readonly GoalRecord[]>;
  readonly now: () => Date;
}

/**
 * Runs any report for one site: resolve (dates, goals, defaults), compile to one ClickHouse query,
 * execute, shape. Two round trips at most: one Postgres read for the goals a report names
 * (skipped when it names none) and one ClickHouse query.
 */
export async function runQuery(
  deps: AnalyticsDeps,
  site: SiteHandle,
  definition: ReportDefinition,
  options: { readonly signal?: AbortSignal | undefined } = {},
): Promise<QueryResult> {
  const ids = referencedGoals(definition);
  const goals = ids.length > 0 ? new Map((await deps.goals(site, ids)).map((goal) => [goal.id, goal])) : new Map<GoalId, GoalRecord>();
  const resolved = resolveQuery(site, definition, goals, deps.now());
  const cacheSeconds = cacheSecondsFor(resolved.window);
  const run = { cacheSeconds, signal: options.signal };
  const meta = { siteId: site.id, range: resolved.window.dates, currency: site.currency, cacheSeconds };
  const report = resolved.report;
  switch (report.kind) {
    case "trend": {
      const rows = await deps.clickhouse.run(compileTrend({ ...resolved, report }), run);
      return shapeTrend(resolved.window, report, rows, { ...meta, ...attributionMeta(report.attribution) }, resolved.issues);
    }
    case "ranking": {
      const rows = await deps.clickhouse.run(compileRanking({ ...resolved, report }), run);
      return shapeRanking(report, rows, { ...meta, ...attributionMeta(report.attribution) }, resolved.issues);
    }
    case "funnel": {
      const funnelMeta = { ...meta, ...attributionMeta(report.attribution), windowDays: report.windowMs / DAY_MS };
      if (!report.steps) {
        return { kind: "funnel", meta: funnelMeta, issues: resolved.issues, steps: [], total: { counts: [], conversion: null } };
      }
      const rows = await deps.clickhouse.run(compileFunnel({ ...resolved, report }), run);
      return shapeFunnel(report, rows, funnelMeta, resolved.issues);
    }
  }
}

const DAY_MS = 86_400_000;

function attributionMeta(attribution: AttributionModel) {
  return {
    attribution,
    ...(attribution === "last_non_direct" ? { lookbackDays: LAST_NON_DIRECT_LOOKBACK_DAYS } : {}),
  };
}

function numberOrNull(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function valuesOf(row: MetricRow | undefined, keys: readonly MetricKey[], dropped: readonly MetricKey[]): MetricValues {
  const values: Partial<Record<MetricKey, number | null>> = {};
  for (const key of keys) {
    if (dropped.includes(key)) values[key] = null;
    else if (!row) values[key] = isRateKey(key) ? null : 0;
    else values[key] = numberOrNull(row[key]);
  }
  return values;
}

function isRateKey(key: MetricKey): boolean {
  return key.endsWith(":rate") || key === "revenue_rate" || key === "revenue_per_visitor";
}

function shapeTrend(
  window: UtcWindow,
  report: Extract<ResolvedReport, { kind: "trend" }>,
  rows: readonly TrendRow[],
  meta: ResultMeta,
  issues: TrendResult["issues"],
): TrendResult {
  const keys = metricOrder(report);
  const byBucket = new Map(rows.map((row) => [row.bucket, row]));
  return {
    kind: "trend",
    meta,
    issues,
    metrics: keys,
    totals: valuesOf(byBucket.get(""), keys, report.dropped),
    series: bucketsOf(window.dates.from, window.dates.to, report.interval).map((start) => ({
      start,
      values: valuesOf(byBucket.get(start), keys, report.dropped),
    })),
  };
}

function shapeRanking(
  report: Extract<ResolvedReport, { kind: "ranking" }>,
  rows: readonly RankingRow[],
  meta: ResultMeta,
  issues: RankingResult["issues"],
): RankingResult {
  const keys = metricOrder(report);
  const first = rows[0];
  const total = Number(first?.total_conversions ?? 0);
  const direct =
    report.attribution === "last_non_direct"
      ? {
          onlyDirect: total === 0 ? null : Number(first!.total_only_direct) / total,
          fromEarlierSource: total === 0 ? null : Number(first!.total_from_earlier) / total,
        }
      : undefined;
  return {
    kind: "ranking",
    meta: { ...meta, ...(direct ? { direct } : {}) },
    issues,
    dimension: report.dimension.key,
    metrics: keys,
    rows: rows.slice(0, report.limit).map((row) => ({ value: row.value, values: valuesOf(row, keys, report.dropped) })),
    truncated: rows.length > report.limit,
  };
}

function shapeFunnel(
  report: Extract<ResolvedReport, { kind: "funnel" }>,
  rows: readonly FunnelRow[],
  meta: ResultMeta,
  issues: FunnelResult["issues"],
): FunnelResult {
  const steps = report.steps!;
  const countsOf = (row: FunnelRow | undefined) => steps.map((_, index) => Number(row?.[`step_${index}`] ?? 0));
  const conversion = (counts: readonly number[]) => (counts[0] ? counts.at(-1)! / counts[0] : null);
  const total = countsOf(rows.find((row) => Number(row.is_total) === 1));
  return {
    kind: "funnel",
    meta,
    issues,
    steps: steps.map((step) => ({ label: step.label })),
    total: { counts: total, conversion: conversion(total) },
    ...(report.breakdown
      ? {
          breakdown: {
            dimension: report.breakdown.dimension.key,
            rows: rows
              .filter((row) => Number(row.is_total) === 0)
              .map((row) => {
                const counts = countsOf(row);
                return { value: row.value, counts, conversion: conversion(counts) };
              }),
          },
        }
      : {}),
  };
}

/** The keys in the order the definition asked for them, deleted goals included (as null). */
function metricOrder(report: { readonly metrics: readonly ResolvedMetric[]; readonly dropped: readonly MetricKey[] }): MetricKey[] {
  return [...new Set([...report.metrics.map((metric) => metric.key), ...report.dropped])];
}

function bucketsOf(from: string, to: string, interval: "day" | "week" | "month"): string[] {
  const buckets: string[] = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) {
    const bucket = bucketStart(cursor, interval);
    if (buckets.at(-1) !== bucket) buckets.push(bucket);
  }
  return buckets;
}

function bucketStart(date: string, interval: "day" | "week" | "month"): string {
  if (interval === "day") return date;
  if (interval === "month") return `${date.slice(0, 7)}-01`;
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDays(date, -weekday);
}

/**
 * Freshness policy (A2: an event shows in reports within 60 s). A window that reaches today is
 * live: cache 10 s, so ingest delay plus cache stays far under a minute. A closed window only
 * changes by late events: cache 300 s.
 */
export function cacheSecondsFor(window: UtcWindow): number {
  return window.live ? 10 : 300;
}
