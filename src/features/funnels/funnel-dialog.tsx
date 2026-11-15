import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { PlusIcon, Bookmark01Icon, Cancel01Icon, File01Icon, FlashIcon, Target02Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";

import type { Range } from "../../../analytics/index.js";
import type { ReportId } from "../../../tenancy/index.js";
import { Icon } from "../../components/icon.js";
import { Button, IconButton } from "../../components/ui/button.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { Dialog } from "../../components/ui/overlay.js";
import { Select, type SelectOption } from "../../components/ui/select.js";
import { DragHandle, useSortable } from "../../components/ui/sortable.js";
import { SuggestInput, type Suggestion } from "../../components/ui/suggest-input.js";
import { cx } from "../../lib/cx.js";
import { errorMessage, formatNumber } from "../../lib/format.js";
import {
  emptyStep,
  type FunnelSpec,
  type GoalRef,
  MAX_STEPS,
  MIN_STEPS,
  type PageOp,
  type SavedFunnel,
  type StepDraft,
  type StepKind,
  stepLabel,
  stepProblem,
  toStepInput,
  WINDOW_DAYS,
} from "./steps.js";
import { messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": {
    nameMissing: "請幫漏斗取個名稱",
    invalidEvent: "第 {n} 步的事件名稱不正確：只能用英數字、底線、句點、冒號、斜線、連字號和空格",
    incomplete: "第 {n} 步還沒填好",
    edit: "編輯漏斗",
    create: "新增漏斗",
    cancel: "取消",
    save: "儲存",
    createSubmit: "建立漏斗",
    name: "名稱",
    namePlaceholder: "例如 結帳流程",
    steps: "步驟",
    stepsHint: "依序完成，2 到 8 步",
    addStep: "新增步驟",
    window: "轉換期限",
    days: "{n} 天",
    within: "內完成步驟才算轉換",
    saveTitle: "儲存漏斗的變更？",
    saveBody: "有 {n} 份報表參考這個漏斗，儲存後它們會改用新的步驟和轉換期限計算。",
    deleteTitle: "刪除「{name}」？",
    deleteWithReports: "參考這個漏斗的 {n} 份報表會一起刪除，無法復原。用到它們的儀表板會留下空位。",
    deleteBody: "刪除後無法復原。用到它的儀表板會留下空位。",
    deleteConfirm: "刪除漏斗",
    page: "頁面",
    goal: "目標",
    event: "事件",
    urlContains: "網址包含",
    urlIs: "網址是",
    nameIs: "名稱是",
    drag: "拖曳以調整第 {n} 步的順序",
    stepKind: "第 {n} 步的類型",
    stepGoal: "第 {n} 步的目標",
    chooseGoal: "選擇目標",
    stepOp: "第 {n} 步的條件",
    stepUrl: "第 {n} 步的網址",
    stepEvent: "第 {n} 步的事件名稱",
    stepLabel: "第 {n} 步的顯示名稱",
    goalName: "用目標名稱",
    labelOptional: "顯示名稱 (選填)",
    goalNameHint: "目標步驟顯示目標的名稱",
    removeStep: "刪除第 {n} 步",
    preview: "預覽 · 近 30 天全部訪客",
    previewEmpty: "填好步驟後，這裡會顯示每一步人數。",
  },
  en: {
    nameMissing: "Give the funnel a name",
    invalidEvent: "Step {n}'s event name isn't valid: use only letters, numbers, underscores, periods, colons, slashes, hyphens and spaces",
    incomplete: "Step {n} isn't filled in yet",
    edit: "Edit funnel",
    create: "New funnel",
    cancel: "Cancel",
    save: "Save",
    createSubmit: "Create funnel",
    name: "Name",
    namePlaceholder: "e.g. Checkout flow",
    steps: "Steps",
    stepsHint: "Completed in order, 2 to 8 steps",
    addStep: "Add step",
    window: "Conversion window",
    days: { one: "{n} day", other: "{n} days" },
    within: "to complete the steps and count as a conversion",
    saveTitle: "Save changes to the funnel?",
    saveBody: { one: "{n} report uses this funnel; once saved, it's computed with the new steps and conversion window.", other: "{n} reports use this funnel; once saved, they're computed with the new steps and conversion window." },
    deleteTitle: "Delete “{name}”?",
    deleteWithReports: { one: "The report that uses this funnel is deleted with it, and this can't be undone. Dashboards using it will have an empty spot.", other: "The {n} reports that use this funnel are deleted with it, and this can't be undone. Dashboards using them will have empty spots." },
    deleteBody: "This can't be undone. Dashboards using it will have an empty spot.",
    deleteConfirm: "Delete funnel",
    page: "Page",
    goal: "Goal",
    event: "Event",
    urlContains: "URL contains",
    urlIs: "URL is",
    nameIs: "Name is",
    drag: "Drag to reorder step {n}",
    stepKind: "Step {n} type",
    stepGoal: "Step {n} goal",
    chooseGoal: "Choose a goal",
    stepOp: "Step {n} condition",
    stepUrl: "Step {n} URL",
    stepEvent: "Step {n} event name",
    stepLabel: "Step {n} display name",
    goalName: "Uses the goal's name",
    labelOptional: "Display name (optional)",
    goalNameHint: "Goal steps show the goal's name",
    removeStep: "Remove step {n}",
    preview: "Preview · all visitors, last 30 days",
    previewEmpty: "Once the steps are filled in, the number of people at each step shows here.",
  },
});

