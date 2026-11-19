import { actionQueryOptions, useActionClient } from "@parlor/client/react";
import { Cancel01Icon, ChartLineData01Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData, useQueries, useQueryClient } from "@tanstack/react-query";

import type { Interval, MetricKey, QueryInput, TrendResult } from "../../../analytics/index.js";
import { TrendChart, type TrendRow, type TrendSeries } from "../../components/charts/trend-chart.js";
import { Icon } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { sourceText } from "../../components/ui/source-label.js";
import { messages } from "../../i18n/index.js";
import { errorMessage } from "../../lib/format.js";
import { formatMetric, formatMetricAxis, isMoney, isRate, metricRefOf } from "../report/metrics.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { isSettling, settling, useSettled } from "../report/settling.js";
import { isLive, liveRefresh, rangeOf, type ReportSearch } from "../report/search.js";
import { bucketTick, bucketTitle, currentBucket } from "../report/trend.js";

const m = messages({
  "zh-TW": { compared: "比較中的來源", stop: "不再比較 {source}", title: "來源趨勢比較", empty: "在下方排行勾選來源，比較它們的走勢" },
  en: { compared: "Sources being compared", stop: "Stop comparing {source}", title: "Sources compared over time", empty: "Check sources in the ranking below to compare their trends" },
});

export interface ComparedSource {
  readonly source: string;
  readonly color: string;
}

/** What the page ranks by: sources, channels, the tracking links with their owners or tags, or a UTM field. */
export const RANKED_DIMENSIONS = ["source", "channel", "link", "link_owner", "link_tag", "utm_source", "utm_medium", "campaign", "utm_content", "utm_term"] as const;
export type RankedDimension = (typeof RANKED_DIMENSIONS)[number];

/** The filters that narrow a trend to one ranked value: the page's own, with its filters on that dimension replaced. */
export function sourceFilters(filters: ReportSearch["filters"], sources: readonly string[], dimension: RankedDimension = "source"): ReportSearch["filters"] {
  return [...filters.filter((filter) => filter.dimension !== dimension), { dimension, op: "is", values: [...sources] }];
}

/**
 * One trend query per compared source, since a trend has no breakdown: each narrows the page's
 * filters to its source, and the lines share buckets because they share the range and interval.
 */
function useSourceTrends(siteId: string, search: ReportSearch, sources: readonly ComparedSource[], metric: MetricKey, interval: Interval, dimension: RankedDimension) {
  const client = useActionClient();
  const queryClient = useQueryClient();
  return useQueries({
    queries: sources.map(({ source }) => {
      const input: QueryInput = {
        siteId,
        range: rangeOf(search.range),
        filters: sourceFilters(search.filters, [source], dimension),
        attribution: search.attribution,
        report: { kind: "trend", interval, metrics: [metricRefOf(metric)] },
      };
      return {
        ...actionQueryOptions({ client, queryClient }, "query", input),
        placeholderData: keepPreviousData,
        ...liveRefresh(isLive(search.range)),
      };
    }),
  });
}

function chartRows(results: readonly (TrendResult | undefined)[], sources: readonly ComparedSource[], metric: MetricKey, interval: Interval): TrendRow[] {
  const base = results.find((result) => result !== undefined);
  if (!base) return [];
  const now = currentBucket(base.meta.range.timezone, interval);
  return base.series.map((point, index) => {
    const row: Record<string, string | number | null> = { x: point.start };
    sources.forEach(({ source }, slot) => {
      const value = results[slot]?.series[index]?.values[metric];
      row[source] = point.start <= now ? (value ?? null) : null;
    });
    return row as TrendRow;
  });
}

