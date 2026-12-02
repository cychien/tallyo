import { actionQueryOptions, useActionQuery } from "@parlor/client/react";
import { keepPreviousData, useQueries } from "@tanstack/react-query";

import type { GoalSummary } from "../../../actions/goals.js";
import type { MetricKey, QueryInput, RankingResult, TrendResult } from "../../../analytics/index.js";
import { chunks, type Computed, MAX_QUERY_METRICS, usePreviousReport, useQueryContext, useSiteReport } from "../report/queries.js";
import { isSettling } from "../report/settling.js";
import { comparesPrevious, intervalOf, isLive, liveRefresh, previousRange, rangeOf, type ReportSearch } from "../report/search.js";

/** Two metrics per goal. */
const GOALS_PER_QUERY = MAX_QUERY_METRICS / 2;

export type Goal = GoalSummary;

export interface GoalNumbers {
  readonly conversions: number | null;
  readonly rate: number | null;
}

export const conversionsKey = (goal: string): MetricKey => `goal:${goal}:conversions` as MetricKey;
export const rateKey = (goal: string): MetricKey => `goal:${goal}:rate` as MetricKey;

function baseInput(siteId: string, search: ReportSearch): Omit<QueryInput, "report" | "range"> {
  return { siteId, filters: search.filters, attribution: search.attribution };
}

/**
 * Every goal's conversions and rate over the page's range, as one trend per eight goals: the
 * totals fill the goals table, the series draw the checked goals' trend. The previous period's
 * totals come along for 較前期 when the page compares.
 */
export function useGoalTrends(siteId: string, search: ReportSearch, goals: readonly Goal[]) {
  const context = useQueryContext();
  const interval = intervalOf(search);
  const groups = chunks(goals, GOALS_PER_QUERY);
  const live = isLive(search.range);
  const reportOf = (group: readonly Goal[]): QueryInput["report"] => ({
    kind: "trend",
    interval,
    metrics: group.flatMap((goal) => [
      { goal: goal.id, measure: "conversions" as const },
      { goal: goal.id, measure: "rate" as const },
    ]),
  });

  const current = useQueries({
    queries: groups.map((group) => ({
      ...actionQueryOptions(context, "query", { ...baseInput(siteId, search), range: rangeOf(search.range), report: reportOf(group) }),
      placeholderData: keepPreviousData,
      ...liveRefresh(live),
    })),
  });
  const results = current.map((query) => query.data as (TrendResult & Computed) | undefined);
  const resolved = results[0]?.meta.range;
  const comparing = comparesPrevious(search.range);

  const previous = useQueries({
    queries: groups.map((group) => ({
      ...actionQueryOptions(context, "query", {
        ...baseInput(siteId, search),
        range: resolved ? previousRange(resolved) : rangeOf(search.range),
        report: reportOf(group),
      }),
      enabled: comparing && resolved !== undefined,
      placeholderData: keepPreviousData,
    })),
  });

  const totals = new Map<string, GoalNumbers>();
  for (const result of results) {
    if (!result) continue;
    for (const goal of goals) {
      const conversions = result.totals[conversionsKey(goal.id)];
      if (conversions === undefined) continue;
      totals.set(goal.id, { conversions, rate: result.totals[rateKey(goal.id)] ?? null });
    }
  }
  const previousTotals = new Map<string, number | null>();
  if (comparing) {
    for (const query of previous) {
      const result = query.data as TrendResult | undefined;
      if (!result) continue;
      for (const goal of goals) {
        const conversions = result.totals[conversionsKey(goal.id)];
        if (conversions !== undefined) previousTotals.set(goal.id, conversions);
      }
    }
  }

  return {
    interval,
    results,
    resolved,
    comparing,
    totals,
    previousTotals,
    loading: current.some((query) => query.isPending),
    stale: current.some(isSettling) || (comparing && previous.some(isSettling)),
    error: current.find((query) => query.error)?.error ?? null,
  };
}

/** Each goal's top source under the page's attribution: a one-row `source` ranking per goal. */
export function useTopSources(siteId: string, search: ReportSearch, goals: readonly Goal[]) {
  const context = useQueryContext();
  const queries = useQueries({
    queries: goals.map((goal) => ({
      ...actionQueryOptions(context, "query", {
        ...baseInput(siteId, search),
        range: rangeOf(search.range),
        report: { kind: "ranking", dimension: "source", metrics: [{ goal: goal.id, measure: "conversions" }], limit: 1 },
      }),
      placeholderData: keepPreviousData,
      ...liveRefresh(isLive(search.range)),
    })),
  });
  const sources = new Map<string, { readonly loading: boolean; readonly source: string | null }>();
  goals.forEach((goal, index) => {
    const query = queries[index]!;
    const row = (query.data as RankingResult | undefined)?.rows[0];
    const credited = row && (row.values[conversionsKey(goal.id)] ?? 0) > 0 ? row.value : null;
    sources.set(goal.id, { loading: query.isPending, source: credited });
  });
  return { sources, stale: queries.some(isSettling) };
}

export interface EventRow {
  readonly name: string;
  readonly events: number;
  readonly visitors: number;
  readonly previousVisitors: number | null | undefined;
  /** The site's first event of this name ever, before the range too. */
  readonly firstSeenAt: string | null;
  readonly lastSeenAt: string | null;
}

const EVENT_REPORT = { kind: "ranking", dimension: "event", metrics: ["visitors", "events"], sort: "visitors", limit: 200 } as const satisfies QueryInput["report"];

/**
 * Every custom event the site received in the range: times fired and persons, under the page's
 * filters, against the previous period, with when each first arrived and was last seen.
 */
export function useEventStats(siteId: string, search: ReportSearch) {
  const current = useSiteReport(siteId, search, EVENT_REPORT);
  const result = current.data;
  const previous = usePreviousReport(siteId, search, EVENT_REPORT, result);
  const comparing = comparesPrevious(search.range);
  const live = isLive(search.range);
  const seen = useActionQuery("listEventNames", { siteId, range: rangeOf(search.range) }, { placeholderData: keepPreviousData, ...liveRefresh(live) });

  const previousRows = previous.data?.rows;
  const previousByName = new Map(previousRows?.map((row) => [row.value, row.values.visitors ?? 0]));
  const seenByName = new Map(seen.data?.map((item) => [item.name, item]));
  const rows: EventRow[] = (result?.rows ?? [])
    .filter((row) => !row.value.startsWith("$"))
    .map((row) => ({
      name: row.value,
      events: row.values.events ?? 0,
      visitors: row.values.visitors ?? 0,
      previousVisitors: !comparing ? undefined : previousRows ? (previousByName.get(row.value) ?? 0) : null,
      firstSeenAt: seenByName.get(row.value)?.firstSeenAt ?? null,
      lastSeenAt: seenByName.get(row.value)?.lastSeenAt ?? null,
    }));
  const stale = isSettling(current) || (comparing && isSettling(previous)) || isSettling(seen);
  return { rows, result, comparing, truncated: result?.truncated ?? false, loading: current.isPending, stale, error: current.error };
}
