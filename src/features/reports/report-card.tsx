import { useActionQuery } from "@parlor/client/react";
import { Pin02Icon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";

import { Icon } from "../../components/icon.js";
import type { MetricLabelContext } from "../report/metrics.js";
import { CATEGORIES, reportCategory, reportConditions, reportHeadline, type SavedReport, sinceText } from "./describe.js";
import { PinToggle, ReportMenu } from "./report-actions.js";
import { ReportThumbnail } from "./report-thumbnail.js";

/** A saved report in the list: its (first chart's) result drawn small, its headline number, what it covers and who saved it. */
export function ReportCard({ siteId, report, labels, canEdit }: { readonly siteId: string; readonly report: SavedReport; readonly labels: MetricLabelContext; readonly canEdit: boolean }) {
  const run = useActionQuery("runReport", { siteId, reportId: report.id });
  const category = CATEGORIES[reportCategory(report.definition)];
  const headline = run.data ? reportHeadline(report.definition, run.data, labels) : undefined;
  return (
    <article className="relative flex min-w-0 flex-col overflow-hidden rounded-card bg-white shadow-card transition-shadow has-[a:hover]:shadow-[0_0_0_1px_rgb(28_27_25/0.14),0_4px_14px_-6px_rgb(28_27_25/0.18)]">
      <ReportThumbnail definition={report.definition} result={run.data} error={run.error} />
      <div className="grid gap-2 px-3.5 pt-3 pb-3.5">
        <div className="flex min-w-0 items-center gap-1">
          <Link
            to="/sites/$siteId/reports/$reportId"
            params={{ siteId, reportId: report.id }}
            search={({ q: _q, category: _category, pinned: _pinned, sort: _sort, ...site }) => site}
            className="min-w-0 flex-1 truncate text-13.5 font-medium text-ink outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:shadow-focus"
          >
            {report.name}
          </Link>
          {canEdit ? (
            <div className="relative flex items-center gap-1">
              <PinToggle siteId={siteId} report={report} />
              <ReportMenu siteId={siteId} report={report} />
            </div>
          ) : report.pinned ? (
            <span title="已釘選" className="grid size-[26px] place-items-center text-brand [&_path]:fill-brand-line">
              <Icon icon={Pin02Icon} size={14} label="已釘選" />
            </span>
          ) : null}
        </div>
        <div className="flex min-h-[25px] min-w-0 items-baseline gap-[7px]">
          {headline ? (
            <>
              <b className="max-w-[60%] truncate text-18 font-semibold tracking-[-0.02em] text-ink">{headline.value}</b>
              <span className="truncate text-12 text-mute-2">{headline.label}</span>
            </>
          ) : run.error ? (
            <span className="text-12 text-mute-2">無法執行，打開報表看原因</span>
          ) : (
            <span className="my-[5px] h-[15px] w-28 animate-pulse rounded-sm bg-well" />
          )}
        </div>
        <div className="flex min-w-0 items-center gap-2 text-12 text-mute">
          <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-sm bg-well px-[7px] text-11 font-medium text-mute">
            <Icon icon={category.icon} size={11} />
            {category.label}
          </span>
          <span className="truncate">{[...(report.charts.length > 1 ? [`${report.charts.length} 張圖表`] : []), ...reportConditions(report.definition, { withShape: report.charts.length === 1 })].join(" · ")}</span>
        </div>
        <div className="text-11.5 text-faint">
          {report.createdByName ?? "API 金鑰"} · {sinceText(report.updatedAt)}
        </div>
      </div>
    </article>
  );
}
