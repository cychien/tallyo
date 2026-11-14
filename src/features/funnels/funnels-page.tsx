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
import { errorMessage, formatNumber, formatPercent } from "../../lib/format.js";
import { Freshness } from "../report/freshness.js";
import { useSiteReport } from "../report/queries.js";
import { isSettling, settling, useSettled } from "../report/settling.js";
import { SaveChartButton, SaveReportButton, SaveReportDialog } from "../report/save-report-dialog.js";
import { RANGE_KEYS, rangeOf, type ReportSearch } from "../report/search.js";
import { ReportToolbar } from "../report/toolbar.js";
import { Page, PageHeader } from "../../shell/app-shell.js";
import { useCanAdmin } from "../../lib/active-org.js";
import { DeleteFunnelDialog, type FunnelDraft, FunnelDialog, STEP_ICONS } from "./funnel-dialog.js";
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
import { StepIntervals } from "./step-intervals.js";
import { funnelView } from "./view.js";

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
      const range = RANGE_KEYS.find((key) => key === next.range);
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
      新增漏斗
    </Button>
  ) : null;
  return (
    <>
      <PageHeader title="漏斗分析" />
      <div className="mb-4 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="text-13.5 font-medium text-mute">尚無漏斗</h2>
        <div aria-hidden className="-ml-4 grow" />
        <div className="flex gap-2">{button}</div>
      </div>
      <Card>
        <EmptyState icon={FilterIcon} title="還沒有漏斗" className="py-14" action={button}>
          {canAdmin ? null : "請組織的管理員新增。"}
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
  const segment = search.filters.length === 1 ? search.filters[0]!.values.join("、") : "篩選後的訪客";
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
      <PageHeader title="漏斗分析" status={<Freshness results={[result, comparison]} />} />
      <div className="mb-2.5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h2 className="flex min-w-0 flex-wrap items-center gap-2 text-13.5 font-medium text-ink">
          <Highlight>漏斗</Highlight>
          <Select
            look="toolbar"
            label="漏斗"
            value={funnel.id}
            onChange={(id) => onChange({ funnel: id })}
            options={funnels.map((item) => ({ value: item.id, label: item.name }))}
            renderValue={(option) => option?.label}
            action={canAdmin ? { label: "新增漏斗", icon: PlusIcon, onSelect: onCreate } : undefined}
            className="max-w-full"
          />
        </h2>
        <div aria-hidden className="-ml-4 grow" />
        <div className="flex gap-2">
          {canAdmin ? (
            <Menu label={`${funnel.name} 的更多動作`} align="end" triggerClassName={buttonClass({ variant: "ghost", className: "w-8 px-0 data-[popup-open]:bg-ink/[0.04] data-[popup-open]:text-ink" })} trigger={<Icon icon={MoreHorizontalIcon} size={14} />}>
              <MenuItem icon={PencilEdit02Icon} onSelect={onEdit}>
                編輯漏斗
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={Delete02Icon} tone="danger" onSelect={() => setDeleting(true)}>
                刪除漏斗
              </MenuItem>
            </Menu>
          ) : null}
          <SaveReportButton canAdmin={canAdmin} onClick={() => setSaving(true)} />
          {canAdmin ? (
            <Button variant="primary" icon={PlusIcon} onClick={onCreate}>
              新增漏斗
            </Button>
          ) : null}
        </div>
      </div>
      <ReportToolbar
        siteId={siteId}
        search={search}
        onChange={onChange}
        compare={false}
        resolved={result?.meta.range}
        end={result && !loading && !error ? <Summary result={result} comparison={comparison} stale={stale} /> : error ? null : <Skeleton className="h-4 w-72" />}
      />

      <Card className="mt-4">
        <CardHeader
          title={shown.view.name}
          sub={`${windowDays} 天內依序完成 · ${shown.view.spec.steps.length} 個步驟`}
          actions={
            <>
              {canAdmin ? <SaveChartButton chart="這個漏斗" onClick={() => setSaving(true)} /> : null}
              {shown.view.filtered ? <FunnelLegend primary={shown.view.segment} /> : null}
            </>
          }
        />
        <Issues result={result} canAdmin={canAdmin} onEdit={onEdit} />
        {error ? (
          <div className="px-[18px] pb-[18px]">
            <Notice tone="error" title="這個漏斗算不出來" action={canAdmin ? <Button size="xs" onClick={onEdit}>編輯漏斗</Button> : null}>
              {errorMessage(error)}
            </Notice>
          </div>
        ) : loading ? (
          <div className="px-[18px] pt-2 pb-5">
            <Skeleton className="h-[300px]" />
          </div>
        ) : (result.total.counts[0] ?? 0) === 0 ? (
          <EmptyState icon={FilterIcon} title="這段期間沒有人進入漏斗" className="pt-6 pb-12" />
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
          actions={canAdmin ? <SaveChartButton chart="步驟間隔" onClick={() => setSaving(true)} /> : null}
          className="mt-4"
        />
      ) : null}
      <SaveReportDialog
        open={saving}
        onOpenChange={setSaving}
        siteId={siteId}
        pageName="漏斗分析"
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
      <b>{formatNumber(counts[0])}</b> 人進入漏斗 · <b>{formatNumber(counts.at(-1))}</b> 人完成 · 整體轉換率 <b>{formatPercent(result.total.conversion)}</b>
      {comparison ? `(全部訪客 ${formatPercent(comparison.total.conversion)})` : null}
    </span>
  );
}

function Issues({ result, canAdmin, onEdit }: { readonly result: FunnelResult | undefined; readonly canAdmin: boolean; readonly onEdit: () => void }) {
  if (!result || result.issues.length === 0) return null;
  const names = result.issues.map((issue) => (issue.kind === "goal_deleted" ? `「${issue.goalName}」` : "一個不存在的目標"));
  return (
    <div className="px-[18px] pb-2">
      <Notice tone="warn" action={canAdmin ? <Button size="xs" onClick={onEdit}>編輯漏斗</Button> : null}>
        這個漏斗用到已刪除的目標{names.join("、")}，那一步不會有人數。換成別的步驟就能恢復。
      </Notice>
    </div>
  );
}
