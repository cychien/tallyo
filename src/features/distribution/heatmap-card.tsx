import { useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";

import type { MetricKey, QueryInput, Range, ReportDefinitionInput, TrendResult } from "../../../analytics/index.js";
import { Heatmap } from "../../components/charts/heatmap.js";
import { TipCard } from "../../components/charts/hover-tip.js";
import { HeatLegend } from "../../components/charts/small-charts.js";
import { Card, CardHeader } from "../../components/ui/card.js";
import { Notice, Skeleton } from "../../components/ui/feedback.js";
import { errorMessage, formatMoney } from "../../lib/format.js";
import { isMoney } from "../report/metrics.js";
import type { Computed } from "../report/queries.js";
import { isLive, LIVE_REFRESH_MS, rangeOf, type RangeKey, type ReportSearch } from "../report/search.js";
import { hourOfWeek, localHourNow, shiftDate, utcOffsetLabel, WEEKDAY_LABELS } from "./hour-of-week.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { isSettling, settling, useSettledView } from "../report/settling.js";
import { MetricMenu } from "./metric-menu.js";
import { HEATMAP_METRICS, labelOf, metricChoices, metricRef } from "./metrics.js";
import type { DistributionPage } from "./page.js";

/** Ranges an hourly trend accepts as they are; longer ones use their last 31 days. */
const HOURLY_RANGES: readonly RangeKey[] = ["today", "yesterday", "7d", "30d", "this_month", "last_month"];
const HOURLY_DAYS = 31;
const HOUR_TICKS = Array.from({ length: 24 }, (_, hour) => (hour % 3 === 0 ? String(hour) : ""));

/** The heatmap's window: the page's range when an hourly trend can cover it, else its last 31 days, never before its first day. */
function heatmapRange(page: DistributionPage): { readonly range: Range; readonly clipped: boolean } | undefined {
  if (HOURLY_RANGES.includes(page.search.range)) return { range: rangeOf(page.search.range), clipped: false };
  const resolved = page.totals?.meta.range;
  if (!resolved) return undefined;
  const from = shiftDate(resolved.to, -(HOURLY_DAYS - 1));
  return from > resolved.from ? { range: { from, to: resolved.to }, clipped: true } : { range: { from: resolved.from, to: resolved.to }, clipped: false };
}

export const HEATMAP_LABEL = "熱力圖";

/**
 * The heatmap as a report to save. A range an hourly trend cannot cover shows its last 31 days on
 * fixed dates; every such range ends today, so it saves as the last 30 days, which keep moving.
 */
export function heatmapChart(search: ReportSearch, metric: MetricKey): { readonly definition: ReportDefinitionInput; readonly note: string | undefined } {
  const fits = HOURLY_RANGES.includes(search.range);
  return {
    definition: { range: fits ? rangeOf(search.range) : { last: "30d" }, filters: search.filters, attribution: search.attribution, report: { kind: "trend", interval: "hour", metrics: [metricRef(metric)] } },
    note: fits ? undefined : "存成近 30 天",
  };
}

function formatAverage(metric: MetricKey, value: number, currency: string): string {
  if (isMoney(metric)) return formatMoney(value, currency);
  return new Intl.NumberFormat("zh-TW", { maximumFractionDigits: value < 10 ? 1 : 0 }).format(value);
}

function hourSpan(hour: number): string {
  return `${hour}:00–${hour + 1}:00`;
}

/** When visitors come: each weekday and local hour, averaged over the hours of the range. */
export function HeatmapCard({
  page,
  metric,
  onChange,
  onSave,
}: {
  readonly page: DistributionPage;
  readonly metric: MetricKey;
  readonly onChange: (metric: MetricKey) => void;
  readonly onSave?: (() => void) | undefined;
}) {
  const span = heatmapRange(page);
  const input: QueryInput | undefined = span && {
    siteId: page.siteId,
    range: span.range,
    filters: page.search.filters,
    attribution: page.search.attribution,
    report: { kind: "trend", interval: "hour", metrics: [metricRef(metric)] },
  };
  const query = useActionQuery("query", input ?? ({} as QueryInput), {
    enabled: input !== undefined,
    placeholderData: keepPreviousData,
    refetchInterval: isLive(page.search.range) ? LIVE_REFRESH_MS : false,
  });
  const stale = isSettling(query);
  const shownMetric = useSettledView(metric, !stale);
  const result = input ? (query.data as (TrendResult & Computed) | undefined) : undefined;
  const timezone = result?.meta.range.timezone ?? page.totals?.meta.range.timezone;
  return (
    <Card>
      <CardHeader
        title={HEATMAP_LABEL}
        sub={
          timezone ? (
            <>
              時區 {timezone} ({utcOffsetLabel(timezone)})
              {span?.clipped ? " · 每小時資料最多 31 天，這裡只計最近 31 天" : null}
            </>
          ) : null
        }
        actions={
          <div className="flex items-center">
            {onSave ? <SaveChartButton chart={HEATMAP_LABEL} onClick={onSave} /> : null}
            <MetricMenu label="熱力圖的指標" value={metric} onChange={onChange} choices={metricChoices(HEATMAP_METRICS, page.goals, true)} goals={page.goals} />
          </div>
        }
      />
      {query.error ? (
        <div className="px-[18px] pt-1.5 pb-4">
          <Notice tone="error">{errorMessage(query.error)}</Notice>
        </div>
      ) : (
        <HourOfWeekHeatmap result={result} metric={shownMetric} label={labelOf(shownMetric, page.goals)} stale={stale} />
      )}
    </Card>
  );
}

/** An hourly trend folded into weekday by local hour, its peak under it; a skeleton until it loads. */
export function HourOfWeekHeatmap({ result, metric, label, stale = false }: { readonly result: TrendResult | undefined; readonly metric: MetricKey; readonly label: string; readonly stale?: boolean }) {
  const grid = result ? hourOfWeek(result.series, metric, localHourNow(result.meta.range.timezone)) : undefined;
  const currency = result?.meta.currency ?? "TWD";
  return (
    <div aria-busy={stale || undefined} className={settling(stale)}>
      <div className="px-[18px] pt-1.5">
        {grid ? (
          <Heatmap
            label={`每週各時段的平均每小時${label}`}
            rowLabels={WEEKDAY_LABELS}
            columnLabels={HOUR_TICKS}
            values={grid.means}
            renderTip={(weekday, hour, value, color) => (
              <TipCard
                title={`${WEEKDAY_LABELS[weekday]} ${hourSpan(hour)}`}
                rows={[
                  { color, label: `平均每小時${label}`, value: formatAverage(metric, value, currency) },
                  { muted: true, label: "平均自", value: `${grid.counts[weekday]![hour]} 個小時` },
                ]}
              />
            )}
          />
        ) : (
          <Skeleton className="h-[213px] w-full rounded-lg" />
        )}
      </div>
      <div className="mx-[18px] mt-2.5 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-64 flex-1 text-12.5 text-mute-2 [&_b]:font-medium [&_b]:text-ink">
          {grid?.peak ? (
            <>
              高峰在 <b>{WEEKDAY_LABELS[grid.peak.weekday]} {hourSpan(grid.peak.hour)}</b>，平均每小時{label} <b>{formatAverage(metric, grid.peak.value, currency)}</b>
            </>
          ) : grid ? (
            "這段期間沒有資料"
          ) : null}
        </p>
        <HeatLegend className="ml-auto" />
      </div>
    </div>
  );
}
