import { ensureActionQueryData, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { ArrowRight01Icon, Bookmark01Icon, Calendar03Icon } from "@hugeicons/core-free-icons";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { Icon } from "../../../components/icon.js";
import { Chip } from "../../../components/ui/badge.js";
import { ButtonLink } from "../../../components/ui/button.js";
import { Card } from "../../../components/ui/card.js";
import { EmptyState, Notice, Skeleton } from "../../../components/ui/feedback.js";
import { messages, t } from "../../../i18n/index.js";
import { errorMessage } from "../../../lib/format.js";
import type { DimensionName, ReportDefinitionInput } from "../../../../analytics/index.js";
import { goalIdOf } from "../../../features/distribution/metrics.js";
import { withValueFilter } from "../../../features/distribution/page.js";
import { fullRows, SavedDistributionCard, savedCardOf } from "../../../features/distribution/saved-card.js";
import type { ReportSearch } from "../../../features/report/search.js";
import { cx } from "../../../lib/cx.js";
import { Freshness } from "../../../features/report/freshness.js";
import type { MetricLabelContext } from "../../../features/report/metrics.js";
import type { Computed } from "../../../features/report/queries.js";
import { CATEGORIES, reportCategory, reportConditions, type SavedReport, searchPatchOf, sinceText } from "../../../features/reports/describe.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { FunnelsLocked, useFunnelsLockedOn } from "../../../features/billing/plan-locked.js";
import { PinToggle, ReportMenu } from "../../../features/reports/report-actions.js";
import { FunnelResultView, RankingResultView, TrendResultView } from "../../../features/reports/report-result.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    reports: "已存報表",
    notFound: "找不到報表",
    missing: "這份報表不存在",
    back: "回到已存報表",
    missingBody: "它可能已被刪除，或屬於另一個網站。",
    deletedGoal: "{name} (已刪除)",
    archivedGoal: "{name} (已封存)",
    goalArchived: "這份報表用到的目標「{name}」已封存，還原後才會計算。",
    openIn: "在{page}開啟",
    attribution: "歸因 {model}",
    apiKey: "API 金鑰",
    saved: "{name} 儲存 · {since}更新",
    goalGone: "這張圖表用到的目標已刪除，改顯示第一個指標。",
    goalDeleted: "這份報表用到的目標「{name}」已刪除，相關指標不再計算。",
    goalMissing: "這份報表用到的目標已不存在。",
    chartFailed: "這張圖表無法執行",
  },
  "zh-CN": {
    reports: "已保存报表",
    notFound: "找不到报表",
    missing: "这份报表不存在",
    back: "返回已保存报表",
    missingBody: "它可能已被删除，或属于另一个网站。",
    deletedGoal: "{name}（已删除）",
    archivedGoal: "{name}（已归档）",
    goalArchived: "这份报表用到的目标“{name}”已归档，恢复后才会重新计算。",
    openIn: "在{page}打开",
    attribution: "归因 {model}",
    apiKey: "API 密钥",
    saved: "{name} 保存 · {since}更新",
    goalGone: "这张图表用到的目标已删除，改为显示第一个指标。",
    goalDeleted: "这份报表用到的目标“{name}”已删除，相关指标不再计算。",
    goalMissing: "这份报表用到的目标已不存在。",
    chartFailed: "这张图表无法运行",
  },
  en: {
    reports: "Saved reports",
    notFound: "Report not found",
    missing: "This report doesn't exist",
    back: "Back to saved reports",
    missingBody: "It may have been deleted, or it belongs to another site.",
    deletedGoal: "{name} (deleted)",
    archivedGoal: "{name} (archived)",
    goalArchived: "The goal “{name}” this report uses is archived; its metrics are computed again once it is restored.",
    openIn: "Open in {page}",
    attribution: "Attribution: {model}",
    apiKey: "API key",
    saved: "Saved by {name} · updated {since}",
    goalGone: "A goal this chart uses was deleted, so it shows the first metric instead.",
    goalDeleted: "The goal “{name}” this report uses was deleted; its metrics are no longer computed.",
    goalMissing: "A goal this report uses no longer exists.",
    chartFailed: "This chart couldn't run",
  },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/reports/$reportId")({
  staticData: {
    description:
      "One saved report, run with its saved definition (runReport): its name, description and conditions, then a trend (a total per metric and the picked metric over time, an hourly one as a weekday by hour heatmap), a ranking table, or a funnel's steps with its breakdown; a report of several charts shows each under its title. Pin, rename or delete it, or open it in its page (數據分佈, 來源分析 or 漏斗分析) with its range and filters applied. A report whose goal was deleted still runs and says which goal is gone.",
  },
  loader: ({ context, params }) =>
    Promise.all([ensureActionQueryData(context, "listReports", { siteId: params.siteId }), ensureActionQueryData(context, "listGoals", { siteId: params.siteId })]),
  component: SavedReportPage,
});

