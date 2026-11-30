import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { Target02Icon } from "@hugeicons/core-free-icons";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/mini";

import type { MetricKey, QueryInput, ReportDefinitionInput, TrendResult } from "../../../../analytics/index.js";
import { SERIES_COLORS } from "../../../components/charts/series.js";
import { Checkbox, Segmented } from "../../../components/ui/choice.js";
import { Notice, Skeleton } from "../../../components/ui/feedback.js";
import { Highlight } from "../../../components/ui/highlight.js";
import { Select } from "../../../components/ui/select.js";
import { ambiguousSources, sourceText } from "../../../components/ui/source-label.js";
import { Freshness } from "../../../features/report/freshness.js";
import { formatMetric, metricLabel, metricRefOf } from "../../../features/report/metrics.js";
import { MAX_QUERY_METRICS, usePreviousReport, useSiteReport } from "../../../features/report/queries.js";
import { isSettling, settling, useSettledView } from "../../../features/report/settling.js";
import { type SaveableChart, SaveReportButton, SaveReportDialog } from "../../../features/report/save-report-dialog.js";
import { comparesPrevious, rangeOf, type ReportSearch } from "../../../features/report/search.js";
import { ReportToolbar } from "../../../features/report/toolbar.js";
import { useLinkLabels } from "../../../features/links/labels.js";
import { CompareChart, type CompareLine, siteLine, useLineTrends } from "../../../features/sources/compare-chart.js";
import { FreeCompareCard } from "../../../features/sources/free-compare-card.js";
import {
  COLUMN_METRICS,
  type ColumnKey,
  columnsFor,
  DEFAULT_COLUMNS,
  goalColumnOf,
  metricOptions,
  PAGE_SIZE,
  RANKING_LIMIT,
  type SortKey,
  sortRows,
  sourceRows,
  totalsRow,
  trendInterval,
  withChecked,
} from "../../../features/sources/model.js";
import {
  carriedGroups,
  COMPARE_MODES,
  compareGroupSchema,
  type CompareMode,
  DEFAULT_COMPARED,
  groupFilters,
  groupOfValue,
  MAX_COMPARED,
  RANKED_DIMENSIONS,
  type RankedDimension,
  type SourcesSearch,
  sourcesSearchSchema,
  withGroups,
  withoutDimension,
} from "../../../features/sources/search.js";
import { SourceRankingCard } from "../../../features/sources/source-ranking-card.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { cx } from "../../../lib/cx.js";
import { errorMessage, formatNumber, formatPercent } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    source: "來源",
    channel: "渠道",
    link: "短連結",
    link_tag: "標籤",
    ranking: "{name}排行",
    trend: "{name}趨勢比較",
    compared: "{name}比較",
    utmRanking: "{name} 排行",
    utmTrend: "{name} 趨勢比較",
    utmCompared: "{name} 比較",
    none: "(無)",
    visitors: "{count} 位訪客",
    share: "(佔全站 {percent})",
    title: "來源分析",
    mode: "比較方式",
    group: "分組比較",
    free: "自由比較",
    by: "依",
    grouped: "分組",
    dimension: "分組依據的維度",
    freeHint: "把任何來源、渠道、UTM、短連結或條件組合放在一起比",
    metric: "比較的指標",
    baseline: "全站基準",
    empty: "在下方勾選，比較它們的走勢",
    metricDetail: "指標 {name}",
  },
  "zh-CN": {
    source: "来源",
    channel: "渠道",
    link: "短链接",
    link_tag: "标签",
    ranking: "{name}排行",
    trend: "{name}趋势对比",
    compared: "{name}对比",
    utmRanking: "{name} 排行",
    utmTrend: "{name} 趋势对比",
    utmCompared: "{name} 对比",
    none: "（无）",
    visitors: "{count} 位访客",
    share: "（占全站 {percent}）",
    title: "来源分析",
    mode: "对比方式",
    group: "分组对比",
    free: "自由对比",
    by: "按",
    grouped: "分组",
    dimension: "分组维度",
    freeHint: "把任意来源、渠道、UTM、短链接或条件组合放在一起对比",
    metric: "对比指标",
    baseline: "全站基准",
    empty: "在下方勾选，对比它们的走势",
    metricDetail: "指标 {name}",
  },
  en: {
    source: "Sources",
    channel: "Channels",
    link: "Short links",
    link_tag: "Tags",
    ranking: "Top {name}",
    trend: "{name} compared over time",
    compared: "{name} compared",
    utmRanking: "Top {name}",
    utmTrend: "{name} compared over time",
    utmCompared: "{name} compared",
    none: "(none)",
    visitors: { one: "{count} visitor", other: "{count} visitors" },
    share: " ({percent} of the site)",
    title: "Sources",
    mode: "How to compare",
    group: "By group",
    free: "Free comparison",
    by: "Group by",
    grouped: "",
    dimension: "Dimension to group by",
    freeHint: "Put any sources, channels, UTM values, short links or combined conditions side by side",
    metric: "Metric to compare",
    baseline: "Whole site",
    empty: "Check rows below to compare their trends",
    metricDetail: "Metric: {name}",
  },
});

