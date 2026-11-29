import { type ReactNode, useState } from "react";

import { DIMENSIONS, type DimensionName, type MetricKey, type MetricName, type RankingResult, type ReportDefinitionInput, supportsFirstTouch } from "../../../analytics/index.js";
import { BarList, type BarListRow } from "../../components/charts/bar-list.js";
import { TipCard, type TipRow } from "../../components/charts/hover-tip.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatPercent } from "../../lib/format.js";
import { formatMetric, metricLabel } from "../report/metrics.js";
import { type Computed, useSiteReport } from "../report/queries.js";
import { rangeOf, type ReportSearch } from "../report/search.js";
import { settling } from "../report/settling.js";
import { describeValue } from "./dimension-values.js";
import { hasShare, labelOf, metricRef, REVENUE_DETAIL, shareBase, shareHeader, shareOfAllHeader, uniqueMetrics } from "./metrics.js";
import type { DistributionPage } from "./page.js";

const m = messages({
  "zh-TW": { collapse: "收合", more: "再顯示 {n} 筆" },
  "zh-CN": { collapse: "收起", more: "再显示 {n} 条" },
  en: { collapse: "Show less", more: "Show {n} more" },
});

export type RankingDetail = "revenue" | "plain";

export interface RankingOptions {
  readonly detail?: RankingDetail;
  readonly extra?: readonly MetricName[];
  readonly limit?: number;
}

/** What a card ranks: the dimension, the options its rows need, and its name as a saved chart. */
export interface CardRanking {
  readonly dimension: DimensionName;
  readonly options: RankingOptions;
  readonly label: string;
}

/**
 * One dimension ranked by `metric` under the page's attribution. Dimensions the first-touch tuple
 * does not record (page, event, hostname) fall back to the default model.
 */
function rankingQuery(search: ReportSearch, dimension: DimensionName, metric: MetricKey, { detail = "plain", extra = [], limit = 50 }: RankingOptions) {
  const attribution = search.attribution === "first_touch" && !supportsFirstTouch(DIMENSIONS[dimension]) ? "last_non_direct" : search.attribution;
  const metrics = uniqueMetrics([metric, ...(detail === "revenue" ? REVENUE_DETAIL : (["pageviews", "visitors"] as const)), ...extra]);
  return { attribution, report: { kind: "ranking", dimension, metrics: metrics.map(metricRef), sort: metricRef(metric), limit } } as const;
}

export function useRanking(page: DistributionPage, dimension: DimensionName, metric: MetricKey, options: RankingOptions = {}) {
  const { attribution, report } = rankingQuery(page.search, dimension, metric, options);
  return useSiteReport(page.siteId, { ...page.search, attribution }, report);
}

/** The ranking a card shows, as a report definition to save. */
export function rankingDefinition(search: ReportSearch, ranking: CardRanking, metric: MetricKey): ReportDefinitionInput {
  const { attribution, report } = rankingQuery(search, ranking.dimension, metric, ranking.options);
  return { range: rangeOf(search.range), filters: search.filters, attribution, report };
}

export interface RankingRowOptions {
  readonly detail?: RankingDetail;
  readonly tag?: ((value: string) => ReactNode) | undefined;
  /** A city's country, so its row shows the flag. */
  readonly cityCountries?: Readonly<Record<string, string>> | undefined;
  readonly extraTip?: ((row: RankingResult["rows"][number]) => readonly TipRow[]) | undefined;
}

const VALUE_COLOR = "var(--color-heat-4)";
const REVENUE_COLOR = "var(--color-sand-chart)";

/** A ranking's rows as bar rows: value, share of the page total, and a tooltip with the numbers behind them. */
export function rankingRows(page: DistributionPage, dimension: DimensionName, metric: MetricKey, result: (RankingResult & Computed) | undefined, options: RankingRowOptions = {}): BarListRow[] {
  if (!result) return [];
  const currency = result.meta.currency;
  const base = shareBase(metric, page.totals?.totals);
  return result.rows.map((row) => {
    const value = row.values[metric] ?? null;
    const described = describeValue(dimension, row.value, options.cityCountries?.[row.value]);
    const share = base !== null && value !== null ? value / base : null;
    const tip: TipRow[] = [{ color: VALUE_COLOR, label: labelOf(metric, page.goals), value: formatMetric(metric, value, currency) }];
    if (share !== null) tip.push({ muted: true, label: shareOfAllHeader(metric, page.goals), value: formatPercent(share) });
    if (metric !== "pageviews" && row.values.pageviews !== undefined) tip.push({ color: VALUE_COLOR, label: metricLabel("pageviews"), value: formatMetric("pageviews", row.values.pageviews, currency) });
    if (options.detail === "revenue") {
      if (metric !== "visitors") tip.push({ color: VALUE_COLOR, label: metricLabel("visitors"), value: formatMetric("visitors", row.values.visitors, currency) });
      if (metric !== "revenue") tip.push({ color: REVENUE_COLOR, label: metricLabel("revenue"), value: formatMetric("revenue", row.values.revenue, currency) });
      tip.push(
        { muted: true, divided: true, label: metricLabel("revenue_per_visitor"), value: formatMetric("revenue_per_visitor", row.values.revenue_per_visitor, currency) },
        ...(metric === "revenue_rate" ? [] : [{ muted: true, label: metricLabel("revenue_rate"), value: formatMetric("revenue_rate", row.values.revenue_rate, currency) }]),
      );
    }
    if (options.extraTip) tip.push(...options.extraTip(row));
    return {
      key: row.value,
      label: described.label,
      icon: described.icon,
      tag: options.tag?.(row.value),
      selectable: row.value !== "",
      value,
      display: formatMetric(metric, value, currency),
      share: hasShare(metric) ? formatPercent(share) : undefined,
      tip: (
        <TipCard
          title={
            <>
              {described.icon}
              <span className="min-w-0 truncate">{described.text}</span>
            </>
          }
          rows={tip}
        />
      ),
    };
  });
}

const COLLAPSED_ROWS = 7;

/** A card body that ranks one dimension: the bar list, the first seven rows with the rest a click away. */
export function RankingBars({
  page,
  dimension,
  metric,
  labelHeader,
  result,
  loading,
  stale,
  rows,
}: {
  readonly page: DistributionPage;
  readonly dimension: DimensionName;
  readonly metric: MetricKey;
  readonly labelHeader: ReactNode;
  readonly result: (RankingResult & Computed) | undefined;
  readonly loading: boolean;
  /** An earlier answer shown while the one asked for loads. */
  readonly stale: boolean;
  readonly rows: readonly BarListRow[];
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const hidden = rows.length - COLLAPSED_ROWS;
  return (
    <div aria-busy={stale || undefined} className={cx("flex flex-1 flex-col pb-2.5", settling(stale))}>
      <BarList
        rows={shown}
        labelHeader={labelHeader}
        valueHeader={labelOf(metric, page.goals)}
        shareHeader={hasShare(metric) ? shareHeader(metric, page.goals) : undefined}
        loading={loading}
        onSelect={(row) => page.filterBy(dimension, row.key)}
        className="flex-1"
      />
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          className="mt-0.5 ml-3 h-7 self-start rounded-md px-1.5 text-12 font-medium text-mute-2 hover:bg-well hover:text-ink-2"
        >
          {expanded ? m("collapse") : m("more", { n: `${hidden}${result?.truncated ? "+" : ""}` })}
        </button>
      ) : null}
    </div>
  );
}
