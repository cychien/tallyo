import { useActionQuery } from "@parlor/client/react";
import { File01Icon, FlashIcon, Target02Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import type { Range } from "../../../analytics/index.js";
import { Select, type SelectOption } from "../../components/ui/select.js";
import { SuggestInput, type Suggestion } from "../../components/ui/suggest-input.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatNumber } from "../../lib/format.js";
import type { GoalRef, PageOp, StepDraft, StepKind } from "./steps.js";

const m = messages({
  "zh-TW": {
    page: "頁面",
    goal: "目標",
    event: "事件",
    urlContains: "網址包含",
    urlIs: "網址是",
    nameIs: "名稱是",
    chooseGoal: "選擇目標",
  },
  "zh-CN": {
    page: "页面",
    goal: "目标",
    event: "事件",
    urlContains: "网址包含",
    urlIs: "网址是",
    nameIs: "名称是",
    chooseGoal: "选择目标",
  },
  en: {
    page: "Page",
    goal: "Goal",
    event: "Event",
    urlContains: "URL contains",
    urlIs: "URL is",
    nameIs: "Name is",
    chooseGoal: "Choose a goal",
  },
});

export const STEP_ICONS = { page: File01Icon, goal: Target02Icon, event: FlashIcon } as const;

export const SUGGESTION_RANGE: Range = { last: "30d" };

const KIND_OPTIONS = (hasGoals: boolean): readonly SelectOption<StepKind>[] => [
  { value: "page", label: m("page"), icon: STEP_ICONS.page },
  { value: "goal", label: m("goal"), icon: STEP_ICONS.goal, disabled: !hasGoals },
  { value: "event", label: m("event"), icon: STEP_ICONS.event },
];

const PAGE_OPS: readonly SelectOption<PageOp>[] = [
  { value: "contains", label: m("urlContains") },
  { value: "is", label: m("urlIs") },
];

const EVENT_OPS: readonly SelectOption<"is">[] = [{ value: "is", label: m("nameIs") }];

/** What each control is called for assistive tech, e.g. 第 2 步的類型. */
export interface StepFieldLabels {
  readonly kind: string;
  readonly goal: string;
  readonly op: string;
  readonly url: string;
  readonly event: string;
}

/**
 * The type, condition and value of one page, goal or event match, as a funnel step and an
 * experiment's metric pick it. `valueClassName` sizes the value slot (the goal picker or the input).
 */
export function StepFields({
  siteId,
  step,
  goals,
  invalid,
  onChange,
  labels,
  valueClassName,
}: {
  readonly siteId: string;
  readonly step: StepDraft;
  readonly goals: readonly GoalRef[];
  readonly invalid: boolean;
  readonly onChange: (patch: Partial<StepDraft>) => void;
  readonly labels: StepFieldLabels;
  readonly valueClassName?: string | undefined;
}) {
  const suggestions = useStepSuggestions(siteId, step);
  return (
    <>
      <Select
        label={labels.kind}
        value={step.kind}
        onChange={(kind) => onChange({ kind, pageOp: kind === "page" ? "contains" : "is", value: "", goalId: kind === "goal" ? (goals[0]?.id ?? null) : null, where: [] })}
        options={KIND_OPTIONS(goals.length > 0)}
        className="w-[100px] shrink-0"
      />
      {step.kind === "goal" ? (
        <Select
          label={labels.goal}
          value={step.goalId}
          onChange={(goalId) => onChange({ goalId })}
          options={goals.map((goal) => ({ value: goal.id, label: goal.name }))}
          placeholder={m("chooseGoal")}
          className={cx(valueClassName, invalid && "shadow-[inset_0_0_0_1px_var(--color-danger)]")}
        />
      ) : (
        <>
          {step.kind === "page" ? (
            <Select label={labels.op} value={step.pageOp} onChange={(pageOp) => onChange({ pageOp })} options={PAGE_OPS} className="w-[104px] shrink-0" />
          ) : (
            <Select label={labels.op} value="is" onChange={() => {}} options={EVENT_OPS} className="w-[104px] shrink-0" />
          )}
          <SuggestInput
            label={step.kind === "page" ? labels.url : labels.event}
            value={step.value}
            onChange={(value) => onChange({ value })}
            suggestions={suggestions}
            filter={step.kind === "event" || step.pageOp === "contains"}
            placeholder={step.kind === "page" ? (step.pageOp === "contains" ? "/products/" : "/checkout") : "order_completed"}
            invalid={invalid}
            className={valueClassName}
          />
        </>
      )}
    </>
  );
}

export function useDebounced<T>(value: T, ms: number): T {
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
  const pages = useActionQuery("suggestValues", { siteId, dimension: "page", range: SUGGESTION_RANGE, prefix }, { enabled: step.kind === "page", placeholderData: keepPreviousData });
  const events = useActionQuery("listEventNames", { siteId, range: SUGGESTION_RANGE }, { enabled: step.kind === "event" });
  if (step.kind === "page") return (pages.data ?? []).filter((row) => row.name).map((row) => ({ value: row.name, hint: formatNumber(row.events) }));
  if (step.kind === "event") return (events.data ?? []).filter((row) => !row.name.startsWith("$")).map((row) => ({ value: row.name, hint: formatNumber(row.events) }));
  return [];
}
