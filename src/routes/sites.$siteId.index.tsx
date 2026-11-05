import { defineAgentView } from "@parlor/client";
import { useActionQuery, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";

import type { Interval, MetricKey, MetricRef, QueryInput } from "../../analytics/index.js";
import { t } from "../i18n/index.js";
import {
  AttributionCaption,
  DirectShareLine,
  formatMetric,
  Freshness,
  INTERVAL_LABELS,
  intervalOf,
  intervalsFor,
  metricLabel,
  RankingTable,
  rangeOf,
  ReportToolbar,
  type ReportSearch,
  TrendChart,
} from "../report-view.js";
import { Card, cx, ErrorText, Notice, Select } from "../ui.js";

const overviewView = defineAgentView({
  name: "overview",
  description:
    "The site overview's report settings. range is one of today, yesterday, 7d, 30d, 90d, this_month, last_month, 12mo, all_time; attribution is last_non_direct, first_touch or converting_session; interval is the trend's bucket: minute or hour for today and yesterday, hour, day or week up to a month, day, week or month beyond. Set them to change what the page shows; the numbers come from the query tool with the same arguments.",
  schema: z.object({ range: z.string(), attribution: z.string(), interval: z.string() }),
  writable: ["range", "attribution", "interval"],
});

export const Route = createFileRoute("/sites/$siteId/")({
  staticData: {
    description:
      "A site's overview: totals for the range (visitors, sessions, pageviews, revenue, rates, pinned goals), a trend by the minute, hour, day, week or month, and channels ranked under the chosen attribution model.",
    views: [overviewView],
  },
  component: Overview,
});

const KPI_METRICS = ["visitors", "sessions", "pageviews", "revenue", "revenue_rate", "revenue_per_visitor"] as const;
const CHANNEL_METRICS = ["visitors", "sessions", "paying_visitors", "revenue", "revenue_rate"] as const;
/** A2: a range that reaches today refreshes while it is open. */
const LIVE_REFRESH_MS = 30_000;

function Overview() {
  const { siteId } = Route.useParams();
  const search = Route.useSearch() as ReportSearch;
  const navigate = Route.useNavigate();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]));
  const [chartMetric, setChartMetric] = useState<MetricKey>("visitors");
  const [sort, setSort] = useState<MetricKey>("revenue");
  const update = (next: Partial<ReportSearch>) => void navigate({ search: (previous) => ({ ...previous, ...next }), replace: true });
  const interval = intervalOf(search);
  const { ref } = useAgentView(overviewView, {
    get: () => ({ range: search.range, attribution: search.attribution, interval }),
    set: (next) =>
      update({
        range: next.range as ReportSearch["range"],
        attribution: next.attribution as ReportSearch["attribution"],
        interval: next.interval as ReportSearch["interval"],
      }),
  });

  const pinned: MetricRef[] = site.pinnedGoals.flatMap((goal) => [
    { goal: goal as never, measure: "conversions" as const },
    { goal: goal as never, measure: "rate" as const },
  ]);
  const base = { siteId, range: rangeOf(search.range), filters: search.filters, attribution: search.attribution };
  const trendInput: QueryInput = { ...base, report: { kind: "trend", interval, metrics: [...KPI_METRICS, ...pinned] } };
  const channelInput: QueryInput = { ...base, report: { kind: "ranking", dimension: "channel", metrics: [...CHANNEL_METRICS], sort: sort as never, limit: 20 } };
  const live = search.range === "today" || !["yesterday", "last_month"].includes(search.range);
  const options = { placeholderData: keepPreviousData, refetchInterval: live ? LIVE_REFRESH_MS : false } as const;
  const trend = useActionQuery("query", trendInput, options);
  const channels = useActionQuery("query", channelInput, options);
  const labels = { goalNames };

  return (
    <div ref={ref} className="space-y-6">
      <ReportToolbar siteId={siteId} search={search} onChange={update} status={<Freshness results={[trend.data, channels.data]} />} />
      {site.pinnedGoals.length === 0 && goals.length === 0 ? (
        <Notice>
          還沒有目標。到<Link to="/sites/$siteId/goals" params={{ siteId }} search={(previous) => previous} className="font-medium underline underline-offset-2">目標</Link>
          建立一個（例如「註冊」事件或「/pricing」頁面），轉換率就會出現在這裡。
        </Notice>
      ) : null}
      <ErrorText error={trend.error ?? channels.error} />
      {trend.data && trend.data.kind === "trend" ? (
        <section aria-label="重點數字" className={cx("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6", trend.isFetching && "opacity-80")}>
          {trend.data.metrics.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setChartMetric(key)}
              className={cx(
                "rounded-lg border bg-white p-3 text-left transition-colors",
                chartMetric === key ? "border-zinc-900" : "border-zinc-200 hover:border-zinc-400",
              )}
            >
              <span className="block truncate text-xs text-zinc-500">{metricLabel(key, labels)}</span>
              <span className="mt-1 block text-lg font-semibold tabular-nums text-zinc-900">
                {formatMetric(key, trend.data.kind === "trend" ? trend.data.totals[key] : null, trend.data.meta.currency)}
              </span>
            </button>
          ))}
        </section>
      ) : (
        <div className="h-[74px] animate-pulse rounded-lg bg-zinc-100" />
      )}
      <Card
        title={`${metricLabel(chartMetric, labels)}・${INTERVAL_LABELS[interval]}`}
        actions={
          <Select aria-label="時間間隔" className="w-auto py-1 text-xs" value={interval} onChange={(event) => update({ interval: event.target.value as Interval })}>
            {intervalsFor(search.range).map((choice) => (
              <option key={choice} value={choice}>
                {INTERVAL_LABELS[choice]}
              </option>
            ))}
          </Select>
        }
      >
        {trend.data ? <TrendChart result={trend.data} metric={chartMetric} interval={interval} /> : <div className="h-40" />}
      </Card>
      <Card
        title={t("overview.channels")}
        actions={
          <Link to="/sites/$siteId/rankings" params={{ siteId }} search={(previous) => previous} className="text-xs text-zinc-600 hover:text-zinc-900">
            其他維度 →
          </Link>
        }
      >
        {channels.data ? (
          <div className="space-y-3">
            <p className="text-xs text-zinc-500">
              <AttributionCaption result={channels.data} />
            </p>
            <RankingTable result={channels.data} labels={labels} sort={sort} onSort={setSort} />
            <DirectShareLine result={channels.data} />
          </div>
        ) : (
          <div className="h-40" />
        )}
      </Card>
    </div>
  );
}