function Crumb({ siteId }: { readonly siteId: string }) {
  return (
    <Link to="/sites/$siteId/reports" params={{ siteId }} search={(previous) => previous} className="hidden shrink-0 items-center gap-1.5 text-13 font-normal tracking-normal text-mute-2 hover:text-ink @xl/main:flex">
      {m("reports")}
      <Icon icon={ArrowRight01Icon} size={13} className="text-ghost" />
    </Link>
  );
}

function SavedReportPage() {
  const { siteId, reportId } = Route.useParams();
  const { data: reports } = useActionSuspenseQuery("listReports", { siteId });
  const report = reports.find((candidate) => candidate.id === reportId);
  if (!report) {
    return (
      <Page>
        <PageHeader title={<><Crumb siteId={siteId} /><h1>{m("notFound")}</h1></>} />
        <Card>
          <EmptyState
            icon={Bookmark01Icon}
            title={m("missing")}
            action={
              <ButtonLink to="/sites/$siteId/reports" params={{ siteId }} search={(previous) => previous}>
                {m("back")}
              </ButtonLink>
            }
          >
            {m("missingBody")}
          </EmptyState>
        </Card>
      </Page>
    );
  }
  return <ReportDetail siteId={siteId} report={report} />;
}

function ReportDetail({ siteId, report }: { readonly siteId: string; readonly report: SavedReport }) {
  const navigate = useNavigate();
  const canEdit = useCanAdmin();
  const funnelsLockedOn = useFunnelsLockedOn();
  const run = useActionQuery("runReport", { siteId, reportId: report.id }, { enabled: !(funnelsLockedOn !== undefined && report.definition.report.kind === "funnel") });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const goalNames = new Map(goals.map((goal) => [goal.id as string, goal.name]));
  for (const issue of run.data?.issues ?? []) {
    if (issue.kind === "goal_deleted") goalNames.set(issue.goalId, m("deletedGoal", { name: issue.goalName }));
    if (issue.kind === "goal_archived") goalNames.set(issue.goalId, m("archivedGoal", { name: issue.goalName }));
  }
  const labels = { goalNames };
  const category = CATEGORIES[reportCategory(report.definition, report.charts)];
  const cards = report.charts.map(savedCardOf);
  const full = fullRows(cards.map((card) => card !== null && !card.wide));
  const titled = report.charts.length > 1 && cards.some((card) => card === null);
  const [range, ...conditions] = reportConditions(report.definition, { withShape: report.charts.length === 1 && cards[0] === null });
  const drillDown = (search: ReportSearch, dimension: DimensionName, value: string) =>
    void navigate({
      to: "/sites/$siteId/distribution",
      params: { siteId },
      search: (previous) => ({ ...previous, range: search.range, attribution: search.attribution, filters: withValueFilter(search.filters, dimension, value) }),
    });
  const attribution = run.data && run.data.kind !== "trend" ? run.data.meta.attribution : report.definition.attribution;

  return (
    <Page>
      <PageHeader
        title={
          <>
            <Crumb siteId={siteId} />
            <h1>{report.name}</h1>
          </>
        }
        status={<Freshness siteId={siteId} results={[run.data as Computed | undefined]} />}
        actions={
          <>
            <ButtonLink to={category.page} params={{ siteId }} search={(previous) => ({ ...previous, ...searchPatchOf(report.definition), ...(category.page === CATEGORIES.funnels.page ? { funnel: report.funnelId ?? report.id } : {}) })} iconEnd={ArrowRight01Icon}>
              {m("openIn", { page: category.label })}
            </ButtonLink>
            {canEdit ? (
              <span className="flex items-center">
                <PinToggle siteId={siteId} report={report} size="md" />
                <ReportMenu siteId={siteId} report={report} size="md" triggerClassName="!w-7" onDeleted={() => void navigate({ to: "/sites/$siteId/reports", params: { siteId }, search: (previous) => previous })} />
              </span>
            ) : null}
          </>
        }
      />
      {report.description ? <p className="-mt-1 mb-3 max-w-3xl text-13.5 leading-relaxed text-mute">{report.description}</p> : null}
      <div className="mb-4 flex flex-wrap items-center gap-1.5">
        <Chip className="h-[26px] rounded-[7px] px-[9px]">
          <Icon icon={category.icon} size={13} className="text-mute-2" />
          {category.label}
        </Chip>
        <Chip className="h-[26px] rounded-[7px] px-[9px]">
          <Icon icon={Calendar03Icon} size={13} className="text-mute-2" />
          {range}
          {run.data && !("from" in report.definition.range) ? <em className="text-12 not-italic text-faint">{rangeDates(run.data.meta.range)}</em> : null}
        </Chip>
        {conditions.map((condition) => (
          <Chip key={condition} className="h-[26px] max-w-full rounded-[7px] px-[9px]">
            <span className="truncate">{condition}</span>
          </Chip>
        ))}
        {attribution ? <Chip className="h-[26px] rounded-[7px] px-[9px]">{m("attribution", { model: t(`attribution.${attribution}`) })}</Chip> : null}
        <span className="ml-1 text-12 text-faint">
          {m("saved", { name: report.createdByName ?? m("apiKey"), since: sinceText(report.updatedAt) })}
        </span>
      </div>
      <div className={cx("grid gap-x-4 @3xl/main:grid-cols-2", titled ? "gap-y-7" : "gap-y-4")}>
        {report.charts.map((chart, index) => {
          const card = cards[index];
          const span = full[index] ? "@3xl/main:col-span-2" : undefined;
          if (card) {
            const goal = goalIdOf(card.metric);
            return (
              <div key={index} className={cx("grid content-start gap-4", span)}>
                {goal && !goals.some((candidate) => candidate.id === goal) ? <Notice tone="warn">{m("goalGone")}</Notice> : null}
                <SavedDistributionCard siteId={siteId} card={card} goals={goals} onFilter={drillDown} />
              </div>
            );
          }
          return report.charts.length > 1 ? (
            <section key={index} className={cx("grid content-start gap-2.5", span)}>
              <h2 className="text-15 font-medium text-ink">{chart.title}</h2>
              <ChartResult siteId={siteId} reportId={report.id} chart={index} definition={chart.definition} labels={labels} />
            </section>
          ) : (
            <div key={index} className={span}>
              <ChartResult siteId={siteId} reportId={report.id} chart={0} definition={report.definition} labels={labels} />
            </div>
          );
        })}
      </div>
    </Page>
  );
}

