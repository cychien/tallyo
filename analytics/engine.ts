import type { GoalId, SiteHandle } from "../tenancy/index.js";
import { bucketsOf } from "./intervals.js";
import { type AttributionModel, LAST_NON_DIRECT_LOOKBACK_DAYS, METRICS, type MetricName, ROWS_MAX_DAYS } from "./catalog.js";
import type { AnalyticsClickHouse } from "./clickhouse.js";
import { EMPTY_LINK_CATALOG, type LinkCatalog, referencesLinks } from "./links.js";
import { compileFunnel, type FunnelRow } from "./compile/funnel.js";
import { type ConversionCoverage, coverageOf } from "./compile/conversions.js";
import { compileRanking, compileTrend, coveragePrelude, type MetricRow, type RankingRow, type TrendRow } from "./compile/reports.js";
import type { TenantQuery } from "./compile/sql.js";
import type { FunnelCounts, FunnelResult, MetricKey, MetricValues, QueryResult, RankingResult, ReportDefinition, ResultMeta, TrendResult } from "./model.js";
import {
  type GoalRecord,
  type ResolvedMetric,
  type ResolvedQuery,
  type ResolvedReport,
  referencedGoals,
  resolveQuery,
  type UtcWindow,
} from "./resolve.js";

export interface AnalyticsDeps {
  readonly clickhouse: AnalyticsClickHouse;
  /** The site's goals by id, tombstones included (they are never hard-deleted). */
  readonly goals: (site: SiteHandle, ids: readonly GoalId[]) => Promise<readonly GoalRecord[]>;
  /** The site's tracking links, read only for a report that names a link dimension. */
  readonly links?: ((site: SiteHandle) => Promise<LinkCatalog>) | undefined;
  readonly now: () => Date;
}

/**
 * Runs any report for one site: resolve (dates, goals, links, defaults), compile, execute, shape. Three
 * round trips at most: Postgres reads for the goals and links a report names (skipped when it names
 * none), the conversion-rollup coverage of a long window (skipped otherwise), and the report query.
 */
export async function runQuery(
  deps: AnalyticsDeps,
  site: SiteHandle,
  definition: ReportDefinition,
  options: { readonly signal?: AbortSignal | undefined } = {},
): Promise<QueryResult> {
  return (await prepareQuery(deps, site, definition)).run(options);
}

/** A report resolved and compiled for one instant, ready to run. */
export interface PreparedQuery {
  /**
   * SHA-256 of everything the result depends on besides the stored events: the compiled SQL and
   * its parameters (site, window instants, timezone, currency, filters, inlined goal matchers) and
   * the shaping inputs. Equal keys compute equal results from equal data.
   */
  readonly key: string;
  /** The window's first instant, so a stored result can follow the site's data retention. */
  readonly windowStart: Date;
  /** How long a result of this query may be served again (`cacheSecondsFor`). */
  readonly cacheSeconds: number;
  run(options?: { readonly signal?: AbortSignal | undefined }): Promise<QueryResult>;
}

/** Bump when shaping or `QueryResult` changes without changing the SQL, so no stored result outlives its shape. */
const RESULT_FORMAT = 1;

/** `runQuery` up to the ClickHouse round trip: resolve and compile, without running. */
export async function prepareQuery(deps: AnalyticsDeps, site: SiteHandle, definition: ReportDefinition): Promise<PreparedQuery> {
  const ids = referencedGoals(definition);
  const [goalRecords, links] = await Promise.all([
    ids.length > 0 ? deps.goals(site, ids) : [],
    referencesLinks(definition) && deps.links ? deps.links(site) : EMPTY_LINK_CATALOG,
  ]);
  const goals = new Map<GoalId, GoalRecord>(goalRecords.map((goal) => [goal.id, goal]));
  const resolved = resolveQuery(site, definition, goals, deps.now(), links);
  const cacheSeconds = cacheSecondsFor(resolved);
  const executionSeconds = executionSecondsFor(resolved);
  const firstDataDay = resolved.firstRetainedDay !== undefined && resolved.firstRetainedDay > resolved.window.dates.from ? resolved.firstRetainedDay : undefined;
  const meta = { siteId: site.id, range: resolved.window.dates, currency: site.currency, cacheSeconds, ...(firstDataDay ? { firstDataDay } : {}) };
  const prelude = coveragePrelude(resolved);
  // Compiled with every day uncovered: the coverage read changes how a report is computed, never its result.
  const plan = planOf(resolved, meta);
  const key = await sha256Hex(
    JSON.stringify([
      RESULT_FORMAT,
      meta,
      resolved.issues,
      resolved.report,
      plan.query ? [plan.query.text, [...plan.query.params]] : null,
      prelude ? [prelude.text, [...prelude.params]] : null,
    ]),
  );
  return {
    key,
    windowStart: resolved.window.start,
    cacheSeconds,
    run: async (options = {}) => {
      const run = <Row>(query: TenantQuery<Row>) => deps.clickhouse.run(query, { cacheSeconds, executionSeconds, signal: options.signal });
      const covered = prelude ? planOf(resolved, meta, coverageOf(resolved, await run(prelude))) : plan;
      return covered.shape(covered.query ? await run(covered.query) : []);
    },
  };
}

