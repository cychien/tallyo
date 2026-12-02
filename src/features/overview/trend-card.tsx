import { Target02Icon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { Interval, MetricKey, TrendResult } from "../../../analytics/index.js";
import { ChartLegend, TrendChart, type TrendSeries } from "../../components/charts/trend-chart.js";
import { MinuteBars } from "../../components/charts/small-charts.js";
import { Icon } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { Delta, Skeleton } from "../../components/ui/feedback.js";
import { KPI_VALUE_LINK, KpiTile } from "../../components/ui/kpi.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { changeOf, formatNumber } from "../../lib/format.js";
import { changeKind, formatMetric, formatMetricAxis, isMoney, isRate, lowerIsBetter } from "../report/metrics.js";
import type { ReportSearch } from "../report/search.js";
import { settling } from "../report/settling.js";
import { bucketTick, bucketTitle, trendRows } from "../report/trend.js";
import { KPI_HINTS, KPI_METRICS, overviewLabel } from "./metrics.js";
import { metricSegment, type SegmentSearch } from "../visitors/segment.js";
import type { LiveVisitors } from "./live.js";

const m = messages({
  "zh-TW": {
    previous: "前一期間",
    liveHint: "近 {n} 分鐘內在網站上有活動的不重複訪客，同一人登入後跨裝置只算一位；看全站，不套用篩選，每 10 秒更新",
    live: "當前線上",
    minutes: "最近 30 分鐘，每分鐘的不重複訪客",
    who: "看看是哪些訪客",
    whoOnline: "看看現在誰在線上",
  },
  "zh-CN": {
    previous: "上一期间",
    liveHint: "近 {n} 分钟内在网站上有活动的独立访客，同一人登录后跨设备只算一位；看全站，不应用筛选，每 10 秒更新",
    live: "当前在线",
    minutes: "最近 30 分钟，每分钟的独立访客",
    who: "看看是哪些访客",
    whoOnline: "看看现在谁在线",
  },
  en: {
    previous: "Previous period",
    liveHint: "Unique visitors active on the site in the last {n} minutes, a signed-in person counted once across devices; whole site, filters not applied, updated every 10 seconds",
    live: "Online now",
    minutes: "Unique visitors per minute, last 30 minutes",
    who: "See who they are",
    whoOnline: "See who is online",
  },
});

const CURRENT_COLOR = "var(--color-brand)";
const PREVIOUS_COLOR = "var(--color-sand-chart)";

/**
 * Fillers that complete the KPI grid's last row at 2, 3 and 5 columns, so the white tiles and
 * the hairline gaps between them always form a full rectangle.
 */
function fillerClasses(tiles: number): string[] {
  const missing = (columns: number) => (columns - (tiles % columns)) % columns;
  const [two, three, five] = [missing(2), missing(3), missing(5)];
  return Array.from({ length: Math.max(two, three, five) }, (_, index) =>
    cx(index < two ? "block" : "hidden", index < three ? "@xl/main:block" : "@xl/main:hidden", index < five ? "@5xl/main:block" : "@5xl/main:hidden"),
  );
}

/** A KPI value linking to the visitor list narrowed to the people it counts. */
function VisitorsLink({ siteId, search, segment, title, children }: { readonly siteId: string; readonly search: ReportSearch; readonly segment: SegmentSearch | undefined; readonly title: string; readonly children: ReactNode }) {
  return (
    <Link to="/sites/$siteId/visitors" params={{ siteId }} search={{ ...search, segment }} title={title} className={KPI_VALUE_LINK}>
      {children}
    </Link>
  );
}

export function TrendCard({
  siteId,
  search,
  trend,
  previous,
  comparing,
  live,
  pinnedGoals,
  goalNames,
  metric,
  onMetric,
  interval,
  rangeLabel,
  stale,
}: {
  readonly siteId: string;
  /** The page's range, attribution and filters, which a value's visitor list keeps. */
  readonly search: ReportSearch;
  readonly trend: TrendResult | undefined;
  readonly previous: TrendResult | undefined;
  readonly comparing: boolean;
  readonly live: LiveVisitors | undefined;
  readonly pinnedGoals: readonly MetricKey[];
  readonly goalNames: ReadonlyMap<string, string>;
  readonly metric: MetricKey;
  readonly onMetric: (metric: MetricKey) => void;
  readonly interval: Interval;
  readonly rangeLabel: string;
  /** Earlier numbers shown while the ones asked for load. */
  readonly stale: boolean;
}) {
  const currency = trend?.meta.currency ?? "TWD";
  const fade = settling(stale);
  const tile = (key: MetricKey, label: ReactNode, hint?: string) => {
    const value = trend?.totals[key];
    const shown = formatMetric(key, value, currency);
    return (
      <KpiTile
        key={key}
        label={label}
        hint={hint}
        selected={metric === key}
        onSelect={() => onMetric(key)}
        value={
          trend ? (
            <span className={fade}>
              {typeof value === "number" && value > 0 ? (
                <VisitorsLink siteId={siteId} search={search} segment={metricSegment(key)} title={m("who")}>
                  {shown}
                </VisitorsLink>
              ) : (
                shown
              )}
            </span>
          ) : (
            <Skeleton className="my-1 h-5 w-24" />
          )
        }
        foot={comparing ? <Delta value={changeOf(value, previous?.totals[key], changeKind(key))} kind={changeKind(key)} invert={lowerIsBetter(key)} className={fade} /> : null}
      />
    );
  };
  const fillers = fillerClasses(KPI_METRICS.length + 1 + pinnedGoals.length);
  const series: TrendSeries[] = [
    { key: "current", label: rangeLabel, color: CURRENT_COLOR, fill: true },
    ...(comparing && previous ? [{ key: "previous", label: m("previous"), color: PREVIOUS_COLOR, dashed: true }] : []),
  ];
  const multiDay = trend ? trend.meta.range.from !== trend.meta.range.to : false;
  return (
    <Card>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-t-card border-b border-line-2 bg-line-2 @xl/main:grid-cols-3 @5xl/main:grid-cols-5">
        {KPI_METRICS.map((key) => tile(key, overviewLabel(key, goalNames), KPI_HINTS[key]))}
        <LiveTile siteId={siteId} search={search} live={live} />
        {pinnedGoals.map((key) =>
          tile(
            key,
            <>
              <Icon icon={Target02Icon} size={12} className="mr-[5px] text-brand" />
              <span className="truncate">{overviewLabel(key, goalNames)}</span>
            </>,
          ),
        )}
        {fillers.map((className, index) => (
          <div key={index} aria-hidden className={cx("hatch", className)} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-[18px] pt-3.5 pb-0.5">
        <h3 className="text-14 font-medium text-ink">{overviewLabel(metric, goalNames)}</h3>
        <div className="ml-auto">
          <ChartLegend series={series} />
        </div>
      </div>
      <div aria-busy={stale || undefined} className={cx("mx-[18px] mt-1.5 mb-3", fade)}>
        {trend ? (
          <TrendChart
            data={trendRows(trend, metric, interval, comparing ? previous : undefined)}
            series={series}
            height={236}
            yWidth={isMoney(metric) ? 64 : 48}
            allowDecimals={isRate(metric) || metric === "revenue_per_visitor"}
            formatX={(x) => bucketTick(x, interval, multiDay)}
            formatTooltipX={(x) => bucketTitle(x, interval)}
            formatY={(value) => formatMetricAxis(metric, value, currency)}
            formatTooltipY={(value) => formatMetric(metric, value, currency)}
          />
        ) : (
          <Skeleton className="h-[236px]" />
        )}
      </div>
    </Card>
  );
}

function LiveTile({ siteId, search, live }: { readonly siteId: string; readonly search: ReportSearch; readonly live: LiveVisitors | undefined }) {
  return (
    <KpiTile
      hint={m("liveHint", { n: live?.windowMinutes ?? 5 })}
      label={
        <span className="flex items-center gap-[7px]">
          <i className="relative size-[7px] rounded-full bg-brand after:absolute after:-inset-1 after:animate-ping-soft after:rounded-full after:bg-brand" />
          {m("live")}
        </span>
      }
      value={
        !live ? (
          <Skeleton className="my-1 h-5 w-10" />
        ) : live.now > 0 ? (
          <VisitorsLink siteId={siteId} search={{ ...search, range: "today", filters: [] }} segment="online" title={m("whoOnline")}>
            {formatNumber(live.now)}
          </VisitorsLink>
        ) : (
          formatNumber(live.now)
        )
      }
      foot={<span title={m("minutes")}>{live ? <MinuteBars values={live.minutes} className="mt-px" /> : <span className="block h-4" />}</span>}
    />
  );
}