/** One chart of a report run and drawn, with its goal issues; the first shares the list's query. */
function ChartResult({ siteId, reportId, chart, definition, labels }: { readonly siteId: string; readonly reportId: string; readonly chart: number; readonly definition: ReportDefinitionInput; readonly labels: MetricLabelContext }) {
  const funnelsLockedOn = useFunnelsLockedOn();
  const locked = funnelsLockedOn !== undefined && definition.report.kind === "funnel" ? funnelsLockedOn : undefined;
  const run = useActionQuery("runReport", { siteId, reportId, ...(chart > 0 ? { chart } : {}) }, { enabled: locked === undefined });
  if (locked !== undefined) return <FunnelsLocked plan={locked} />;
  return (
    <div className="grid gap-4">
      {(run.data?.issues ?? []).map((issue) => (
        <Notice key={issue.goalId} tone="warn">
          {issue.kind === "goal_deleted" ? m("goalDeleted", { name: issue.goalName }) : issue.kind === "goal_archived" ? m("goalArchived", { name: issue.goalName }) : m("goalMissing")}
        </Notice>
      ))}
      {run.error ? (
        <Notice tone="error" title={m("chartFailed")}>
          {errorMessage(run.error)}
        </Notice>
      ) : !run.data ? (
        <Card className="p-[18px]">
          <Skeleton className="h-[300px]" />
        </Card>
      ) : run.data.kind === "trend" ? (
        <TrendResultView definition={definition} result={run.data} labels={labels} />
      ) : run.data.kind === "ranking" ? (
        <RankingResultView definition={definition} result={run.data} labels={labels} />
      ) : (
        <FunnelResultView definition={definition} result={run.data} />
      )}
    </div>
  );
}

function rangeDates({ from, to }: { readonly from: string; readonly to: string }): string {
  const short = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
  return from === to ? short(from) : `${short(from)} – ${short(to)}`;
}
