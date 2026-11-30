import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { PlusIcon } from "@hugeicons/core-free-icons";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";

import { ATTRIBUTION_MODELS, type FunnelResult, type MetricKey, type QueryInput, type TrendResult } from "../../../../analytics/index.js";
import { Button } from "../../../components/ui/button.js";
import { Notice } from "../../../components/ui/feedback.js";
import { GoalDialog } from "../../../features/goals/goal-dialog.js";
import { useFunnelsLockedOn } from "../../../features/billing/plan-locked.js";
import { FunnelCard } from "../../../features/overview/funnel-card.js";
import { useLiveVisitors } from "../../../features/overview/live.js";
import { goalMetric, KPI_METRICS, shareBasis } from "../../../features/overview/metrics.js";
import { SourcesCard } from "../../../features/overview/sources-card.js";
import { TrendCard } from "../../../features/overview/trend-card.js";
import { Freshness } from "../../../features/report/freshness.js";
import { isRate, metricRefOf } from "../../../features/report/metrics.js";
import { usePreviousReport, useSiteReport, useWideTrend } from "../../../features/report/queries.js";
import { isSettling } from "../../../features/report/settling.js";
import { comparesPrevious, intervalOf, parseRange, RANGE_DOC, rangeLabel, type ReportSearch } from "../../../features/report/search.js";
import { ReportToolbar } from "../../../features/report/toolbar.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { errorMessage } from "../../../lib/format.js";
import { isFunnel } from "../../../features/funnels/steps.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({ "zh-TW": { title: "總覽", addGoal: "新增目標" }, "zh-CN": { title: "概览", addGoal: "添加目标" }, en: { title: "Overview", addGoal: "Add goal" } });

type FunnelReport = Extract<QueryInput["report"], { kind: "funnel" }>;

