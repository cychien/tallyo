import { actionQueryOptions, useActionClient } from "@parlor/client/react";
import { ChartLineData01Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData, useQueries, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type { Interval, MetricKey, QueryInput, TrendResult } from "../../../analytics/index.js";
import { TrendChart, type TrendRow, type TrendSeries } from "../../components/charts/trend-chart.js";
import { EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { messages } from "../../i18n/index.js";
import { errorMessage } from "../../lib/format.js";
import { formatMetric, formatMetricAxis, isMoney, isRate, metricRefOf } from "../report/metrics.js";
import { isSettling, settling, useSettled } from "../report/settling.js";
import { isLive, liveRefresh, rangeOf, type ReportSearch } from "../report/search.js";
import { bucketTick, bucketTitle, currentBucket } from "../report/trend.js";

const m = messages({
  "zh-TW": { site: "全站" },
  "zh-CN": { site: "全站" },
  en: { site: "Whole site" },
});

export const SITE_LINE_COLOR = "var(--color-mute-2)";
const SITE_KEY = "__site";

/** One line of a comparison: the visits its filters draw, under a name and a color. */
export interface CompareLine {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  readonly filters: ReportSearch["filters"];
}

/** The page's own filters as a dashed line, for a comparison against the whole site. */
export function siteLine(search: ReportSearch): CompareLine & { readonly dashed: true } {
  return { key: SITE_KEY, label: m("site"), color: SITE_LINE_COLOR, filters: search.filters, dashed: true };
}

/**
 * One trend per line, since a trend has no breakdown: each with its own filters, all on the range
 * and interval of the page, so the lines share buckets. `metrics` beyond the drawn one give totals.
 */
export function useLineTrends(siteId: string, search: ReportSearch, lines: readonly CompareLine[], metrics: readonly MetricKey[], interval: Interval) {
  const client = useActionClient();
  const queryClient = useQueryClient();
  const queries = useQueries({
    queries: lines.map((line) => {
      const input: QueryInput = {
        siteId,
        range: rangeOf(search.range),
        filters: line.filters,
        attribution: search.attribution,
        report: { kind: "trend", interval, metrics: metrics.map(metricRefOf) },
      };
      return { ...actionQueryOptions({ client, queryClient }, "query", input), placeholderData: keepPreviousData, ...liveRefresh(isLive(search.range)) };
    }),
  });
  const results = queries.map((query) => query.data as TrendResult | undefined);
  return {
    results,
    error: queries.find((query) => query.error)?.error,
    stale: queries.some((query) => query.data === undefined || isSettling(query)) && results.some((result) => result !== undefined),
  };
}

export type LineTrends = ReturnType<typeof useLineTrends>;

function chartRows(results: readonly (TrendResult | undefined)[], lines: readonly CompareLine[], metric: MetricKey, interval: Interval): TrendRow[] {
  const base = results.find((result) => result !== undefined);
  if (!base) return [];
  const now = currentBucket(base.meta.range.timezone, interval);
  return base.series.map((point, index) => {
    const row: Record<string, string | number | null> = { x: point.start };
    lines.forEach((line, slot) => {
      const value = results[slot]?.series[index]?.values[metric];
      row[line.key] = point.start <= now ? (value ?? null) : null;
    });
    return row as TrendRow;
  });
}

/** The compared lines over the range, a dashed one for the whole site when it is among them. */
export function CompareChart({
  lines,
  trends,
  metric,
  interval,
  choosing = false,
  empty,
  emptyAction,
}: {
  readonly lines: readonly CompareLine[];
  readonly trends: LineTrends;
  readonly metric: MetricKey;
  readonly interval: Interval;
  /** What is compared is still being worked out, such as the ranking's top values. */
  readonly choosing?: boolean;
  readonly empty: ReactNode;
  readonly emptyAction?: ReactNode;
}) {
  const shown = useSettled({ metric, lines, interval }, trends.results, !trends.stale);
  const results = shown.data;
  const loaded = results.length > 0 && results.every((result) => result !== undefined);
  const first = results.find((result) => result !== undefined);
  const currency = first?.meta.currency ?? "TWD";
  const range = first?.meta.range;
  const multiDay = range !== undefined && range.from !== range.to;
  const drawn = shown.view;
  const series: TrendSeries[] = drawn.lines.map((line) => ({ key: line.key, label: line.label, color: line.color, dashed: line.key === SITE_KEY }));

  if (choosing || (lines.length > 0 && first === undefined && !trends.error)) return <Skeleton className="h-[220px]" />;
  if (lines.length === 0) return <EmptyState icon={ChartLineData01Icon} title={empty} action={emptyAction} className="h-[220px] content-center py-0" />;
  if (trends.error && !loaded) return <div className="grid h-[220px] place-items-center text-13 text-danger">{errorMessage(trends.error)}</div>;
  return (
    <div aria-busy={trends.stale || undefined} className={settling(trends.stale)}>
      <TrendChart
        data={chartRows(results, drawn.lines, drawn.metric, drawn.interval)}
        series={series}
        height={220}
        allowDecimals={isRate(drawn.metric)}
        yWidth={isMoney(drawn.metric) ? 68 : 52}
        formatTooltipY={(value) => formatMetric(drawn.metric, value, currency)}
        formatY={(value) => formatMetricAxis(drawn.metric, value, currency)}
        formatX={(x) => bucketTick(x, drawn.interval, multiDay)}
        formatTooltipX={(x) => bucketTitle(x, drawn.interval)}
      />
    </div>
  );
}