const BREAKDOWN_NOUNS: Record<RankedDimension, string> = {
  source: m("source"),
  channel: m("channel"),
  link: m("link"),
  link_tag: m("link_tag"),
  utm_source: "utm_source",
  utm_medium: "utm_medium",
  campaign: "utm_campaign",
  utm_content: "utm_content",
  utm_term: "utm_term",
};
const isUtmField = (dimension: RankedDimension) => BREAKDOWN_NOUNS[dimension].startsWith("utm_");
const rankingTitle = (dimension: RankedDimension) =>
  isUtmField(dimension) ? m("utmRanking", { name: BREAKDOWN_NOUNS[dimension] }) : m("ranking", { name: BREAKDOWN_NOUNS[dimension].toLocaleLowerCase() });
const trendTitle = (dimension: RankedDimension) => m(isUtmField(dimension) ? "utmTrend" : "trend", { name: BREAKDOWN_NOUNS[dimension] });
const comparedTitle = (dimension: RankedDimension) => m(isUtmField(dimension) ? "utmCompared" : "compared", { name: BREAKDOWN_NOUNS[dimension] });
const isLinkBreakdown = (dimension: RankedDimension) => dimension === "link" || dimension === "link_tag";

const sourcesView = defineAgentView({
  name: "sources",
  description:
    "The sources page's own settings (range, comparison, filters and attribution are the URL's, shared with the other site pages). " +
    "mode: group compares values of one dimension picked from its ranking; free compares groups of any dimension or combined conditions. " +
    "breakdown: what group mode ranks by, source (default), channel, link (a short link's id), link_tag, or a UTM field: utm_source, utm_medium, campaign (utm_campaign), utm_content or utm_term. " +
    `sources: the breakdown's values whose trends group mode compares, at most ${MAX_COMPARED}, written as that dimension's values ("google.com · Organic Search", "Direct" for source). ` +
    `groups: free mode's groups, at most ${MAX_COMPARED}, each { name?, filters: [{ dimension, op, values }] } whose filters a visit must all match; switching to free carries the checked sources over as groups. ` +
    "baseline: whether the whole site is drawn and listed beside them. " +
    "metric: what is compared and ranked by, one of revenue, visitors, paying_visitors, revenue_rate, or goal:<goalId>:conversions / goal:<goalId>:rate for a goal pinned to the overview. " +
    "sort and order: group mode's table sort column, the metric itself, visitors, orders, revenue, paying_visitors, revenue_rate, revenue_per_visitor, bounce_rate, goal:<goalId>:conversions for a goal shown as a column, or change (against the previous period), desc or asc. " +
    "The numbers come from the query tool: a ranking by the breakdown, and one trend per compared value or group filtered to it.",
  schema: z.object({
    mode: z.enum(COMPARE_MODES),
    breakdown: z.enum(RANKED_DIMENSIONS),
    metric: z.string(),
    sort: z.string(),
    order: z.enum(["desc", "asc"]),
    sources: z.array(z.string()),
    groups: z.array(compareGroupSchema),
    baseline: z.boolean(),
  }),
  writable: ["mode", "breakdown", "metric", "sort", "order", "sources", "groups", "baseline"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/sources")({
  staticData: {
    description:
      "Compares where visitors come from under the range, filters and attribution, by a chosen metric (revenue, visitors, paying visitors, paid conversion rate or a pinned goal), with the filtered totals and their share of the site. " +
      "分組比較 (mode=group) groups by one dimension (source, channel, short link, link tag or a UTM field, `by` in the URL): one card with the trends of up to six checked values (`pick`) above the ranking with change against the previous period, share, paid conversion rate, bounce rate and a flag on values with few visitors. " +
      "自由比較 (mode=free) compares up to six groups of any dimension or combined conditions (`groups`), their trends above their totals side by side. " +
      "全站基準 (`baseline`) adds the whole site to either as a dashed line and a pinned row. 短連結 and UTM 產生器 open it grouped by the link or UTM field with that value checked. " +
      "Group mode's ranking, its comparison or both can be saved as one report.",
    views: [sourcesView],
  },
  validateSearch: sourcesSearchSchema,
  loader: ({ context, params }) => ensureActionQueryData(context, "listGoals", { siteId: params.siteId }),
  component: Sources,
});

const BREAKDOWN_OPTIONS = RANKED_DIMENSIONS.map((value) => ({ value, label: BREAKDOWN_NOUNS[value] }));

type SaveTarget = "ranking" | "trend";

function Sources() {
  const { siteId } = Route.useParams();
  const search = useSearch({ from: "/_org/_shell/sites/$siteId" });
  const own = Route.useSearch();
  const navigate = useNavigate();
  const update = (next: Partial<ReportSearch>) => void navigate({ to: ".", search: (previous) => ({ ...previous, ...next }), replace: true });
  const setOwn = (next: Partial<SourcesSearch>) => void navigate({ to: ".", search: (previous) => ({ ...previous, ...next }), replace: true });
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const canAdmin = useCanAdmin();

  const mode: CompareMode = own.mode ?? "group";
  const breakdown: RankedDimension = own.by ?? "source";
  const baseline = own.baseline ?? false;
  const groups = own.groups ?? [];

  const labels = { goalNames: new Map(goals.map((goal) => [goal.id as string, goal.name])) };
  const options = metricOptions(site.pinnedGoals, labels);
  const [chosenMetric, setChosenMetric] = useState<MetricKey>("visitors");
  const metric = options.some((option) => option.value === chosenMetric) ? chosenMetric : "visitors";
  const metricName = metricLabel(metric, labels);
  const [chosenSort, setSort] = useState<SortKey>("visitors");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [pickedColumns, setPickedColumns] = useState<readonly ColumnKey[]>(DEFAULT_COLUMNS);
  const [hideFew, setHideFew] = useState(false);
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState<SaveTarget | null>(null);

  const grouping = mode === "group";
  const comparing = comparesPrevious(search.range);
  const goalColumns = goals.map((goal) => goalColumnOf(goal.id));
  const pickedGoals = goalColumns.filter((column) => pickedColumns.includes(column));
  const sortable = new Set<string>([metric, ...COLUMN_METRICS, ...pickedGoals, ...(comparing ? ["change"] : [])]);
  const sort: SortKey = sortable.has(chosenSort) ? chosenSort : metric;

  const rankingReport = {
    kind: "ranking",
    dimension: breakdown,
    metrics: [...new Set<MetricKey>([metric, ...COLUMN_METRICS, ...pickedGoals])].slice(0, MAX_QUERY_METRICS).map(metricRefOf),
    sort: metricRefOf(metric),
    order: "desc",
    limit: RANKING_LIMIT,
  } as const satisfies QueryInput["report"];
  const ranking = useSiteReport(siteId, search, rankingReport, { enabled: grouping });
  const previous = usePreviousReport(siteId, search, rankingReport, grouping ? ranking.data : undefined);
  const siteRowReport = { kind: "trend", interval: "month", metrics: rankingReport.metrics } as const satisfies QueryInput["report"];
  const siteRow = useSiteReport(siteId, search, siteRowReport, { enabled: grouping && baseline });
  const sitePrevious = usePreviousReport(siteId, search, siteRowReport, grouping && baseline ? siteRow.data : undefined);
  // The totals line: pageviews, visitors (with their share of the site), revenue, and the ranked metric when it is none of those.
  const summaryMetrics = [...new Set<MetricKey>(["pageviews", "visitors", "revenue", ...(metric === "revenue_rate" ? [] : [metric])])];
  const totals = useSiteReport(siteId, search, { kind: "trend", interval: "month", metrics: [...new Set([...summaryMetrics, metric])].map(metricRefOf) });
  const siteTotals = useSiteReport(siteId, search, { kind: "trend", interval: "month", metrics: ["visitors"] }, { filters: [], enabled: search.filters.length > 0 });
  const totalsData = totals.data as TrendResult | undefined;
  const siteVisitors = search.filters.length > 0 ? (siteTotals.data as TrendResult | undefined)?.totals.visitors : undefined;

  const tableStale = isSettling(ranking) || isSettling(previous) || isSettling(totals);
  const shown = useSettledView({ metric, sort }, !tableStale);
  const ranked = sourceRows(ranking.data, comparing ? previous.data : undefined, shown.metric, totalsData?.totals[shown.metric]);
  const rows = ranking.data ? withChecked(ranked, own.pick ?? [], ranking.data.truncated, shown.metric) : ranked;
  const visible = hideFew ? rows.filter((row) => !row.few) : rows;
  const sorted = sortRows(visible, shown.sort, order);
  const columns = columnsFor(shown.metric, pickedColumns, comparing, goalColumns);
  const currency = ranking.data?.meta.currency ?? totalsData?.meta.currency ?? site.currency;
  const baselineRow = grouping && baseline ? totalsRow(siteRow.data as TrendResult | undefined, comparing ? (sitePrevious.data as TrendResult | undefined) : undefined, shown.metric) : undefined;

  const ambiguous = breakdown === "source" ? ambiguousSources(rows.map((row) => row.source)) : new Set<string>();
  const linkLabels = useLinkLabels(siteId, isLinkBreakdown(breakdown));
  const labelOf =
    breakdown === "source" ? undefined : isLinkBreakdown(breakdown) ? (value: string) => linkLabels(breakdown, value) ?? value : (value: string) => value || m("none");
  const lineLabel = (value: string) => labelOf?.(value) ?? sourceText(value, ambiguous.has(value));

  const compared: readonly string[] = own.pick ?? ranked.slice(0, DEFAULT_COMPARED).map((row) => row.source);
  const choosing = own.pick === undefined && ranking.data === undefined && !ranking.error;
  const colors = new Map(compared.map((value, slot) => [value, SERIES_COLORS[slot]!]));
  const toggle = (value: string, checked: boolean) => {
    if (!checked) return setOwn({ pick: compared.filter((item) => item !== value) });
    if (compared.length >= MAX_COMPARED || compared.includes(value)) return;
    setOwn({ pick: [...compared, value] });
  };
  const setBreakdown = (next: RankedDimension) => setOwn({ by: next, pick: undefined });
  const setMode = (next: CompareMode) => {
    if (next === mode) return;
    setOwn(next === "free" ? { mode: next, groups: carriedGroups(breakdown, compared, groups) } : { mode: next });
  };

  const pickMetric = (next: MetricKey) => {
    if (sort === metric) setSort(next);
    setChosenMetric(next);
  };
  const pickSort = (next: SortKey) => {
    setOrder(next === sort && order === "desc" ? "asc" : "desc");
    setSort(next);
  };

  const filtersKey = JSON.stringify([search.range, search.filters, search.attribution, breakdown, metric, sort, order, hideFew]);
  useEffect(() => setPage(1), [filtersKey]);
  const [arrived, setArrived] = useState(false);
  const firstPicked = own.pick?.[0];
  const pickedIndex = firstPicked === undefined ? -1 : sorted.findIndex((row) => row.source === firstPicked);
  useEffect(() => {
    if (arrived || ranking.data === undefined) return;
    setArrived(true);
    if (pickedIndex >= PAGE_SIZE) setPage(Math.floor(pickedIndex / PAGE_SIZE) + 1);
  }, [arrived, ranking.data, pickedIndex]);

  const { ref } = useAgentView(sourcesView, {
    get: () => ({ mode, breakdown, metric, sort, order, sources: [...compared], groups: [...groups], baseline }),
    set: (next, changed) => {
      const patch: Partial<SourcesSearch> = {};
      if (changed.includes("breakdown")) Object.assign(patch, { by: next.breakdown, pick: undefined });
      if (changed.includes("sources")) patch.pick = [...new Set(next.sources)].slice(0, MAX_COMPARED);
      if (changed.includes("groups")) patch.groups = withGroups([], next.groups);
      if (changed.includes("baseline")) patch.baseline = next.baseline;
      if (changed.includes("mode")) {
        patch.mode = next.mode;
        if (next.mode === "free" && mode === "group" && !changed.includes("groups")) patch.groups = carriedGroups(patch.by ?? breakdown, patch.pick ?? compared, groups);
      }
      if (Object.keys(patch).length > 0) setOwn(patch);
      if (changed.includes("metric") && options.some((option) => option.value === next.metric)) pickMetric(next.metric as MetricKey);
      if (changed.includes("sort") && (sortable.has(next.sort) || next.sort === next.metric)) setSort(next.sort as SortKey);
      if (changed.includes("order")) setOrder(next.order);
    },
  });

  const definition = (filters: ReportSearch["filters"], limit: number): ReportDefinitionInput => ({
    range: rangeOf(search.range),
    filters,
    attribution: search.attribution,
    report: { kind: "ranking", dimension: breakdown, metrics: [...new Set<MetricKey>([metric, "visitors", "revenue_rate"])].map(metricRefOf), sort: metricRefOf(metric), order: "desc", limit },
  });
  const charts: SaveableChart[] = [
    { key: "ranking", label: rankingTitle(breakdown), definition: definition(search.filters, 50), defaultChecked: saving === "ranking" },
    {
      key: "trend",
      label: trendTitle(breakdown),
      definition: definition(
        compared.length > 0 ? [...withoutDimension(search.filters, breakdown), { dimension: breakdown, op: "is", values: [...compared] }] : search.filters,
        MAX_COMPARED,
      ),
      defaultChecked: saving === "trend",
    },
  ];

  const interval = trendInterval(search);
  const groupLines: CompareLine[] = compared.map((value, slot) => ({
    key: value,
    label: lineLabel(value),
    color: SERIES_COLORS[slot]!,
    filters: groupFilters(search.filters, groupOfValue(breakdown, value)),
  }));
  const lines = grouping ? (baseline && groupLines.length > 0 ? [...groupLines, siteLine(search)] : groupLines) : [];
  const trends = useLineTrends(siteId, search, lines, [metric], interval);

  const controls = (
    <>
      <label className="mr-1.5 flex h-5 cursor-pointer items-center gap-[7px] text-12.5 whitespace-nowrap text-ink-2 select-none">
        <Checkbox checked={baseline} onChange={(next) => setOwn({ baseline: next || undefined })} />
        {m("baseline")}
      </label>
      <Select
        look="toolbar"
        label={m("metric")}
        value={metric}
        onChange={pickMetric}
        options={options.map((option) => ({ ...option, icon: option.value.startsWith("goal:") ? Target02Icon : undefined }))}
      />
    </>
  );

  const summary = totalsData ? (
    <>
      <b>{formatMetric("pageviews", totalsData.totals.pageviews, currency)}</b> {metricLabel("pageviews", labels)}
      {" · "}
      {m.rich("visitors", { count: <b>{formatNumber(totalsData.totals.visitors)}</b> })}
      {siteVisitors ? m("share", { percent: formatPercent((totalsData.totals.visitors ?? 0) / siteVisitors) }) : ""}
      {summaryMetrics
        .filter((key) => key !== "visitors" && key !== "pageviews")
        .map((key, index) => (
          <span key={key}>
            {index === 0 && siteVisitors ? "· " : " · "}
            <b>{formatMetric(key, totalsData.totals[key], currency)}</b> {metricLabel(key, labels)}
          </span>
        ))}
    </>
  ) : null;

  return (
    <Page>
      <div ref={ref}>
        <PageHeader title={m("title")} status={<Freshness siteId={siteId} results={[grouping ? ranking.data : undefined, totals.data]} />} />
        <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-3">
          <Segmented
            label={m("mode")}
            value={mode}
            onChange={setMode}
            options={[
              { value: "group", label: m("group") },
              { value: "free", label: m("free") },
            ]}
          />
          {grouping ? (
            <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-13.5 font-medium text-ink">
              <Highlight>{m("by")}</Highlight>
              <Select look="toolbar" label={m("dimension")} value={breakdown} onChange={setBreakdown} options={BREAKDOWN_OPTIONS} />
              {m("grouped") ? <Highlight>{m("grouped")}</Highlight> : null}
            </h2>
          ) : (
            <p className="min-w-0 text-12.5 text-mute-2">{m("freeHint")}</p>
          )}
          <div aria-hidden className="-ml-3 grow" />
          {grouping ? (
            <div>
              <SaveReportButton canAdmin={canAdmin} onClick={() => setSaving("ranking")} />
            </div>
          ) : null}
        </div>
        <ReportToolbar
          siteId={siteId}
          search={search}
          onChange={update}
          resolved={(grouping ? ranking.data : totalsData)?.meta.range}
          end={
            <span aria-busy={isSettling(totals) || undefined} className={cx("text-12.5 text-mute-2 [&_b]:font-medium [&_b]:text-ink-2", settling(isSettling(totals)))}>
              {summary ?? (totals.error ? null : <Skeleton className="h-4 w-72" />)}
            </span>
          }
        />
        {grouping && ranking.error ? (
          <Notice tone="error" className="mt-4">
            {errorMessage(ranking.error)}
          </Notice>
        ) : null}
        {grouping ? (
          <SourceRankingCard
            rows={sorted}
            loading={ranking.data === undefined && !ranking.error}
            stale={tableStale}
            failed={ranking.data === undefined && Boolean(ranking.error)}
            truncated={ranking.data?.truncated ?? false}
            metric={shown.metric}
            metricName={metricLabel(shown.metric, labels)}
            currency={currency}
            columns={columns}
            pickedColumns={pickedColumns}
            onPickColumns={setPickedColumns}
            sort={shown.sort}
            order={order}
            onSort={pickSort}
            compared={colors}
            ambiguous={ambiguous}
            onToggle={toggle}
            hideFew={hideFew}
            onHideFew={setHideFew}
            hiddenCount={rows.length - visible.length}
            page={page}
            onPage={setPage}
            chart={<CompareChart lines={lines} trends={trends} metric={metric} interval={interval} choosing={choosing} empty={m("empty")} />}
            controls={controls}
            baseline={baselineRow}
            goalColumns={goalColumns}
            labels={labels}
            title={comparedTitle(breakdown)}
            noun={BREAKDOWN_NOUNS[breakdown]}
            labelOf={labelOf}
          />
        ) : (
          <FreeCompareCard
            siteId={siteId}
            search={search}
            groups={groups}
            onGroups={(next) => setOwn({ groups: [...next] })}
            metric={metric}
            labels={labels}
            currency={currency}
            interval={interval}
            baseline={baseline}
            controls={controls}
          />
        )}
      </div>
      <SaveReportDialog
        open={saving !== null}
        onOpenChange={(open) => {
          if (!open) setSaving(null);
        }}
        siteId={siteId}
        pageName={m("title")}
        search={search}
        details={[m("metricDetail", { name: metricName })]}
        charts={charts}
      />
    </Page>
  );
}
