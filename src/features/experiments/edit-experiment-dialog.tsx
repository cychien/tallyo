import { useActionMutation } from "@parlor/client/react";
import { Target02Icon } from "@hugeicons/core-free-icons";
import { useId, useState } from "react";

import type { ExperimentSummary } from "../../../actions/experiments.js";
import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { Dialog } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { type GoalRef, stepLabel } from "../funnels/steps.js";
import { ArmsFields, firstIncompleteArm } from "./arms-fields.js";
import { type ArmsDraft, fromArms, fromFilters, toArms } from "./model.js";

const m = messages({
  "zh-TW": { title: "編輯實驗", goal: "目標", goalMissing: "請寫下這個實驗要推高什麼", count: "算次數", rate: "算比例", cancel: "取消", save: "儲存" },
  en: { title: "Edit experiment", goal: "Goal", goalMissing: "Write what this experiment should push up", count: "counted", rate: "as a rate", cancel: "Cancel", save: "Save" },
});

/**
 * Rewords an experiment's goal and changes its shared conditions and variants, recounted from its
 * start; its tracked metric and measure stay, shown for reference. The form starts from the experiment when it mounts: give it a new `key` for each opening.
 */
export function EditExperimentDialog({
  open,
  onOpenChange,
  siteId,
  experiment,
  goals,
  onSaved,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly siteId: string;
  readonly experiment: ExperimentSummary;
  readonly goals: readonly GoalRef[];
  readonly onSaved: () => void;
}) {
  const [goal, setGoal] = useState(experiment.goal);
  const [draft, setDraft] = useState<ArmsDraft>(() => ({
    shared: fromFilters(experiment.spec.shared ?? []),
    arms: fromArms(experiment.spec.arms),
    baseline: experiment.spec.baseline ?? false,
  }));
  const [submitted, setSubmitted] = useState(false);
  const update = useActionMutation("updateExperiment");
  const goalId = useId();
  const goalMissing = !goal.trim();

  const submit = () => {
    setSubmitted(true);
    if (goalMissing || firstIncompleteArm(draft.arms) >= 0) return;
    update.mutate({ siteId, experimentId: experiment.id, goal: goal.trim(), ...toArms(draft) }, { onSuccess: onSaved });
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
          <Button variant="primary" onClick={submit} loading={update.isPending}>
            {m("save")}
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
          <div className="grid gap-1.5">
            <Input id={goalId} value={goal} maxLength={120} onChange={(event) => setGoal(event.target.value)} aria-invalid={submitted && goalMissing} />
            <p className="flex min-w-0 items-center gap-1.5 text-12 text-mute-2">
              <Icon icon={Target02Icon} size={13} className="shrink-0 text-faint" />
              <span className="truncate">{stepLabel(experiment.spec.metric, goals)}</span>
              <span className="text-faint">·</span>
              <span className="shrink-0">{m(experiment.spec.measure)}</span>
            </p>
          </div>
        </Field>
        <ArmsFields siteId={siteId} draft={draft} onChange={setDraft} submitted={submitted} />
        <FormError error={update.error} />
      </form>
    </Dialog>
  );
}