/** The compared sources as removable chips over their lines, one color each. */
export function SourceTrendCard({
  siteId,
  search,
  sources,
  choosing,
  ambiguous,
  metric,
  interval,
  onRemove,
  onSave,
  dimension = "source",
  labelOf,
}: {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly sources: readonly ComparedSource[];
  /** The default sources come from the ranking, which has not answered yet. */
  readonly choosing: boolean;
  readonly ambiguous: ReadonlySet<string>;
  readonly metric: MetricKey;
  readonly interval: Interval;
  readonly onRemove: (source: string) => void;
  readonly onSave: (() => void) | undefined;
  readonly dimension?: RankedDimension;
  /** A ranked value's name when it is not a source (a link's, an owner's). */
  readonly labelOf?: ((value: string) => string) | undefined;
}) {
  const textOf = (value: string) => labelOf?.(value) ?? sourceText(value, ambiguous.has(value));
  const queries = useSourceTrends(siteId, search, sources, metric, interval, dimension);
  const stale = queries.some((query) => query.data === undefined || isSettling(query)) && queries.some((query) => query.data !== undefined);
  const shown = useSettled({ metric, sources, interval }, queries.map((query) => query.data as TrendResult | undefined), !stale);
  const results = shown.data;
  const error = queries.find((query) => query.error)?.error;
  const loaded = results.length > 0 && results.every((result) => result !== undefined);
  const currency = results.find((result) => result !== undefined)?.meta.currency ?? "TWD";
  const range = results.find((result) => result !== undefined)?.meta.range;
  const multiDay = range !== undefined && range.from !== range.to;
  const drawn = shown.view;
  const series: TrendSeries[] = drawn.sources.map(({ source, color }) => ({ key: source, label: textOf(source), color }));

  return (
    <Card className="mt-4">
      <header className="relative flex min-h-[52px] flex-wrap items-center gap-x-2.5 gap-y-2 pt-2.5 pr-12 pb-1.5 pl-[18px]">
        {choosing ? (
          <Skeleton className="h-[26px] w-48 rounded-[7px]" />
        ) : sources.length > 0 ? (
          <ul aria-label={m("compared")} className="flex min-w-0 flex-wrap gap-1.5">
            {sources.map(({ source, color }) => (
              <li key={source} className="flex h-[26px] min-w-0 items-center gap-1.5 rounded-[7px] bg-well pr-1.5 pl-[9px] text-12.5 font-medium text-ink">
                <i className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} />
                <span className="truncate">{textOf(source)}</span>
                <button
                  type="button"
                  aria-label={m("stop", { source: textOf(source) })}
                  onClick={() => onRemove(source)}
                  className="grid size-4 shrink-0 place-items-center rounded-[4px] text-faint hover:bg-white hover:text-ink"
                >
                  <Icon icon={Cancel01Icon} size={12} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <h2 className="text-14 font-medium text-ink">{m("title")}</h2>
        )}
        {onSave ? <SaveChartButton chart={m("title")} onClick={onSave} className="absolute top-2.5 right-3.5" /> : null}
      </header>
      <div className="px-[18px] pt-1 pb-3">
        {choosing ? (
          <Skeleton className="h-[200px]" />
        ) : sources.length === 0 ? (
          <EmptyState icon={ChartLineData01Icon} title={m("empty")} className="h-[200px] content-center py-0" />
        ) : error && !loaded ? (
          <div className="grid h-[200px] place-items-center text-13 text-danger">{errorMessage(error)}</div>
        ) : !results.some((result) => result !== undefined) ? (
          <Skeleton className="h-[200px]" />
        ) : (
          <div aria-busy={stale || undefined} className={settling(stale)}>
            <TrendChart
              data={chartRows(results, drawn.sources, drawn.metric, drawn.interval)}
              series={series}
              height={200}
              allowDecimals={isRate(drawn.metric)}
              yWidth={isMoney(drawn.metric) ? 68 : 52}
              formatTooltipY={(value) => formatMetric(drawn.metric, value, currency)}
              formatY={(value) => formatMetricAxis(drawn.metric, value, currency)}
              formatX={(x) => bucketTick(x, drawn.interval, multiDay)}
              formatTooltipX={(x) => bucketTitle(x, drawn.interval)}
            />
          </div>
        )}
      </div>
    </Card>
  );
}
