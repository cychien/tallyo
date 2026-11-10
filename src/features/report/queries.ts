import { useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";

import type { FunnelResult, QueryInput, RankingResult, TrendResult } from "../../../analytics/index.js";
import { isLive, LIVE_REFRESH_MS, previousRange, rangeOf, type ReportSearch } from "./search.js";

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
