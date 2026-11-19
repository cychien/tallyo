import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { Target02Icon } from "@hugeicons/core-free-icons";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/mini";

import type { MetricKey, QueryInput, ReportDefinitionInput, TrendResult } from "../../../../analytics/index.js";
import { SERIES_COLORS } from "../../../components/charts/series.js";
import { Notice, Skeleton } from "../../../components/ui/feedback.js";
import { Highlight } from "../../../components/ui/highlight.js";
import { Select } from "../../../components/ui/select.js";
import { ambiguousSources } from "../../../components/ui/source-label.js";
import { Freshness } from "../../../features/report/freshness.js";
import { formatMetric, metricLabel, metricRefOf } from "../../../features/report/metrics.js";
import { MAX_QUERY_METRICS, usePreviousReport, useSiteReport } from "../../../features/report/queries.js";
import { isSettling, settling, useSettledView } from "../../../features/report/settling.js";
import { type SaveableChart, SaveReportButton, SaveReportDialog } from "../../../features/report/save-report-dialog.js";
import { comparesPrevious, rangeOf, type ReportSearch } from "../../../features/report/search.js";
import { ReportToolbar } from "../../../features/report/toolbar.js";
import {
  COLUMN_METRICS,
  type ColumnKey,
  columnsFor,
  DEFAULT_COLUMNS,
  DEFAULT_COMPARED_SOURCES,
  goalColumnOf,
  MAX_COMPARED_SOURCES,
  metricOptions,
  RANKING_LIMIT,
  type SortKey,
  sortRows,
  sourceRows,
  trendInterval,
} from "../../../features/sources/model.js";
import { useLinkLabels } from "../../../features/links/labels.js";
import { SourceRankingCard } from "../../../features/sources/source-ranking-card.js";
import { RANKED_DIMENSIONS, type RankedDimension, sourceFilters, SourceTrendCard } from "../../../features/sources/source-trend-card.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { cx } from "../../../lib/cx.js";
import { errorMessage, formatNumber, formatPercent } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    source: "來源",
    channel: "渠道",
    link: "追蹤連結",
    link_owner: "對象",
    link_tag: "標籤",
    ranking: "{name}排行",
    trend: "{name}趨勢比較",
    utmRanking: "{name} 排行",
    utmTrend: "{name} 趨勢比較",
    none: "(無)",
    visitors: "{count} 位訪客",
    share: "(佔全站 {percent})",
    title: "來源分析",
    which: "哪些",
    dimension: "排行依據的維度",
    bringsMost: "帶來最多",
    metric: "排行依據的指標",
    metricDetail: "指標 {name}",
  },
  en: {
    source: "Sources",
    channel: "Channels",
    link: "Tracked links",
    link_owner: "Partners",
    link_tag: "Tags",
    ranking: "Top {name}",
    trend: "{name} compared over time",
    utmRanking: "Top {name}",
    utmTrend: "{name} compared over time",
    none: "(none)",
    visitors: { one: "{count} visitor", other: "{count} visitors" },
    share: " ({percent} of the site)",
    title: "Sources",
    which: "Which",
    dimension: "Dimension to rank by",
    bringsMost: "bring the most",
    metric: "Metric to rank by",
    metricDetail: "Metric: {name}",
  },
});

