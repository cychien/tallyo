import { useActionMutation } from "@parlor/client/react";
import { useId, useState } from "react";

import type { ExperimentMeasure } from "../../../analytics/index.js";
import { Button } from "../../components/ui/button.js";
import { Segmented } from "../../components/ui/choice.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { Dialog } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { emptyStep, type GoalRef, type StepDraft, stepProblem, toStepInput } from "../funnels/steps.js";
import { ArmsFields, firstIncompleteArm } from "./arms-fields.js";
import { MetricFields } from "./metric-fields.js";
import { type ArmsDraft, emptyArm, toSpec } from "./model.js";

const m = messages({
  "zh-TW": {
    title: "新增實驗",
    goal: "目標",
    goalPlaceholder: "例如 提高電子報讀者進入產品示範頁的比例",
    goalMissing: "請寫下這個實驗要推高什麼",
    start: "開始",
    now: "現在開始",
    later: "存成計畫",
    cancel: "取消",
    create: "建立實驗",
  },
  en: {
    title: "New experiment",
    goal: "Goal",
    goalPlaceholder: "e.g. Get more newsletter readers to the product demo",
    goalMissing: "Write what this experiment should push up",
    start: "Start",
    now: "Start now",
    later: "Save as a plan",
    cancel: "Cancel",
    create: "Create experiment",
  },
});

/**
 * 新增實驗: the goal in a sentence, the metric it tracks (a page, goal or event, like a funnel step)
 * counted or as a rate, two or more variants each defined by conditions, and when it starts.
 * The form starts empty when it mounts: give it a new `key` for each opening.
 */
export function ExperimentDialog({
  open,
  onOpenChange,
  siteId,
  goals,
  onCreated,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly siteId: string;
  readonly goals: readonly GoalRef[];
  readonly onCreated: (started: boolean) => void;
}) {
  const [goal, setGoal] = useState("");
  const [metric, setMetric] = useState<StepDraft>(() => (goals.length > 0 ? { ...emptyStep("goal"), goalId: goals[0]!.id } : emptyStep("page")));
  const [measure, setMeasure] = useState<ExperimentMeasure>("rate");
  const [draft, setDraft] = useState<ArmsDraft>(() => ({ shared: [], arms: [emptyArm(), emptyArm()], baseline: false }));
  const [start, setStart] = useState<"now" | "later">("now");
  const [submitted, setSubmitted] = useState(false);
  const create = useActionMutation("createExperiment");
  const goalId = useId();

  const goalMissing = !goal.trim();

  const submit = () => {
    setSubmitted(true);
    if (goalMissing || stepProblem(metric, goals) || firstIncompleteArm(draft.arms) >= 0) return;
    create.mutate(
      {
        siteId,
        goal: goal.trim(),
        spec: toSpec({ ...draft, metric: toStepInput(metric), measure }),
        start,
      },
      { onSuccess: () => onCreated(start === "now") },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={m("title")}
      width={720}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {m("cancel")}
          </Button>
          <Button variant="primary" onClick={submit} loading={create.isPending}>
            {m("create")}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field label={m("goal")} htmlFor={goalId} error={submitted && goalMissing ? m("goalMissing") : undefined}>
          <Input id={goalId} autoFocus value={goal} maxLength={120} onChange={(event) => setGoal(event.target.value)} placeholder={m("goalPlaceholder")} aria-invalid={submitted && goalMissing} />
        </Field>

        <MetricFields siteId={siteId} goals={goals} metric={metric} onMetric={setMetric} measure={measure} onMeasure={setMeasure} submitted={submitted} />

        <ArmsFields siteId={siteId} draft={draft} onChange={setDraft} submitted={submitted} />

        <Field label={m("start")}>
          <Segmented
            label={m("start")}
            value={start}
            onChange={setStart}
            options={[
              { value: "now", label: m("now") },
              { value: "later", label: m("later") },
            ]}
          />
        </Field>
        <FormError error={create.error} />
      </form>
    </Dialog>
  );
}