interface Plan {
  readonly query: TenantQuery<never> | undefined;
  readonly shape: (rows: readonly never[]) => QueryResult;
}

function planOf(resolved: ResolvedQuery, meta: ResultMeta, coverage?: ConversionCoverage): Plan {
  const report = resolved.report;
  const plan = <Row>(query: TenantQuery<Row> | undefined, shape: (rows: readonly Row[]) => QueryResult): Plan => ({
    query: query as TenantQuery<never> | undefined,
    shape: shape as Plan["shape"],
  });
  switch (report.kind) {
    case "trend":
      return plan(compileTrend({ ...resolved, report }, undefined, coverage), (rows) =>
        shapeTrend(resolved.window, report, rows, { ...meta, ...attributionMeta(report.attribution) }, resolved.issues),
      );
    case "ranking":
      return plan(compileRanking({ ...resolved, report }, undefined, coverage), (rows) =>
        shapeRanking(report, rows, { ...meta, ...attributionMeta(report.attribution) }, resolved.issues),
      );
    case "funnel": {
      const funnelMeta = { ...meta, ...attributionMeta(report.attribution), windowDays: report.windowMs / DAY_MS };
      if (!report.steps) {
        return plan<FunnelRow>(undefined, () => ({ kind: "funnel", meta: funnelMeta, issues: resolved.issues, steps: [], total: { counts: [], conversion: null, medianSeconds: [] } }));
      }
      return plan(compileFunnel({ ...resolved, report }), (rows) => shapeFunnel(report, rows, funnelMeta, resolved.issues));
    }
  }
}

async function sha256Hex(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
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
  return key.endsWith(":rate") || (key in METRICS && METRICS[key as MetricName].rate);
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
    series: bucketsOf(window.dates.from, window.dates.to, report.interval, window.dates.timezone).map((start) => ({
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
  const countsOf = (row: FunnelRow | undefined): FunnelCounts => {
    const counts = steps.map((_, index) => Number(row?.[`step_${index}`] ?? 0));
    const medianSeconds = steps.slice(1).map((_, index) => {
      const milliseconds = numberOrNull(row?.[`median_${index + 1}`]);
      return milliseconds === null ? null : milliseconds / 1000;
    });
    return { counts, conversion: counts[0] ? counts.at(-1)! / counts[0] : null, medianSeconds };
  };
  return {
    kind: "funnel",
    meta,
    issues,
    steps: steps.map((step) => ({ label: step.label })),
    total: countsOf(rows.find((row) => Number(row.is_total) === 1)),
    ...(report.breakdown
      ? {
          breakdown: {
            dimension: report.breakdown.dimension.key,
            rows: rows
              .filter((row) => Number(row.is_total) === 0)
              .map((row) => ({ value: row.value, ...countsOf(row) })),
          },
        }
      : {}),
  };
}

/** The keys in the order the definition asked for them, deleted goals included (as null). */
function metricOrder(report: { readonly metrics: readonly ResolvedMetric[]; readonly dropped: readonly MetricKey[] }): MetricKey[] {
  return [...new Set([...report.metrics.map((metric) => metric.key), ...report.dropped])];
}

/**
 * Freshness policy (A2: an event shows in reports within 60 s). A window that reaches today is
 * live: cache 10 s, so ingest delay plus cache stays far under a minute. A closed window only
 * changes by late events: cache 300 s. A funnel over more than ROWS_MAX_DAYS refreshes every 10
 * minutes (AT-D9), so its first open pays the long read and later opens are instant.
 */
export function cacheSecondsFor(query: Pick<ResolvedQuery, "window" | "report">): number {
  if (query.report.kind === "funnel" && longWindow(query.window)) return 600;
  return query.window.live ? 10 : 300;
}

/** ClickHouse's limit for one query: 10 s, and 30 s for a funnel over more than ROWS_MAX_DAYS (AT-D9). */
export function executionSecondsFor(query: Pick<ResolvedQuery, "window" | "report">): number {
  return query.report.kind === "funnel" && longWindow(query.window) ? 30 : 10;
}

function longWindow(window: UtcWindow): boolean {
  return Math.round((Date.parse(window.dates.to) - Date.parse(window.dates.from)) / DAY_MS) + 1 > ROWS_MAX_DAYS;
}