export const STEP_ICONS = { page: File01Icon, goal: Target02Icon, event: FlashIcon } as const;

const PREVIEW_RANGE: Range = { last: "30d" };

export interface FunnelDraft {
  readonly name: string;
  readonly steps: readonly StepDraft[];
  readonly windowDays: number;
}

/**
 * 新增漏斗 / 編輯漏斗: a name, 2 to 8 steps in order, the conversion window, and a live preview of
 * the last 30 days. Editing keeps the rest of the saved definition (range, filters, breakdown).
 * The form starts from `initial` when it mounts: give it a new `key` for each opening.
 */
export function FunnelDialog({
  open,
  onOpenChange,
  siteId,
  goals,
  initial,
  editing,
  range,
  onSaved,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly siteId: string;
  readonly goals: readonly GoalRef[];
  readonly initial: FunnelDraft;
  readonly editing: SavedFunnel | null;
  /** Stored with a new funnel for saved-report readers; the page always runs its own range. */
  readonly range: Range;
  readonly onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(initial.name);
  const [steps, setSteps] = useState<readonly StepDraft[]>(initial.steps);
  const [windowDays, setWindowDays] = useState(initial.windowDays);
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState<"save" | null>(null);
  const reports = useActionQuery("listReports", { siteId });
  const dependents = editing ? (reports.data ?? []).filter((report) => report.funnelId === editing.id) : [];
  const save = useActionMutation("saveReport");
  const update = useActionMutation("updateReport");
  const sortable = useSortable(steps, setSteps);
  const nameId = useId();

  const problems = steps.map((step) => stepProblem(step, goals));
  const firstProblem = problems.findIndex((problem) => problem !== null);
  const nameMissing = !name.trim();
  const report: FunnelSpec = { ...(editing?.definition.report ?? {}), kind: "funnel", steps: steps.map(toStepInput), window: { days: windowDays } };

  const setStep = (index: number, patch: Partial<StepDraft>) => setSteps(steps.map((step, i) => (i === index ? { ...step, ...patch } : step)));

  const stepsChanged = JSON.stringify(steps.map(toStepInput)) !== JSON.stringify(initial.steps.map(toStepInput)) || windowDays !== initial.windowDays;

  const submit = () => {
    setSubmitted(true);
    if (nameMissing || firstProblem >= 0) return;
    if (editing && stepsChanged && dependents.length > 0 && confirming !== "save") {
      setConfirming("save");
      return;
    }
    const done = { onSuccess: (saved: { readonly id: string }) => onSaved(saved.id) };
    if (editing) {
      update.mutate({ siteId, reportId: editing.id as ReportId, name: name.trim(), definition: { ...editing.definition, report } }, done);
    } else {
      save.mutate({ siteId, name: name.trim(), definition: { range, filters: [], report } }, done);
    }
  };

  const problemText =
    nameMissing ? m("nameMissing") : firstProblem >= 0 ? (problems[firstProblem] === "invalid" ? m("invalidEvent", { n: firstProblem + 1 }) : m("incomplete", { n: firstProblem + 1 })) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? m("edit") : m("create")}
      width={640}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m("cancel")}
          </Button>
          <Button variant="primary" onClick={submit} loading={save.isPending || update.isPending}>
            {editing ? m("save") : m("createSubmit")}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={m("name")} htmlFor={nameId}>
          <Input id={nameId} autoFocus value={name} maxLength={80} onChange={(event) => setName(event.target.value)} placeholder={m("namePlaceholder")} aria-invalid={submitted && nameMissing} />
        </Field>

        <Field label={m("steps")} optional={m("stepsHint")}>
          <ol className="grid gap-1.5">
            {steps.map((step, index) => (
              <StepRow
                key={step.id}
                siteId={siteId}
                step={step}
                index={index}
                goals={goals}
                invalid={submitted && problems[index] !== null}
                canRemove={steps.length > MIN_STEPS}
                onChange={(patch) => setStep(index, patch)}
                onRemove={() => setSteps(steps.filter((_, i) => i !== index))}
                rowProps={sortable.rowProps(index)}
                handleProps={sortable.handleProps(index)}
              />
            ))}
          </ol>
          {steps.length < MAX_STEPS ? (
            <button
              type="button"
              onClick={() => setSteps([...steps, emptyStep()])}
              className="mt-0.5 flex h-[30px] w-fit items-center gap-1.5 rounded-md px-2.5 text-12.5 font-medium text-brand outline-none hover:bg-brand-soft focus-visible:shadow-focus sm:ml-[44px]"
            >
              <Icon icon={PlusIcon} size={13} strokeWidth={2.2} className="pixel-center" />
              {m("addStep")}
            </button>
          ) : null}
        </Field>

        <Field label={m("window")}>
          <div className="flex items-center gap-2.5 text-12.5 text-mute">
            <Select
              label={m("window")}
              value={String(windowDays)}
              onChange={(days) => setWindowDays(Number(days))}
              options={WINDOW_DAYS.map((days) => ({ value: String(days), label: m("days", { n: days }) }))}
              className="w-[92px]"
            />
            <span>{m("within")}</span>
          </div>
        </Field>

        <Preview siteId={siteId} report={report} ready={open && firstProblem < 0} steps={steps} goals={goals} />
        <button type="submit" hidden />
      </form>
      <div className="mt-3 grid gap-1">
        {submitted && problemText ? (
          <p role="alert" className="text-12.5 text-danger">
            {problemText}
          </p>
        ) : null}
        <FormError error={save.error ?? update.error} />
      </div>
      {editing ? (
        <ConfirmDialog
          open={confirming === "save"}
          onOpenChange={(next) => setConfirming(next ? "save" : null)}
          title={m("saveTitle")}
          description={m("saveBody", { n: dependents.length })}
          confirmLabel={m("save")}
          tone="primary"
          busy={update.isPending}
          error={update.error}
          onConfirm={submit}
        >
          <DependentReports names={dependents.map((report) => report.name)} />
        </ConfirmDialog>
      ) : null}
    </Dialog>
  );
}

