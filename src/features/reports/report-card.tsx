import { useActionQuery } from "@parlor/client/react";
import { Pin02Icon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";

import { Icon } from "../../components/icon.js";
import { messages } from "../../i18n/index.js";
import { noFunnelsText, useFunnelsLockedOn } from "../billing/plan-locked.js";
import { CATEGORIES, reportCategory, reportConditions, type SavedReport, sinceText } from "./describe.js";
import { PinToggle, ReportMenu } from "./report-actions.js";
import { ReportThumbnail } from "./report-thumbnail.js";

const m = messages({
  "zh-TW": { pinned: "已釘選", charts: "{n} 張圖表", apiKey: "API 金鑰" },
  "zh-CN": { pinned: "已置顶", charts: "{n} 张图表", apiKey: "API 密钥" },
  en: { pinned: "Pinned", charts: "{n} charts", apiKey: "API key" },
});

/** A saved report in the list: its (first chart's) result drawn small, what it covers and who saved it. */
export function ReportCard({ siteId, report, canEdit }: { readonly siteId: string; readonly report: SavedReport; readonly canEdit: boolean }) {
  const funnelsLockedOn = useFunnelsLockedOn();
  const locked = funnelsLockedOn !== undefined && report.definition.report.kind === "funnel" ? funnelsLockedOn : undefined;
  const run = useActionQuery("runReport", { siteId, reportId: report.id }, { enabled: locked === undefined });
  const category = CATEGORIES[reportCategory(report.definition, report.charts)];
  return (
    <article className="relative flex min-w-0 flex-col overflow-hidden rounded-card bg-white shadow-card transition-shadow has-[a:hover]:shadow-card-hover">
      <ReportThumbnail definition={report.definition} result={run.data} error={run.error} note={locked === undefined ? undefined : noFunnelsText(locked)} />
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
            <div className="relative flex items-center">
              <PinToggle siteId={siteId} report={report} />
              <ReportMenu siteId={siteId} report={report} triggerClassName="!w-[22px]" />
            </div>
          ) : report.pinned ? (
            <span title={m("pinned")} className="grid size-[26px] place-items-center text-brand [&_path]:fill-brand-line">
              <Icon icon={Pin02Icon} size={14} label={m("pinned")} />
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 items-center gap-2 text-12 text-mute">
          <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-sm bg-well px-[7px] text-11 font-medium text-mute">
            <Icon icon={category.icon} size={11} />
            {category.label}
          </span>
          <span className="truncate">{[...(report.charts.length > 1 ? [m("charts", { n: report.charts.length })] : []), ...reportConditions(report.definition, { withShape: report.charts.length === 1 })].join(" · ")}</span>
        </div>
        <div className="text-12 text-faint">
          {report.createdByName ?? m("apiKey")} · {sinceText(report.updatedAt)}
        </div>
      </div>
    </article>
  );
}