const overviewView = defineAgentView({
  name: "overview",
  description:
    `The site overview's settings. range: ${RANGE_DOC}. Every number shows its change against the period just before, and the chart draws that period dashed, ` +
    "except over all_time. " +
    "attribution: last_non_direct, first_touch or converting_session. The chart's bucket follows the range (hourly for today " +
    "and yesterday, daily up to 90 days, weekly beyond). metric: the KPI the chart plots, one of visitors, revenue, paying_visitors, " +
    "revenue_rate, revenue_per_visitor, bounce_rate, or goal:<goalId>:conversions for a goal pinned to the overview. Set them to change what the page shows; " +
    "the numbers come from the query tool with the same arguments.",
  schema: z.object({
    range: z.string(),
    attribution: z.enum(ATTRIBUTION_MODELS),
    metric: z.string(),
  }),
  writable: ["range", "attribution", "metric"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/")({
  staticData: {
    description:
      "A site's overview: unique visitors, revenue, paying visitors, paid conversion rate, revenue per visitor, bounce rate and pinned goals for the range with their change against the previous period, " +
      "visitors on the site now, a trend of the selected number, sources ranked by a chosen metric with each one's share of the site's total and the channel mix, and a saved funnel with its weakest step. " +
      "Each number opens 訪客歷程 narrowed to the people it counts (paying, bounced, online now or a goal's completers) under the same range and filters.",
    views: [overviewView],
  },
  loader: ({ context, params }) =>
    Promise.all([ensureActionQueryData(context, "listGoals", { siteId: params.siteId }), ensureActionQueryData(context, "listReports", { siteId: params.siteId })]),
  component: Overview,
});

function Overview() {
  const { siteId } = Route.useParams();
  const search = useSearch({ from: "/_org/_shell/sites/$siteId" });
  const navigate = useNavigate();
  const update = (next: Partial<ReportSearch>) => void navigate({ to: ".", search: (previous) => ({ ...previous, ...next }), replace: true });
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const { data: reports } = useActionSuspenseQuery("listReports", { siteId });

  const goalNames = new Map(goals.map((goal) => [goal.id as string, goal.name]));
  const pinned = site.pinnedGoals.map((id) => goalMetric(id));
  const tiles = new Set<MetricKey>([...KPI_METRICS, ...pinned]);
  const [chosenMetric, setMetric] = useState<MetricKey>("pageviews");
  const metric = tiles.has(chosenMetric) ? chosenMetric : "pageviews";
  const [sourceMetric, setSourceMetric] = useState<MetricKey>("visitors");
  const funnels = reports.filter(isFunnel);
  const funnelsLockedOn = useFunnelsLockedOn();
  const [chosenFunnel, setFunnel] = useState<string | null>(null);
  const [creatingGoal, setCreatingGoal] = useState(false);
  const canAdmin = useCanAdmin();
  const funnel = funnels.find((report) => report.id === chosenFunnel) ?? funnels[0];
  const interval = intervalOf(search);
  const comparing = comparesPrevious(search.range);

  const { ref } = useAgentView(overviewView, {
    get: () => ({ range: search.range, attribution: search.attribution, metric }),
    set: (next) => {
      if (tiles.has(next.metric as MetricKey)) setMetric(next.metric as MetricKey);
      update({ range: parseRange(next.range) ?? search.range, attribution: next.attribution });
    },
  });

  const { current: trend, previous: previousTrend } = useWideTrend(siteId, search, interval, [...tiles].map(metricRefOf));
  const live = useLiveVisitors(siteId);

  const sourceReport = {
    kind: "ranking",
    dimension: "source",
    metrics: [...new Set<MetricKey>(["pageviews", "visitors", sourceMetric])].map(metricRefOf),
    sort: metricRefOf(sourceMetric),
    limit: 500,
  } as const;
  const sources = useSiteReport(siteId, search, sourceReport);
  const previousSources = usePreviousReport(siteId, search, sourceReport, sources.data);
  const channels = useSiteReport(siteId, search, { kind: "ranking", dimension: "channel", metrics: [metricRefOf(shareBasis(sourceMetric))], limit: 30 });
  // A source's share is of the site's total: a tile's, or asked for when the sources rank by a goal that is not pinned.
  const ownTotal = !tiles.has(sourceMetric) && !isRate(sourceMetric);
  const sourceTotals = useSiteReport(siteId, search, { kind: "trend", interval: "month", metrics: [metricRefOf(sourceMetric)] }, { enabled: ownTotal });
  const sourceTotal = ownTotal ? (sourceTotals.data as TrendResult | undefined)?.totals[sourceMetric] : trend.data?.totals[sourceMetric];

  const { breakdown: _breakdown, breakdownLimit: _limit, ...funnelReport } = (funnel?.definition.report ?? { kind: "funnel", steps: [] }) as FunnelReport;
  const funnelResult = useSiteReport(siteId, search, funnelReport, {
    enabled: funnel !== undefined && funnelsLockedOn === undefined,
    filters: [...((funnel?.definition.filters ?? []) as ReportSearch["filters"]), ...search.filters],
  });
  const funnelData = funnel ? (funnelResult.data as FunnelResult | undefined) : undefined;

  const error = trend.error ?? sources.error;
  return (
    <Page>
      <div ref={ref}>
        <PageHeader title={m("title")} status={<Freshness siteId={siteId} results={[trend.data, sources.data, funnelResult.data]} />} />
        <ReportToolbar
          siteId={siteId}
          search={search}
          onChange={update}
          resolved={trend.data?.meta.range}
          end={
            canAdmin ? (
              <Button icon={PlusIcon} className="font-medium" onClick={() => setCreatingGoal(true)}>
                {m("addGoal")}
              </Button>
            ) : null
          }
        />
        <div className="mt-4 grid gap-4">
          {error ? <Notice tone="error">{errorMessage(error)}</Notice> : null}
          <TrendCard
            siteId={siteId}
            search={search}
            trend={trend.data}
            previous={previousTrend.data}
            comparing={comparing}
            live={live}
            pinnedGoals={pinned}
            goalNames={goalNames}
            metric={metric}
            onMetric={setMetric}
            interval={interval}
            rangeLabel={rangeLabel(search.range)}
            stale={isSettling(trend) || isSettling(previousTrend)}
          />
          <div className="grid items-stretch gap-4 @5xl/main:grid-cols-[minmax(0,1fr)_340px]">
            <SourcesCard
              siteId={siteId}
              sources={sources.data}
              previous={previousSources.data}
              channels={channels.data}
              total={sourceTotal}
              comparing={comparing}
              metric={sourceMetric}
              onMetric={setSourceMetric}
              goals={goals}
              goalNames={goalNames}
              onAttribution={(attribution) => update({ attribution })}
              stale={isSettling(sources) || isSettling(previousSources) || isSettling(channels)}
            />
            <FunnelCard
              siteId={siteId}
              funnels={funnels}
              selected={funnel?.id ?? null}
              onSelect={setFunnel}
              result={funnelData}
              error={funnel ? funnelResult.error : null}
              stale={funnel !== undefined && isSettling(funnelResult)}
              lockedOn={funnelsLockedOn}
            />
          </div>
        </div>
      </div>
      <GoalDialog siteId={siteId} open={creatingGoal} onOpenChange={setCreatingGoal} />
    </Page>
  );
}