/** Confirms deleting a funnel, naming the saved reports of it that go with it. */
export function DeleteFunnelDialog({
  siteId,
  funnel,
  open,
  onOpenChange,
  onDeleted,
}: {
  readonly siteId: string;
  readonly funnel: SavedFunnel;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDeleted: () => void;
}) {
  const reports = useActionQuery("listReports", { siteId });
  const dependents = (reports.data ?? []).filter((report) => report.funnelId === funnel.id);
  const remove = useActionMutation("deleteReport");
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={m("deleteTitle", { name: funnel.name })}
      description={
        dependents.length > 0
          ? m("deleteWithReports", { n: dependents.length })
          : m("deleteBody")
      }
      confirmLabel={m("deleteConfirm")}
      busy={remove.isPending}
      error={remove.error}
      onConfirm={() => remove.mutate({ siteId, reportId: funnel.id as ReportId }, { onSuccess: onDeleted })}
    >
      {dependents.length > 0 ? <DependentReports names={dependents.map((report) => report.name)} /> : null}
    </ConfirmDialog>
  );
}

function DependentReports({ names }: { readonly names: readonly string[] }) {
  return (
    <ul className="grid gap-1.5 rounded-lg bg-sunk px-3 py-2.5">
      {names.map((name, index) => (
        <li key={index} className="flex min-w-0 items-center gap-2 text-13 text-ink-2">
          <Icon icon={Bookmark01Icon} size={13} className="shrink-0 text-faint" />
          <span className="truncate">{name}</span>
        </li>
      ))}
    </ul>
  );
}

