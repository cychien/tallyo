import { ChartHistogramIcon, FilterIcon, UserCircleIcon } from "@hugeicons/core-free-icons";

import type { DashboardSummary, ReportChart, SavedReport } from "../../../actions/reports.js";
import type { DimensionName, Filter, MetricKey, QueryResult, Range, ReportDefinitionInput } from "../../../analytics/index.js";
import type { IconData } from "../../components/icon.js";
import { chinese, intlLocale, messages, t } from "../../i18n/index.js";
import { parseSource, sourceName } from "../../lib/channels.js";
import { countryName } from "../../lib/countries.js";
import { formatMonthDay, formatPercent, formatRelative } from "../../lib/format.js";
import { formatMetric, metricLabel, type MetricLabelContext } from "../report/metrics.js";
import { customRange, type FilterSearch, INTERVAL_LABELS, RANGE_KEYS, type RangeKey, type RangeValue, type ReportSearch } from "../report/search.js";
import { dimensionLabel } from "../report/toolbar.js";

const m = messages({
  "zh-TW": {
    distribution: "數據分佈",
    sources: "來源分析",
    funnels: "漏斗分析",
    last14d: "近 14 天",
    thisYear: "今年",
    none: "(無)",
    steps: "{n} 個步驟",
    breakdown: "依{dimension}細分",
    by: "依{dimension}",
    conversion: "整體轉換率",
    property: "屬性 {name}",
    noData: "沒有{dimension}資料",
    highest: "{metric}最高的{dimension}",
    lowest: "{metric}最低的{dimension}",
    justNow: "剛剛",
  },
  "zh-CN": {
    distribution: "数据分布",
    sources: "来源分析",
    funnels: "漏斗分析",
    last14d: "近 14 天",
    thisYear: "今年",
    none: "（无）",
    steps: "{n} 个步骤",
    breakdown: "按{dimension}细分",
    by: "按{dimension}",
    conversion: "整体转化率",
    property: "属性 {name}",
    noData: "没有{dimension}数据",
    highest: "{metric}最高的{dimension}",
    lowest: "{metric}最低的{dimension}",
    justNow: "刚刚",
  },
  en: {
    distribution: "Breakdown",
    sources: "Sources",
    funnels: "Funnels",
    last14d: "Last 14 days",
    thisYear: "This year",
    none: "(none)",
    steps: { one: "{n} step", other: "{n} steps" },
    breakdown: "Broken down by {dimension}",
    by: "By {dimension}",
    conversion: "Overall conversion",
    property: "Property {name}",
    noData: "No {dimension} data",
    highest: "{dimension} with the highest {metric}",
    lowest: "{dimension} with the lowest {metric}",
    justNow: "Just now",
  },
});

const lower = (text: string) => (chinese ? text : text.toLowerCase());

export type { DashboardSummary, SavedReport };

export type ReportCategory = "distribution" | "sources" | "funnels";

export const CATEGORIES: Readonly<Record<ReportCategory, { readonly label: string; readonly icon: IconData; readonly page: "/sites/$siteId/distribution" | "/sites/$siteId/sources" | "/sites/$siteId/funnels" }>> = {
  distribution: { label: m("distribution"), icon: UserCircleIcon, page: "/sites/$siteId/distribution" },
  sources: { label: m("sources"), icon: ChartHistogramIcon, page: "/sites/$siteId/sources" },
  funnels: { label: m("funnels"), icon: FilterIcon, page: "/sites/$siteId/funnels" },
};

/** Where visits come from: a ranking over one of these, or a trend narrowed to one, is a 來源分析 report. */
const ACQUISITION: ReadonlySet<DimensionName> = new Set(["source", "channel", "referrer", "utm_source", "utm_medium", "campaign", "utm_content", "utm_term", "search_keyword"]);

function isAcquisition(dimension: Filter["dimension"] | undefined): boolean {
  return typeof dimension === "string" && ACQUISITION.has(dimension);
}

/** Which page a saved report belongs to: the list's category filter and its 在…開啟 link. */
export function reportCategory(definition: ReportDefinitionInput, charts: readonly ReportChart[] = []): ReportCategory {
  if (charts.some((chart) => chart.view)) return "distribution";
  const report = definition.report;
  if (report.kind === "funnel") return "funnels";
  if (report.kind === "ranking") return isAcquisition(report.dimension) ? "sources" : "distribution";
  return (definition.filters ?? []).some((filter) => isAcquisition(filter.dimension)) ? "sources" : "distribution";
}

const LAST_LABELS = { "7d": t("range.7d"), "14d": m("last14d"), "30d": t("range.30d"), "90d": t("range.90d"), "12mo": t("range.12mo") } as const;
const PRESET_LABELS = { today: t("range.today"), yesterday: t("range.yesterday"), this_month: t("range.this_month"), last_month: t("range.last_month"), this_year: m("thisYear"), all_time: t("range.all_time") } as const;

export function rangeLabel(range: Range): string {
  if ("last" in range) return LAST_LABELS[range.last];
  if ("preset" in range) return PRESET_LABELS[range.preset];
  if (range.from.slice(0, 4) !== range.to.slice(0, 4)) return `${range.from.replaceAll("-", "/")} – ${range.to.replaceAll("-", "/")}`;
  return range.from === range.to ? formatMonthDay(range.from) : `${formatMonthDay(range.from)} – ${formatMonthDay(range.to)}`;
}

