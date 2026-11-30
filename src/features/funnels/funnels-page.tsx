import { useActionQuery, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { Delete02Icon, FilterIcon, MoreHorizontalIcon, PencilEdit02Icon, PlusIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import type { FunnelResult } from "../../../analytics/index.js";
import { FunnelChart, type FunnelChartStep, FunnelLegend } from "../../components/charts/funnel-chart.js";
import { Icon } from "../../components/icon.js";
import { Button, buttonClass } from "../../components/ui/button.js";
import { Card, CardHeader } from "../../components/ui/card.js";
import { EmptyState, Notice, Skeleton } from "../../components/ui/feedback.js";
import { Highlight } from "../../components/ui/highlight.js";
import { Menu, MenuItem, MenuSeparator } from "../../components/ui/overlay.js";
import { Select } from "../../components/ui/select.js";
import { cx } from "../../lib/cx.js";
import { errorMessage, formatNumber, formatPercent, joinList } from "../../lib/format.js";
import { Freshness } from "../report/freshness.js";
import { useSiteReport } from "../report/queries.js";
import { isSettling, settling, useSettled } from "../report/settling.js";
import { SaveChartButton, SaveReportButton, SaveReportDialog } from "../report/save-report-dialog.js";
import { parseRange, rangeOf, type ReportSearch } from "../report/search.js";
import { ReportToolbar } from "../report/toolbar.js";
import { Page, PageHeader } from "../../shell/app-shell.js";
import { useCanAdmin } from "../../lib/active-org.js";
import { DeleteFunnelDialog, type FunnelDraft, FunnelDialog } from "./funnel-dialog.js";
import { STEP_ICONS } from "./step-fields.js";
import {
  DEFAULT_WINDOW_DAYS,
  emptyStep,
  exampleFunnel,
  type FunnelSpec,
  fromStepInput,
  type GoalRef,
  isFunnel,
  kindOf,
  type SavedFunnel,
  stepLabel,
} from "./steps.js";
import { messages } from "../../i18n/index.js";
import { StepIntervals } from "./step-intervals.js";
import { funnelView } from "./view.js";

const m = messages({
  "zh-TW": {
    create: "新增漏斗",
    title: "漏斗分析",
    none: "尚無漏斗",
    empty: "還沒有漏斗",
    askAdmin: "請組織的管理員新增。",
    filtered: "篩選後的訪客",
    funnel: "漏斗",
    more: "{name} 的更多動作",
    edit: "編輯漏斗",
    delete: "刪除漏斗",
    sub: "{days} 天內依序完成 · {steps} 個步驟",
    thisFunnel: "這個漏斗",
    failed: "這個漏斗算不出來",
    nobody: "這段期間沒有人進入漏斗",
    intervals: "步驟間隔",
    totals: "{entered} 人進入漏斗 · {completed} 人完成 · 整體轉換率 {rate}",
    baseline: "(全部訪客 {rate})",
    quoted: "「{name}」",
    missingGoal: "一個不存在的目標",
    goalsDeleted: "這個漏斗用到已刪除的目標{names}，那一步不會有人數。換成別的步驟就能恢復。",
    goalsArchived: "這個漏斗用到已封存的目標{names}，那一步不會有人數。還原目標或換成別的步驟就能恢復。",
  },
  "zh-CN": {
    create: "添加漏斗",
    title: "漏斗分析",
    none: "暂无漏斗",
    empty: "还没有漏斗",
    askAdmin: "请组织管理员添加。",
    filtered: "筛选后的访客",
    funnel: "漏斗",
    more: "{name} 的更多动作",
    edit: "编辑漏斗",
    delete: "删除漏斗",
    sub: "{days} 天内按顺序完成 · {steps} 个步骤",
    thisFunnel: "这个漏斗",
    failed: "这个漏斗无法计算",
    nobody: "这段期间没有人进入漏斗",
    intervals: "步骤间隔",
    totals: "{entered} 人进入漏斗 · {completed} 人完成 · 整体转化率 {rate}",
    baseline: "（全部访客 {rate}）",
    quoted: "“{name}”",
    missingGoal: "一个不存在的目标",
    goalsDeleted: "这个漏斗用到已删除的目标{names}，那一步不会有人数。换成别的步骤就能恢复。",
    goalsArchived: "这个漏斗用到已归档的目标{names}，那一步不会有人数。恢复目标或换成别的步骤就能恢复。",
  },
  en: {
    create: "New funnel",
    title: "Funnels",
    none: "No funnels yet",
    empty: "No funnels yet",
    askAdmin: "Ask an admin of the organization to add one.",
    filtered: "Filtered visitors",
    funnel: "Funnel",
    more: "More actions for {name}",
    edit: "Edit funnel",
    delete: "Delete funnel",
    sub: "Completed in order within {days} days · {steps} steps",
    thisFunnel: "this funnel",
    failed: "This funnel couldn't be computed",
    nobody: "Nobody entered the funnel in this period",
    intervals: "time between steps",
    totals: "{entered} entered · {completed} completed · overall conversion {rate}",
    baseline: " (all visitors {rate})",
    quoted: "“{name}”",
    missingGoal: "a goal that no longer exists",
    goalsDeleted: "This funnel uses deleted goals ({names}), so that step has no one in it. Switch to another step to fix it.",
    goalsArchived: "This funnel uses archived goals ({names}), so that step has no one in it. Restore the goal or switch to another step to fix it.",
  },
});

export type FunnelsSearch = ReportSearch & { readonly funnel?: string | undefined };

interface DialogState {
  readonly key: number;
  readonly open: boolean;
  readonly editing: SavedFunnel | null;
  readonly initial: FunnelDraft;
}

export function FunnelsPage({ siteId, search, onChange }: { readonly siteId: string; readonly search: FunnelsSearch; readonly onChange: (patch: Partial<FunnelsSearch>) => void }) {
  const { data: reports } = useActionSuspenseQuery("listReports", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const canAdmin = useCanAdmin();
  const funnels: readonly SavedFunnel[] = reports.filter(isFunnel);
  const selected = funnels.find((funnel) => funnel.id === search.funnel) ?? funnels[0] ?? null;
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const { ref } = useAgentView(funnelView, {
    get: () => ({
      funnelId: selected?.id ?? null,
      name: selected?.name ?? null,
      range: search.range,
      funnels: funnels.map((funnel) => ({ id: funnel.id, name: funnel.name, steps: funnel.definition.report.steps.length })),
    }),
    set: (next) => {
      const range = parseRange(next.range);
      onChange({
        ...(next.funnelId !== undefined && funnels.some((funnel) => funnel.id === next.funnelId) ? { funnel: next.funnelId ?? undefined } : {}),
        ...(range ? { range } : {}),
      });
    },
  });

  const openDialog = (editing: SavedFunnel | null, initial: FunnelDraft) => setDialog({ key: (dialog?.key ?? 0) + 1, open: true, editing, initial });
  const openCreate = () => openDialog(null, { name: "", steps: [emptyStep(), emptyStep()], windowDays: DEFAULT_WINDOW_DAYS });
  const openEdit = (funnel: SavedFunnel) =>
    openDialog(funnel, { name: funnel.name, steps: funnel.definition.report.steps.map(fromStepInput), windowDays: funnel.definition.report.window?.days ?? DEFAULT_WINDOW_DAYS });
  const close = () => setDialog((current) => (current ? { ...current, open: false } : current));

  return (
    <Page>
      <div ref={ref}>
        {selected ? (
          <FunnelView
            siteId={siteId}
            search={search}
            onChange={onChange}
            funnel={selected}
            funnels={funnels}
            goals={goals}
            canAdmin={canAdmin}
            onCreate={openCreate}
            onEdit={() => openEdit(selected)}
          />
        ) : (
          <NoFunnels siteId={siteId} goals={goals} canAdmin={canAdmin} onCreate={(example) => openDialog(null, example)} />
        )}
      </div>
      {dialog ? (
        <FunnelDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={(open) => (open ? undefined : close())}
          siteId={siteId}
          goals={goals}
          initial={dialog.initial}
          editing={dialog.editing}
          range={rangeOf(search.range)}
          onSaved={(id) => {
            close();
            onChange({ funnel: id });
          }}
        />
      ) : null}
    </Page>
  );
}

function NoFunnels({ siteId, goals, canAdmin, onCreate }: { readonly siteId: string; readonly goals: readonly GoalRef[]; readonly canAdmin: boolean; readonly onCreate: (example: FunnelDraft) => void }) {
  const pages = useActionQuery("suggestValues", { siteId, dimension: "page", range: { last: "30d" }, prefix: "" }, { enabled: canAdmin });
  const create = () => {
    const example = exampleFunnel(goals, (pages.data ?? []).map((row) => row.name).filter(Boolean));
    onCreate({ ...example, windowDays: DEFAULT_WINDOW_DAYS });
  };
  const button = canAdmin ? (
    <Button variant="primary" icon={PlusIcon} onClick={create}>
      {m("create")}
    </Button>
  ) : null;
  return (
    <>
      <PageHeader title={m("title")} />
      <div className="mb-4 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="text-13.5 font-medium text-mute">{m("none")}</h2>
        <div aria-hidden className="-ml-4 grow" />
        <div className="flex gap-2">{button}</div>
      </div>
      <Card>
        <EmptyState icon={FilterIcon} title={m("empty")} className="py-14" action={button}>
          {canAdmin ? null : m("askAdmin")}
        </EmptyState>
      </Card>
    </>
  );
}

/** Keyed by the funnel and its steps: numbers kept on screen while a range loads never belong to other steps. */
function FunnelView({
  siteId,
  search,
  onChange,
  funnel,
  funnels,
  goals,
  canAdmin,
  onCreate,
  onEdit,
}: {
  readonly siteId: string;
  readonly search: FunnelsSearch;
  readonly onChange: (patch: Partial<FunnelsSearch>) => void;
  readonly funnel: SavedFunnel;
  readonly funnels: readonly SavedFunnel[];
  readonly goals: readonly GoalRef[];
  readonly canAdmin: boolean;
  readonly onCreate: () => void;
  readonly onEdit: () => void;
}) {
  const spec = funnel.definition.report;
  const report: FunnelSpec = { kind: "funnel", steps: spec.steps, ...(spec.window ? { window: spec.window } : {}) };
  const ownFilters = (funnel.definition.filters ?? []) as ReportSearch["filters"];
  const filtered = search.filters.length > 0;
  const main = useSiteReport(siteId, search, report, { filters: [...ownFilters, ...search.filters] });
  const baseline = useSiteReport(siteId, search, report, { filters: ownFilters, enabled: filtered });
  const segment = search.filters.length === 1 ? joinList(search.filters[0]!.values) : m("filtered");
  const ready = main.data !== undefined && !isSettling(main) && (!filtered || (baseline.data !== undefined && !isSettling(baseline)));
  const shown = useSettled({ name: funnel.name, spec, filtered, segment }, [main.data, filtered ? baseline.data : undefined] as const, ready);
  const [result, shownComparison] = shown.data;
  const comparison = shown.view.filtered ? shownComparison : undefined;
  const loading = !result || (shown.view.filtered && !comparison);
  const stale = !ready && !loading;
  const error = main.error ?? (filtered ? baseline.error : null);
  const labels = shown.view.spec.steps.map((step, index) => stepLabel(step, goals, result?.steps[index]?.label));
  const windowDays = result?.meta.windowDays ?? shown.view.spec.window?.days ?? DEFAULT_WINDOW_DAYS;
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <>
      <PageHeader title={m("title")} status={<Freshness siteId={siteId} results={[result, comparison]} />} />
      <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-13.5 font-medium text-ink">
          <Highlight>{m("funnel")}</Highlight>
          <Select
            look="toolbar"
            label={m("funnel")}
            value={funnel.id}
            onChange={(id) => onChange({ funnel: id })}
            options={funnels.map((item) => ({ value: item.id, label: item.name }))}
            renderValue={(option) => option?.label}
            action={canAdmin ? { label: m("create"), icon: PlusIcon, onSelect: onCreate } : undefined}
            className="max-w-full"
          />
        </h2>
        <div aria-hidden className="-ml-4 grow" />
        <div className="flex gap-2">
          {canAdmin ? (
            <Menu label={m("more", { name: funnel.name })} align="end" triggerClassName={buttonClass({ variant: "ghost", className: "w-8 px-0 data-[popup-open]:bg-ink/[0.04] data-[popup-open]:text-ink" })} trigger={<Icon icon={MoreHorizontalIcon} size={14} />}>
              <MenuItem icon={PencilEdit02Icon} onSelect={onEdit}>
                {m("edit")}
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={Delete02Icon} tone="danger" onSelect={() => setDeleting(true)}>
                {m("delete")}
              </MenuItem>
            </Menu>
          ) : null}
          <SaveReportButton canAdmin={canAdmin} onClick={() => setSaving(true)} />
          {canAdmin ? (
            <Button variant="primary" icon={PlusIcon} onClick={onCreate}>
              {m("create")}
            </Button>
          ) : null}
        </div>
      </div>
      <ReportToolbar
        siteId={siteId}
        search={search}
        onChange={onChange}
        resolved={result?.meta.range}
        end={result && !loading && !error ? <Summary result={result} comparison={comparison} stale={stale} /> : error ? null : <Skeleton className="h-4 w-72" />}
      />

      <Card className="mt-4">
        <CardHeader
          title={shown.view.name}
          sub={m("sub", { days: windowDays, steps: shown.view.spec.steps.length })}
          actions={
            <>
              {canAdmin ? <SaveChartButton chart={m("thisFunnel")} onClick={() => setSaving(true)} /> : null}
              {shown.view.filtered ? <FunnelLegend primary={shown.view.segment} /> : null}
            </>
          }
        />
        <Issues result={result} canAdmin={canAdmin} onEdit={onEdit} />
        {error ? (
          <div className="px-[18px] pb-[18px]">
            <Notice tone="error" title={m("failed")} action={canAdmin ? <Button size="xs" onClick={onEdit}>{m("edit")}</Button> : null}>
              {errorMessage(error)}
            </Notice>
          </div>
        ) : loading ? (
          <div className="px-[18px] pt-2 pb-5">
            <Skeleton className="h-[300px]" />
          </div>
        ) : (result.total.counts[0] ?? 0) === 0 ? (
          <EmptyState icon={FilterIcon} title={m("nobody")} className="pt-6 pb-12" />
        ) : (
          <div aria-busy={stale || undefined} className={settling(stale)}>
            <FunnelChart steps={chartSteps(shown.view.spec, labels, result, comparison)} />
          </div>
        )}
      </Card>

      {result && !loading && !error ? (
        <StepIntervals
          labels={labels}
          medians={result.total.medianSeconds}
          stale={stale}
          actions={canAdmin ? <SaveChartButton chart={m("intervals")} onClick={() => setSaving(true)} /> : null}
          className="mt-4"
        />
      ) : null}
      <SaveReportDialog
        open={saving}
        onOpenChange={setSaving}
        siteId={siteId}
        pageName={m("title")}
        funnelId={funnel.id}
        search={search}
        charts={[{ key: "funnel", label: funnel.name, definition: { range: rangeOf(search.range), filters: search.filters, attribution: search.attribution, report } }]}
      />
      <DeleteFunnelDialog siteId={siteId} funnel={funnel} open={deleting} onOpenChange={setDeleting} onDeleted={() => onChange({ funnel: undefined })} />
    </>
  );
}

function chartSteps(spec: FunnelSpec, labels: readonly string[], result: FunnelResult, comparison: FunnelResult | undefined): readonly FunnelChartStep[] {
  return spec.steps.map((step, index) => ({
    key: String(index),
    label: labels[index] ?? "",
    icon: STEP_ICONS[kindOf(step)],
    count: result.total.counts[index] ?? 0,
    ...(comparison ? { baseline: comparison.total.counts[index] ?? 0 } : {}),
  }));
}

function Summary({ result, comparison, stale }: { readonly result: FunnelResult; readonly comparison: FunnelResult | undefined; readonly stale: boolean }) {
  const counts = result.total.counts;
  return (
    <span aria-busy={stale || undefined} className={cx("text-12.5 text-mute-2 [&_b]:font-medium [&_b]:text-ink-2", settling(stale))}>
      {m.rich("totals", { entered: <b>{formatNumber(counts[0])}</b>, completed: <b>{formatNumber(counts.at(-1))}</b>, rate: <b>{formatPercent(result.total.conversion)}</b> })}
      {comparison ? m("baseline", { rate: formatPercent(comparison.total.conversion) }) : null}
    </span>
  );
}

function Issues({ result, canAdmin, onEdit }: { readonly result: FunnelResult | undefined; readonly canAdmin: boolean; readonly onEdit: () => void }) {
  if (!result || result.issues.length === 0) return null;
  const archived = result.issues.flatMap((issue) => (issue.kind === "goal_archived" ? [m("quoted", { name: issue.goalName })] : []));
  const gone = result.issues.flatMap((issue) => (issue.kind === "goal_archived" ? [] : [issue.kind === "goal_deleted" ? m("quoted", { name: issue.goalName }) : m("missingGoal")]));
  const edit = canAdmin ? <Button size="xs" onClick={onEdit}>{m("edit")}</Button> : null;
  return (
    <div className="grid gap-2 px-[18px] pb-2">
      {gone.length > 0 ? (
        <Notice tone="warn" action={edit}>
          {m("goalsDeleted", { names: joinList(gone) })}
        </Notice>
      ) : null}
      {archived.length > 0 ? (
        <Notice tone="warn" action={edit}>
          {m("goalsArchived", { names: joinList(archived) })}
        </Notice>
      ) : null}
    </div>
  );
}