const KIND_OPTIONS = (hasGoals: boolean): readonly SelectOption<StepKind>[] => [
  { value: "page", label: m("page"), icon: STEP_ICONS.page },
  { value: "goal", label: m("goal"), icon: STEP_ICONS.goal, disabled: !hasGoals },
  { value: "event", label: m("event"), icon: STEP_ICONS.event },
];

const PAGE_OPS: readonly SelectOption<PageOp>[] = [
  { value: "contains", label: m("urlContains") },
  { value: "is", label: m("urlIs") },
];

/** On a phone the value takes its own line under the step's selects; `w-0` keeps its text from widening the row. */
const VALUE_SLOT = "order-2 ml-[44px] w-0 basis-[calc(100%-44px)] sm:order-none sm:ml-0 sm:flex-1 sm:basis-0";

const EVENT_OPS: readonly SelectOption<"is">[] = [{ value: "is", label: m("nameIs") }];

function StepRow({
  siteId,
  step,
  index,
  goals,
  invalid,
  canRemove,
  onChange,
  onRemove,
  rowProps,
  handleProps,
}: {
  readonly siteId: string;
  readonly step: StepDraft;
  readonly index: number;
  readonly goals: readonly GoalRef[];
  readonly invalid: boolean;
  readonly canRemove: boolean;
  readonly onChange: (patch: Partial<StepDraft>) => void;
  readonly onRemove: () => void;
  readonly rowProps: ReturnType<ReturnType<typeof useSortable>["rowProps"]>;
  readonly handleProps: ReturnType<ReturnType<typeof useSortable>["handleProps"]>;
}) {
  const number = index + 1;
  const suggestions = useStepSuggestions(siteId, step);
  return (
    <li {...rowProps} className="flex flex-wrap items-center gap-1.5 bg-white sm:flex-nowrap">
      <DragHandle {...handleProps} label={m("drag", { n: number })} />
      <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-well text-11.5 font-medium text-mute">{number}</span>
      <Select
        label={m("stepKind", { n: number })}
        value={step.kind}
        onChange={(kind) => onChange({ kind, pageOp: kind === "page" ? "contains" : "is", value: "", goalId: kind === "goal" ? (goals[0]?.id ?? null) : null, where: [] })}
        options={KIND_OPTIONS(goals.length > 0)}
        className="w-[100px] shrink-0"
      />
      {step.kind === "goal" ? (
        <Select
          label={m("stepGoal", { n: number })}
          value={step.goalId}
          onChange={(goalId) => onChange({ goalId })}
          options={goals.map((goal) => ({ value: goal.id, label: goal.name }))}
          placeholder={m("chooseGoal")}
          className={cx(VALUE_SLOT, invalid && "shadow-[inset_0_0_0_1px_var(--color-danger)]")}
        />
      ) : (
        <>
          {step.kind === "page" ? (
            <Select label={m("stepOp", { n: number })} value={step.pageOp} onChange={(pageOp) => onChange({ pageOp })} options={PAGE_OPS} className="w-[104px] shrink-0" />
          ) : (
            <Select label={m("stepOp", { n: number })} value="is" onChange={() => {}} options={EVENT_OPS} className="w-[104px] shrink-0" />
          )}
          <SuggestInput
            label={m(step.kind === "page" ? "stepUrl" : "stepEvent", { n: number })}
            value={step.value}
            onChange={(value) => onChange({ value })}
            suggestions={suggestions}
            filter={step.kind === "event" || step.pageOp === "contains"}
            placeholder={step.kind === "page" ? (step.pageOp === "contains" ? "/products/" : "/checkout") : "order_completed"}
            invalid={invalid}
            className={VALUE_SLOT}
          />
        </>
      )}
      <Input
        aria-label={m("stepLabel", { n: number })}
        value={step.kind === "goal" ? "" : step.label}
        onChange={(event) => onChange({ label: event.target.value })}
        maxLength={80}
        disabled={step.kind === "goal"}
        placeholder={step.kind === "goal" ? m("goalName") : m("labelOptional")}
        title={step.kind === "goal" ? m("goalNameHint") : undefined}
        className={cx("order-3 ml-[44px] w-0 basis-[calc(100%-44px)] sm:order-none sm:ml-0 sm:basis-[150px] sm:shrink-0", step.kind === "goal" && "max-sm:hidden")}
      />
      <IconButton icon={Cancel01Icon} label={m("removeStep", { n: number })} size="sm" onClick={onRemove} disabled={!canRemove} className="order-1 ml-auto text-faint sm:order-none sm:ml-0" />
    </li>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Pages that start with what was typed (or the most visited, for 包含), and the site's custom events. */
function useStepSuggestions(siteId: string, step: StepDraft): readonly Suggestion[] {
  const prefix = useDebounced(step.kind === "page" && step.pageOp === "is" ? step.value.trim() : "", 200);
  const pages = useActionQuery("suggestValues", { siteId, dimension: "page", range: PREVIEW_RANGE, prefix }, { enabled: step.kind === "page", placeholderData: keepPreviousData });
  const events = useActionQuery("listEventNames", { siteId, range: PREVIEW_RANGE }, { enabled: step.kind === "event" });
  if (step.kind === "page") return (pages.data ?? []).filter((row) => row.name).map((row) => ({ value: row.name, hint: formatNumber(row.events) }));
  if (step.kind === "event") return (events.data ?? []).filter((row) => !row.name.startsWith("$")).map((row) => ({ value: row.name, hint: formatNumber(row.events) }));
  return [];
}

function Preview({ siteId, report, ready, steps, goals }: { readonly siteId: string; readonly report: FunnelSpec; readonly ready: boolean; readonly steps: readonly StepDraft[]; readonly goals: readonly GoalRef[] }) {
  const key = JSON.stringify(report);
  const settled = useDebounced(key, 400);
  const query = useActionQuery("query", { siteId, range: PREVIEW_RANGE, filters: [], report: JSON.parse(settled) as FunnelSpec }, { enabled: ready, placeholderData: keepPreviousData });
  const result = query.data?.kind === "funnel" ? query.data : undefined;
  const current = ready && result && result.total.counts.length === steps.length;
  return (
    <div className="rounded-lg bg-well px-3.5 py-3" aria-live="polite">
      <span className="text-12 text-mute-2">{m("preview")}</span>
      {!ready ? (
        <p className="mt-1.5 text-13 text-mute">{m("previewEmpty")}</p>
      ) : query.error ? (
        <p className="mt-1.5 text-13 text-danger">{errorMessage(query.error)}</p>
      ) : (
        <div className={cx("mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-12 text-mute transition-opacity", (!current || settled !== key || query.isFetching) && "opacity-60")}>
          {steps.map((step, index) => (
            <span key={step.id} className="contents">
              {index > 0 ? <i className="not-italic text-faint">→</i> : null}
              <span className="grid min-w-0">
                <b className="text-15 font-medium text-ink">{current ? formatNumber(result.total.counts[index]) : "–"}</b>
                <span className="max-w-[120px] truncate">{stepLabel(toStepInput(step), goals)}</span>
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