const BREAKDOWN_NOUNS: Record<RankedDimension, string> = {
  source: m("source"),
  channel: m("channel"),
  link: m("link"),
  link_owner: m("link_owner"),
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
const isLinkBreakdown = (dimension: RankedDimension) => dimension === "link" || dimension === "link_owner" || dimension === "link_tag";

const sourcesView = defineAgentView({
  name: "sources",
  description:
    "The sources page's own settings (range, comparison, filters and attribution are the URL's, shared with the other site pages). " +
    "breakdown: what the ranking is by, source (default), channel, link (a tracking link's id), link_owner (an owner's id), link_tag, or a UTM field: utm_source, utm_medium, campaign (utm_campaign), utm_content or utm_term. " +
    "metric: what sources are ranked by, one of revenue, visitors, paying_visitors, revenue_rate, or goal:<goalId>:conversions / goal:<goalId>:rate for a goal pinned to the overview. " +
    "sort and order: the table's sort column, the metric itself, visitors, orders, revenue, paying_visitors, revenue_rate, revenue_per_visitor, bounce_rate, goal:<goalId>:conversions for a goal shown as a column, or change (against the previous period), desc or asc. " +
    `sources: the source values whose trends the chart compares, at most ${MAX_COMPARED_SOURCES}, written as the source dimension's values ("google.com · Organic Search", "Direct"). ` +
    "The numbers come from the query tool: a ranking by the source dimension, and one trend per compared source filtered to it.",
  schema: z.object({
    breakdown: z.enum(RANKED_DIMENSIONS),
    metric: z.string(),
    sort: z.string(),
    order: z.enum(["desc", "asc"]),
    sources: z.array(z.string()),
  }),
  writable: ["breakdown", "metric", "sort", "order", "sources"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/sources")({
  staticData: {
    description:
      "Which sources (referrer domain and channel) bring the most of a chosen metric (revenue, visitors, paying visitors, paid conversion rate or a pinned goal) under the range, filters and attribution: " +
      "the filtered totals and their share of the site, a trend comparing up to six picked sources, and the ranking with change against the previous period, share, paid conversion rate, bounce rate and a flag on sources with few visitors. " +
      "The ranking can be by channel, tracking link, link owner, link tag (a visit counts under each tag of its link) or a UTM field instead of source. " +
      "The ranking, the comparison or both can be saved as one report.",
    views: [sourcesView],
  },
  loader: ({ context, params }) => ensureActionQueryData(context, "listGoals", { siteId: params.siteId }),
  component: Sources,
});

const BREAKDOWN_OPTIONS = RANKED_DIMENSIONS.map((value) => ({ value, label: BREAKDOWN_NOUNS[value] }));

interface Compared {
  readonly source: string;
  readonly slot: number;
}

type SaveTarget = "ranking" | "trend";

function Sources() {
  const { siteId } = Route.useParams();
  const search = useSearch({ from: "/_org/_shell/sites/$siteId" });
  const navigate = useNavigate();
  const update = (next: Partial<ReportSearch>) => void navigate({ to: ".", search: (previous) => ({ ...previous, ...next }), replace: true });
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const canAdmin = useCanAdmin();

  const labels = { goalNames: new Map(goals.map((goal) => [goal.id as string, goal.name])) };
  const options = metricOptions(site.pinnedGoals, labels);
  const [breakdown, setBreakdownState] = useState<RankedDimension>("source");
  const [chosenMetric, setChosenMetric] = useState<MetricKey>("visitors");
  const metric = options.some((option) => option.value === chosenMetric) ? chosenMetric : "visitors";
  const metricName = metricLabel(metric, labels);
  const [chosenSort, setSort] = useState<SortKey>("visitors");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [chosenCompared, setCompared] = useState<readonly Compared[] | null>(null);
  const [pickedColumns, setPickedColumns] = useState<readonly ColumnKey[]>(DEFAULT_COLUMNS);
  const [hideFew, setHideFew] = useState(false);
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState<SaveTarget | null>(null);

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
  const ranking = useSiteReport(siteId, search, rankingReport);
  const previous = usePreviousReport(siteId, search, rankingReport, ranking.data);
  const summaryMetrics = [...new Set<MetricKey>(["visitors", metric === "visitors" || metric === "revenue_rate" ? "revenue" : metric, "revenue_rate"])];
  const totals = useSiteReport(siteId, search, { kind: "trend", interval: "month", metrics: [...new Set([...summaryMetrics, metric])].map(metricRefOf) });
  const siteTotals = useSiteReport(siteId, search, { kind: "trend", interval: "month", metrics: ["visitors"] }, { filters: [], enabled: search.filters.length > 0 });
  const totalsData = totals.data as TrendResult | undefined;
  const siteVisitors = search.filters.length > 0 ? (siteTotals.data as TrendResult | undefined)?.totals.visitors : undefined;

  const tableStale = isSettling(ranking) || isSettling(previous) || isSettling(totals);
  const shown = useSettledView({ metric, sort }, !tableStale);
  const rows = sourceRows(ranking.data, comparing ? previous.data : undefined, shown.metric, totalsData?.totals[shown.metric]);
  const visible = hideFew ? rows.filter((row) => !row.few) : rows;
  const sorted = sortRows(visible, shown.sort, order);
  const columns = columnsFor(shown.metric, pickedColumns, comparing, goalColumns);
  const currency = ranking.data?.meta.currency ?? site.currency;

  const ambiguous = breakdown === "source" ? ambiguousSources(rows.map((row) => row.source)) : new Set<string>();
  const linkLabels = useLinkLabels(siteId, isLinkBreakdown(breakdown));
  const labelOf =
    breakdown === "source" ? undefined : isLinkBreakdown(breakdown) ? (value: string) => linkLabels(breakdown, value) ?? value : (value: string) => value || m("none");
  const setBreakdown = (next: RankedDimension) => {
    setBreakdownState(next);
    setCompared(null);
  };
  const defaults = rows.slice(0, DEFAULT_COMPARED_SOURCES).map((row, slot) => ({ source: row.source, slot }));
  const compared: readonly Compared[] = chosenCompared ?? defaults;
  const colors = new Map(compared.map(({ source, slot }) => [source, SERIES_COLORS[slot]!]));
  const toggle = (source: string, checked: boolean) =>
    setCompared((chosen) => {
      const base = chosen ?? defaults;
      if (!checked) return base.filter((item) => item.source !== source);
      if (base.length >= MAX_COMPARED_SOURCES || base.some((item) => item.source === source)) return base;
      const used = new Set(base.map((item) => item.slot));
      return [...base, { source, slot: SERIES_COLORS.findIndex((_, index) => !used.has(index)) }];
    });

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

  const { ref } = useAgentView(sourcesView, {
    get: () => ({ breakdown, metric, sort, order, sources: compared.map((item) => item.source) }),
    set: (next, changed) => {
      if (changed.includes("breakdown")) setBreakdown(next.breakdown);
      if (changed.includes("metric") && options.some((option) => option.value === next.metric)) pickMetric(next.metric as MetricKey);
      if (changed.includes("sort") && (sortable.has(next.sort) || next.sort === next.metric)) setSort(next.sort as SortKey);
      if (changed.includes("order")) setOrder(next.order);
      if (changed.includes("sources")) setCompared([...new Set(next.sources)].slice(0, MAX_COMPARED_SOURCES).map((source, slot) => ({ source, slot })));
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
      definition: definition(compared.length > 0 ? sourceFilters(search.filters, compared.map((item) => item.source), breakdown) : search.filters, MAX_COMPARED_SOURCES),
      defaultChecked: saving === "trend",
    },
  ];

  const summary = totalsData ? (
    <>
      {m.rich("visitors", { count: <b>{formatNumber(totalsData.totals.visitors)}</b> })}
      {siteVisitors ? m("share", { percent: formatPercent((totalsData.totals.visitors ?? 0) / siteVisitors) }) : ""}
      {summaryMetrics
        .filter((key) => key !== "visitors")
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
        <PageHeader title={m("title")} status={<Freshness results={[ranking.data, totals.data]} />} />
        <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-13.5 font-medium text-ink">
            <Highlight>{m("which")}</Highlight>
            <Select look="toolbar" label={m("dimension")} value={breakdown} onChange={setBreakdown} options={BREAKDOWN_OPTIONS} />
            <Highlight>{m("bringsMost")}</Highlight>
            <Select
              look="toolbar"
              label={m("metric")}
              value={metric}
              onChange={pickMetric}
              options={options.map((option) => ({ ...option, icon: option.value.startsWith("goal:") ? Target02Icon : undefined }))}
            />
          </h2>
          <div aria-hidden className="-ml-4 grow" />
          <div>
            <SaveReportButton canAdmin={canAdmin} onClick={() => setSaving("ranking")} />
          </div>
        </div>
        <ReportToolbar
          siteId={siteId}
          search={search}
          onChange={update}
          resolved={ranking.data?.meta.range}
          end={
            <span aria-busy={isSettling(totals) || undefined} className={cx("text-12.5 text-mute-2 [&_b]:font-medium [&_b]:text-ink-2", settling(isSettling(totals)))}>
              {summary ?? (totals.error ? null : <Skeleton className="h-4 w-72" />)}
            </span>
          }
        />
        {ranking.error ? (
          <Notice tone="error" className="mt-4">
            {errorMessage(ranking.error)}
          </Notice>
        ) : null}
        <SourceTrendCard
          siteId={siteId}
          search={search}
          sources={compared.map(({ source, slot }) => ({ source, color: SERIES_COLORS[slot]! }))}
          choosing={chosenCompared === null && ranking.data === undefined && !ranking.error}
          ambiguous={ambiguous}
          metric={metric}
          interval={trendInterval(search)}
          onRemove={(source) => toggle(source, false)}
          onSave={canAdmin ? () => setSaving("trend") : undefined}
          dimension={breakdown}
          labelOf={labelOf}
        />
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
          onSave={canAdmin ? () => setSaving("ranking") : undefined}
          goalColumns={goalColumns}
          labels={labels}
          title={rankingTitle(breakdown)}
          noun={BREAKDOWN_NOUNS[breakdown]}
          labelOf={labelOf}
        />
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