/** A dimension value as people read it: source and channel values get their friendly names. */
export function dimensionValueText(dimension: string, value: string): string {
  if (value === "") return m("none");
  if (dimension === "source") return sourceName(parseSource(value));
  if (dimension === "channel") return sourceName({ domain: null, channel: value });
  if (dimension === "country") return countryName(value);
  return value;
}

/**
 * Labels for a list of a dimension's values. Sources whose friendly name and channel repeat
 * (google.com and google.com.tw are both Google) show their domain instead, so rows stay apart.
 */
export function rowLabels(dimension: string, values: readonly string[]): (value: string) => string {
  if (dimension !== "source") return (value) => dimensionValueText(dimension, value);
  const keyOf = (value: string) => `${dimensionValueText(dimension, value)}\u0000${parseSource(value).channel}`;
  const counts = new Map<string, number>();
  for (const value of values) counts.set(keyOf(value), (counts.get(keyOf(value)) ?? 0) + 1);
  return (value) => {
    const domain = parseSource(value).domain;
    return domain && (counts.get(keyOf(value)) ?? 0) > 1 ? domain.replace(/^www\./, "") : dimensionValueText(dimension, value);
  };
}

export function filterCondition(filter: Filter): string {
  const dimension = typeof filter.dimension === "string" ? filter.dimension : `property:${filter.dimension.property}`;
  return `${dimensionLabel(filter.dimension)} ${t(`op.${filter.op}`)} ${filter.values.map((value) => dimensionValueText(dimension, value)).join("、")}`;
}

/** What a report is narrowed to, in order: range, then the report's shape (left out when its charts differ), then each filter. */
export function reportConditions(definition: ReportDefinitionInput, { withShape = true }: { readonly withShape?: boolean } = {}): string[] {
  const report = definition.report;
  const shape = !withShape
    ? []
    : report.kind === "funnel"
      ? [m("steps", { n: report.steps.length }), ...(report.breakdown ? [m("breakdown", { dimension: lower(dimensionLabel(report.breakdown)) })] : [])]
      : report.kind === "trend"
        ? [INTERVAL_LABELS[report.interval ?? "day"]]
        : [m("by", { dimension: lower(dimensionLabel(report.dimension)) })];
  return [rangeLabel(definition.range), ...shape, ...(definition.filters ?? []).map(filterCondition)];
}

/** A funnel's conversion: tiny rates keep two decimals so 0.03% does not read as 0.0%. */
export function formatConversion(value: number | null): string {
  return formatPercent(value, value !== null && value > 0 && value < 0.01 ? 2 : 1);
}

/** The number a card leads with, and what it is. */
export function reportHeadline(definition: ReportDefinitionInput, result: QueryResult, labels: MetricLabelContext): { readonly value: string; readonly label: string } {
  if (result.kind === "funnel") return { value: formatConversion(result.total.conversion), label: m("conversion") };
  if (result.kind === "trend") {
    const metric = result.metrics[0];
    return metric ? { value: formatMetric(metric, result.totals[metric], result.meta.currency), label: metricLabel(metric, labels) } : { value: "–", label: "" };
  }
  const metric = rankingSortKey(definition) ?? result.metrics[0];
  const top = result.rows[0];
  const dimension = result.dimension.startsWith("property:") ? m("property", { name: result.dimension.slice(9) }) : t(`dimension.${result.dimension}`);
  if (!top || !metric) return { value: "–", label: m("noData", { dimension: lower(dimension) }) };
  const lowest = definition.report.kind === "ranking" && definition.report.order === "asc";
  return { value: dimensionValueText(result.dimension, top.value), label: m(lowest ? "lowest" : "highest", { metric: lower(metricLabel(metric, labels)), dimension }) };
}

/** The metric a ranking is ordered by: its `sort`, else its first metric. */
export function rankingSortKey(definition: ReportDefinitionInput): MetricKey | undefined {
  const report = definition.report;
  if (report.kind !== "ranking") return undefined;
  const sort = report.sort ?? report.metrics[0];
  if (!sort) return undefined;
  return typeof sort === "string" ? sort : (`goal:${sort.goal}:${sort.measure}` as MetricKey);
}

function rangeValueOf(range: Range): RangeValue | undefined {
  if ("from" in range) return customRange(range.from, range.to);
  const key = "last" in range ? range.last : "preset" in range ? range.preset : undefined;
  return (RANGE_KEYS as readonly string[]).includes(key ?? "") ? (key as RangeKey) : undefined;
}

/**
 * The report's settings as the site pages' shared search, as far as they map: a range the pages
 * cannot pick (14 days, this year) keeps the page's own.
 */
export function searchPatchOf(definition: ReportDefinitionInput): Partial<ReportSearch> {
  const range = rangeValueOf(definition.range);
  return {
    ...(range ? { range } : {}),
    filters: (definition.filters ?? []).map((filter): FilterSearch => ({ dimension: filter.dimension, op: filter.op, values: [...filter.values] })),
    ...(definition.attribution ? { attribution: definition.attribution } : {}),
  };
}

/** "剛剛" under a minute, else the relative time: a just-saved report does not read "0 秒前". */
export function sinceText(iso: string, now = Date.now()): string {
  return now - Date.parse(iso) < 60_000 ? m("justNow") : formatRelative(iso, now);
}

export type ReportSort = "updated" | "name";

export function compareReports(sort: ReportSort): (a: SavedReport, b: SavedReport) => number {
  return sort === "name" ? (a, b) => a.name.localeCompare(b.name, intlLocale) : (a, b) => b.updatedAt.localeCompare(a.updatedAt);
}
