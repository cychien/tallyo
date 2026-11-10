import { actionQueryOptions, useActionClient, useActionQuery } from "@parlor/client/react";
import { keepPreviousData, useQueries, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import type { FunnelResult, Interval, QueryInput, RankingResult, TrendResult } from "../../../analytics/index.js";
import { isLive, LIVE_REFRESH_MS, previousRange, rangeOf, type ReportSearch } from "./search.js";
import { useSettled } from "./settling.js";

/** The most metrics one trend or ranking takes. */
export const MAX_QUERY_METRICS = 16;

export function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}

export function useQueryContext() {
  return { client: useActionClient(), queryClient: useQueryClient() };
}

export interface Computed {
  readonly computedAt: string;
  readonly refreshing: boolean;
}

type Report = QueryInput["report"];
type ResultOf<R extends Report> = (R extends { kind: "trend" } ? TrendResult : R extends { kind: "ranking" } ? RankingResult : FunnelResult) & Computed;

/**
 * One report on a site page, under the page's shared range, filters and attribution: keeps the
 * previous answer on screen while a new one loads and refreshes while the range reaches today.
 */
export function useSiteReport<R extends Report>(siteId: string, search: ReportSearch, report: R, options: { readonly enabled?: boolean; readonly filters?: ReportSearch["filters"] } = {}) {
  const input: QueryInput = { siteId, range: rangeOf(search.range), filters: options.filters ?? search.filters, attribution: search.attribution, report };
  const query = useActionQuery("query", input, {
    placeholderData: keepPreviousData,
    refetchInterval: isLive(search.range) ? LIVE_REFRESH_MS : false,
    enabled: options.enabled ?? true,
  });
  return { ...query, data: query.data as ResultOf<R> | undefined };
}

/**
 * The same report over the period just before, for 較前期. It waits for the current result so
 * both use the range the server resolved; off when the page compares nothing.
 */
export function usePreviousReport<R extends Report>(siteId: string, search: ReportSearch, report: R, current: { readonly meta: { readonly range: { readonly from: string; readonly to: string } } } | undefined, options: { readonly filters?: ReportSearch["filters"] } = {}) {
  const enabled = search.compare === "previous" && current !== undefined && search.range !== "all_time";
  const input: QueryInput = {
    siteId,
    range: current ? previousRange(current.meta.range) : rangeOf(search.range),
    filters: options.filters ?? search.filters,
    attribution: search.attribution,
    report,
  };
  const query = useActionQuery("query", input, { enabled, placeholderData: keepPreviousData });
  return { ...query, data: enabled ? (query.data as ResultOf<R> | undefined) : undefined };
}

type TrendMetric = Extract<QueryInput["report"], { kind: "trend" }>["metrics"][number];

/** Trends of the same range and interval over different metrics, as one. */
function joinTrends(parts: readonly (TrendResult & Computed)[]): TrendResult & Computed {
  const [first, ...rest] = parts as [TrendResult & Computed, ...(TrendResult & Computed)[]];
  return rest.reduce(
    (joined, part) => ({
      ...joined,
      metrics: [...joined.metrics, ...part.metrics],
      issues: [...joined.issues, ...part.issues],
      totals: { ...joined.totals, ...part.totals },
      series: joined.series.map((point, index) => ({ ...point, values: { ...point.values, ...part.series[index]?.values } })),
      computedAt: part.computedAt < joined.computedAt ? part.computedAt : joined.computedAt,
      refreshing: joined.refreshing || part.refreshing,
    }),
    first,
  );
}

/**
 * A trend of any number of metrics, asked `MAX_QUERY_METRICS` at a time and joined, with the period
 * before when the page compares. Each side keeps its last whole answer on screen while a new one loads.
 */
export function useWideTrend(siteId: string, search: ReportSearch, interval: Interval, metrics: readonly TrendMetric[]) {
  const context = useQueryContext();
  const groups = chunks(metrics, MAX_QUERY_METRICS);
  const base = { siteId, filters: search.filters, attribution: search.attribution };
  const report = (group: readonly TrendMetric[]): QueryInput["report"] => ({ kind: "trend", interval, metrics: [...group] });
  const current = useQueries({
    queries: groups.map((group) => ({
      ...actionQueryOptions(context, "query", { ...base, range: rangeOf(search.range), report: report(group) }),
      placeholderData: keepPreviousData,
      refetchInterval: isLive(search.range) ? LIVE_REFRESH_MS : (false as const),
    })),
  });
  const resolved = (current[0]?.data as TrendResult | undefined)?.meta.range;
  const comparing = search.compare === "previous" && search.range !== "all_time";
  const previous = useQueries({
    queries: groups.map((group) => ({
      ...actionQueryOptions(context, "query", { ...base, range: resolved ? previousRange(resolved) : rangeOf(search.range), report: report(group) }),
      enabled: comparing && resolved !== undefined,
      placeholderData: keepPreviousData,
    })),
  });
  return {
    current: useJoined(current, true),
    previous: useJoined(previous, comparing),
  };
}

/** `joinTrends`, redone only when a part changes, so the joined trend keeps its identity between renders. */
function useJoinedOnce(parts: readonly (TrendResult & Computed)[] | null): (TrendResult & Computed) | undefined {
  const cache = useRef<{ readonly parts: readonly (TrendResult & Computed)[]; readonly joined: TrendResult & Computed } | null>(null);
  if (!parts) return undefined;
  const cached = cache.current;
  if (!cached || cached.parts.length !== parts.length || cached.parts.some((part, index) => part !== parts[index])) cache.current = { parts, joined: joinTrends(parts) };
  return cache.current!.joined;
}

function useJoined(queries: readonly { readonly data: unknown; readonly isPlaceholderData: boolean; readonly error: unknown }[], wanted: boolean) {
  const parts = queries.map((query) => query.data as (TrendResult & Computed) | undefined);
  const whole = parts.length > 0 && parts.every((part) => part !== undefined) && !queries.some((query) => query.isPlaceholderData);
  const joined = useJoinedOnce(whole ? (parts as (TrendResult & Computed)[]) : null);
  const held = useSettled(null, [joined] as const, whole).data[0];
  const data = wanted ? (joined ?? held) : undefined;
  return { data, isPlaceholderData: wanted && !whole && held !== undefined, error: queries.find((query) => query.error)?.error ?? null };
}
