import { useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute, Link } from "@tanstack/react-router";

import type { QueryResult } from "../../analytics/index.js";
import { AttributionCaption, DirectShareLine, formatMetric, Freshness, metricLabel, RankingTable } from "../report-view.js";
import { Button, Card, ErrorText, formatDate, formatNumber, formatPercent, Notice } from "../ui.js";

export const Route = createFileRoute("/sites/$siteId/reports")({
  staticData: {
    description:
      "A site's saved reports, each run with its own definition. A report whose goal was deleted still runs and says which goal is gone.",
  },
  component: Reports,
});

function Reports() {
  const { siteId } = Route.useParams();
  const { data: reports } = useActionSuspenseQuery("listReports", { siteId });
  if (reports.length === 0) {
    return (
      <Card>
        <p className="text-sm text-zinc-500">
          還沒有已存報表。在
          <Link to="/sites/$siteId/rankings" params={{ siteId }} search={(previous) => previous} className="font-medium underline underline-offset-2">
            排行
          </Link>
          頁設定好維度與指標後按「儲存為報表」。
        </p>
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      {reports.map((report) => (
        <SavedReport key={report.id} siteId={siteId} report={report} />
      ))}
    </div>
  );
}

function SavedReport({ siteId, report }: { readonly siteId: string; readonly report: { readonly id: string; readonly name: string; readonly updatedAt: string } }) {
  const result = useActionQuery("runReport", { siteId, reportId: report.id });
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const remove = useActionMutation("deleteReport");
  const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]));
  for (const issue of result.data?.issues ?? []) if (issue.kind === "goal_deleted") goalNames.set(issue.goalId, `${issue.goalName}（已刪除）`);
  return (
    <Card
      title={report.name}
      actions={
        <>
          <span className="inline-flex items-center text-xs text-zinc-500">
            <Freshness results={[result.data]} />
            <span className="whitespace-pre"> · 儲存於 {formatDate(report.updatedAt)}</span>
          </span>
          <Button
            tone="quietDanger"
            className="px-2 py-1 text-xs"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`刪除報表「${report.name}」？`)) remove.mutate({ siteId, reportId: report.id });
            }}
          >
            刪除
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {(result.data?.issues ?? []).map((issue) => (
          <Notice key={issue.goalId} tone="warning">
            {issue.kind === "goal_deleted" ? `這份報表用到的目標「${issue.goalName}」已刪除，相關指標不再計算。` : `這份報表用到的目標已不存在。`}
          </Notice>
        ))}
        <ErrorText error={result.error} />
        {result.data ? <ReportBody result={result.data} currency={site.currency} goalNames={goalNames} /> : <div className="h-24" />}
      </div>
    </Card>
  );
}

function ReportBody({ result, currency, goalNames }: { readonly result: QueryResult; readonly currency: string; readonly goalNames: ReadonlyMap<string, string> }) {
  const labels = { goalNames };
  if (result.kind === "ranking") {
    return (
      <>
        <p className="text-xs text-zinc-500">
          {result.meta.range.from} 至 {result.meta.range.to} · <AttributionCaption result={result} />
        </p>
        <RankingTable result={result} currency={currency} labels={labels} />
        <DirectShareLine result={result} />
      </>
    );
  }
  if (result.kind === "trend") {
    return (
      <>
        <p className="text-xs text-zinc-500">
          {result.meta.range.from} 至 {result.meta.range.to}
        </p>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {result.metrics.map((key) => (
            <div key={key} className="rounded-md bg-zinc-50 px-3 py-2">
              <dt className="truncate text-xs text-zinc-500">{metricLabel(key, labels)}</dt>
              <dd className="text-base font-semibold tabular-nums">{formatMetric(key, result.totals[key], currency)}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }
  const first = result.total.counts[0] ?? 0;
  return (
    <>
      <p className="text-xs text-zinc-500">
        {result.meta.range.from} 至 {result.meta.range.to} · {result.meta.windowDays} 天內完成
      </p>
      <ol className="space-y-1.5 text-sm">
        {result.steps.map((step, index) => (
          <li key={index} className="flex items-center justify-between gap-3">
            <span className="truncate text-zinc-700">
              {index + 1}. {step.label}
            </span>
            <span className="tabular-nums">
              {formatNumber(result.total.counts[index])}
              {index > 0 && first ? <span className="ml-2 text-xs text-zinc-500">{formatPercent((result.total.counts[index] ?? 0) / first)}</span> : null}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
