import { useActionQuery } from "@parlor/client/react";
import { ChartHistogramIcon, Flag02Icon, PencilEdit02Icon, PlayIcon, Target02Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";

import type { ExperimentSummary } from "../../../actions/experiments.js";
import type { ExperimentInterval, ExperimentResult, Range } from "../../../analytics/index.js";
import { MultiSparkline } from "../../components/charts/small-charts.js";
import { Icon } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { Skeleton } from "../../components/ui/feedback.js";
import { MenuItem } from "../../components/ui/overlay.js";
import { Table, Td, Th, Tr } from "../../components/ui/table.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatMonthDay } from "../../lib/format.js";
import { type GoalRef, stepLabel } from "../funnels/steps.js";
import { RowMenuTrigger } from "../links/links-card.js";
import { formatValue } from "./model.js";

const m = messages({
  "zh-TW": {
    goal: "目標",
    status: "狀態",
    arms: "做法比較",
    trend: "趨勢",
    running: "進行中",
    planned: "規劃中",
    ended: "已結束",
    period: "{from} – {to}",
    notStarted: "開始後才收數字",
    notInRange: "這段期間沒有進行",
    details: "詳細數據",
    start: "開始實驗",
    end: "結束實驗",
    edit: "編輯實驗",
    goalGone: "鎖定的目標已刪除",
    baseline: "全站平均",
  },
  en: {
    goal: "Goal",
    status: "Status",
    arms: "Variants",
    trend: "Trend",
    running: "Running",
    planned: "Planned",
    ended: "Ended",
    period: "{from} – {to}",
    notStarted: "Numbers start once it starts",
    notInRange: "Not running in this period",
    details: "Details",
    start: "Start experiment",
    end: "End experiment",
    edit: "Edit experiment",
    goalGone: "The tracked goal was deleted",
    baseline: "Site average",
  },
});

const STATUS_DOT = {
  running: "bg-brand shadow-[0_0_0_3px_var(--color-brand-soft)]",
  planned: "bg-white shadow-[inset_0_0_0_1.5px_var(--color-faint)]",
  ended: "bg-ghost",
} as const;

export function ExperimentsTable({
  siteId,
  range,
  interval,
  experiments,
  goals,
  canAdmin,
  onDetails,
  onStart,
  onEnd,
  onEdit,
}: {
  readonly siteId: string;
  readonly range: Range;
  readonly interval: ExperimentInterval;
  readonly experiments: readonly ExperimentSummary[];
  readonly goals: readonly GoalRef[];
  readonly canAdmin: boolean;
  readonly onDetails: (experiment: ExperimentSummary) => void;
  readonly onStart: (experiment: ExperimentSummary) => void;
  readonly onEnd: (experiment: ExperimentSummary) => void;
  readonly onEdit: (experiment: ExperimentSummary) => void;
}) {
  return (
    <Card>
      <Table className="table-fixed">
        <colgroup>
          <col />
          <col className="w-[104px]" />
          <col className="w-[38%]" />
          <col className="w-[164px]" />
          <col className="w-[52px]" />
        </colgroup>
        <thead>
          <tr>
            <Th align="left">{m("goal")}</Th>
            <Th align="left">{m("status")}</Th>
            <Th align="left">{m("arms")}</Th>
            <Th align="left">{m("trend")}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {experiments.map((experiment) => (
            <ExperimentRow
              key={experiment.id}
              siteId={siteId}
              range={range}
              interval={interval}
              experiment={experiment}
              goals={goals}
              menu={
                <RowMenuTrigger>
                  {experiment.status !== "planned" ? (
                    <MenuItem icon={ChartHistogramIcon} onSelect={() => onDetails(experiment)}>
                      {m("details")}
                    </MenuItem>
                  ) : null}
                  {canAdmin ? (
                    <MenuItem icon={PencilEdit02Icon} onSelect={() => onEdit(experiment)}>
                      {m("edit")}
                    </MenuItem>
                  ) : null}
                  {canAdmin && experiment.status === "planned" ? (
                    <MenuItem icon={PlayIcon} onSelect={() => onStart(experiment)}>
                      {m("start")}
                    </MenuItem>
                  ) : null}
                  {canAdmin && experiment.status === "running" ? (
                    <MenuItem icon={Flag02Icon} onSelect={() => onEnd(experiment)}>
                      {m("end")}
                    </MenuItem>
                  ) : null}
                </RowMenuTrigger>
              }
            />
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

function ExperimentRow({
  siteId,
  range,
  interval,
  experiment,
  goals,
  menu,
}: {
  readonly siteId: string;
  readonly range: Range;
  readonly interval: ExperimentInterval;
  readonly experiment: ExperimentSummary;
  readonly goals: readonly GoalRef[];
  readonly menu: React.ReactNode;
}) {
  const started = experiment.status !== "planned";
  const result = useActionQuery("experimentResult", { siteId, experimentId: experiment.id, range, interval }, { enabled: started, placeholderData: keepPreviousData });
  const data = started ? (result.data ? result.data.result : undefined) : null;
  const when = experiment.status === "ended" && experiment.period ? m("period", { from: formatMonthDay(experiment.period.from), to: formatMonthDay(experiment.period.to) }) : null;
  return (
    <Tr>
      <Td align="left" className="h-auto py-3 whitespace-normal">
        <div className="text-13.5 font-medium text-ink">{experiment.goal}</div>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-12 text-mute-2">
          <Icon icon={Target02Icon} size={13} className="shrink-0 text-faint" />
          <span className="truncate">{stepLabel(experiment.spec.metric, goals)}</span>
          {when ? (
            <>
              <span className="text-faint">·</span>
              <span className="shrink-0">{when}</span>
            </>
          ) : null}
        </div>
      </Td>
      <Td align="left">
        <span className="inline-flex items-center gap-2 text-12.5 text-mute">
          <i className={cx("size-[7px] rounded-full", STATUS_DOT[experiment.status])} />
          {m(experiment.status)}
        </span>
      </Td>
      <Td align="left" className="h-auto py-3">
        <Arms experiment={experiment} result={data} />
      </Td>
      <Td align="left">
        {data ? (
          <MultiSparkline series={trendSeries(data)} />
        ) : data === undefined ? (
          <Skeleton className="h-8 w-[132px]" />
        ) : null}
      </Td>
      <Td>{menu}</Td>
    </Tr>
  );
}

/** Each variant's value with a bar against the best one, then the site average when compared against; labels alone before the experiment starts. */
function Arms({ experiment, result }: { readonly experiment: ExperimentSummary; readonly result: ExperimentResult | null | undefined }) {
  if (result === null && experiment.status !== "planned") return <span className="text-12.5 text-faint">{m("notInRange")}</span>;
  if (result === null) {
    return (
      <div className="grid gap-1">
        <div className="flex flex-wrap gap-1.5">
          {experiment.spec.arms.map((arm, index) => (
            <span key={index} className="inline-flex items-center gap-1.5 text-12.5 text-ink-2">
              <i className="size-[7px] rounded-[2px] bg-ghost" />
              {arm.label}
            </span>
          ))}
          {experiment.spec.baseline ? (
            <span className="inline-flex items-center gap-1.5 text-12.5 text-mute-2">
              <i className={cx("size-[7px]", BASELINE_SWATCH)} />
              {m("baseline")}
            </span>
          ) : null}
        </div>
        <span className="text-12 text-faint">{m("notStarted")}</span>
      </div>
    );
  }
  if (result === undefined) return <Skeleton className="h-9 w-full" />;
  if (result.issues.length > 0) return <span className="text-12.5 text-mute-2">{m("goalGone")}</span>;
  const best = Math.max(0, ...[...result.arms, ...(result.baseline ? [result.baseline] : [])].map((arm) => arm.value ?? 0));
  const leader = leaderOf(result);
  const width = (value: number | null) => `${best > 0 ? ((value ?? 0) / best) * 100 : 0}%`;
  return (
    <div className="grid gap-1.5">
      {result.arms.map((arm, index) => {
        const color = index === leader ? LEADER : OTHER;
        return (
          <div key={index} className={ARM_ROW}>
            <span className="flex min-w-0 items-center gap-1.5 text-ink-2">
              <i className="size-[7px] shrink-0 rounded-[2px]" style={{ background: color }} />
              <span className="truncate">{arm.label}</span>
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-well">
              <i className="block h-full rounded-full" style={{ width: width(arm.value), background: color }} />
            </span>
            <span className={cx("text-right tabular-nums", index === leader ? "font-medium text-ink" : "text-mute")}>{formatValue(result.measure, arm.value)}</span>
          </div>
        );
      })}
      {result.baseline ? (
        <div className={ARM_ROW}>
          <span className="flex min-w-0 items-center gap-1.5 text-mute-2">
            <i className={cx("size-[7px] shrink-0", BASELINE_SWATCH)} />
            <span className="truncate">{m("baseline")}</span>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-well">
            <i className="block h-full rounded-full" style={{ width: width(result.baseline.value), background: BASELINE }} />
          </span>
          <span className="text-right text-mute-2 tabular-nums">{formatValue(result.measure, result.baseline.value)}</span>
        </div>
      ) : null}
    </div>
  );
}

const ARM_ROW = "grid grid-cols-[minmax(0,120px)_minmax(24px,1fr)_auto] items-center gap-2.5 text-12.5";
const LEADER = "var(--color-brand)";
const OTHER = "var(--color-ghost)";
const BASELINE = "var(--color-line-4)";
const BASELINE_SWATCH = "rounded-full shadow-[inset_0_0_0_1.5px_var(--color-faint)]";

/** The one arm ahead of all others and of the site average; none when nobody converted yet or the best is a tie. */
function leaderOf(result: ExperimentResult): number | null {
  const values = result.arms.map((arm) => arm.value ?? 0);
  const best = Math.max(0, ...values);
  if (best === 0 || values.filter((value) => value === best).length > 1) return null;
  if (result.baseline && best <= (result.baseline.value ?? 0)) return null;
  return values.indexOf(best);
}

/** One line per arm, the leader's drawn last so it stays on top of the gray ones; the site average dashed beneath them. */
function trendSeries(result: ExperimentResult) {
  const leader = leaderOf(result);
  const lines = result.arms.map((arm, index) => ({ values: arm.series.map((point) => point.value), color: index === leader ? LEADER : OTHER, leads: index === leader }));
  const baseline = result.baseline ? [{ values: result.baseline.series.map((point) => point.value), color: "var(--color-faint)", dashed: true }] : [];
  return [...baseline, ...lines.filter((line) => !line.leads), ...lines.filter((line) => line.leads)];
}
