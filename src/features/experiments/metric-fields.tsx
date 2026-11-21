import type { ExperimentMeasure } from "../../../analytics/index.js";
import { Segmented } from "../../components/ui/choice.js";
import { Field } from "../../components/ui/field.js";
import { messages } from "../../i18n/index.js";
import { StepFields } from "../funnels/step-fields.js";
import { type GoalRef, type StepDraft, stepProblem } from "../funnels/steps.js";

const m = messages({
  "zh-TW": {
    metric: "鎖定目標",
    metricKind: "鎖定目標的類型",
    metricGoal: "鎖定的目標",
    metricOp: "鎖定目標的條件",
    metricUrl: "鎖定目標的網址",
    metricEvent: "鎖定目標的事件名稱",
    metricMissing: "請選擇要鎖定的目標",
    metricInvalid: "事件名稱不正確：只能用英數字、底線、句點、冒號、斜線、連字號和空格",
    measure: "怎麼算",
    count: "次數",
    rate: "比例",
  },
  en: {
    metric: "Tracked goal",
    metricKind: "Tracked goal type",
    metricGoal: "Tracked goal",
    metricOp: "Tracked goal condition",
    metricUrl: "Tracked goal URL",
    metricEvent: "Tracked goal event name",
    metricMissing: "Choose what to track",
    metricInvalid: "Event names use only letters, digits, underscores, periods, colons, slashes, hyphens and spaces",
    measure: "Measure",
    count: "Count",
    rate: "Rate",
  },
});

/** 鎖定目標 (a page, goal or event, picked like a funnel step) beside 怎麼算 (次數 or 比例). */
export function MetricFields({
  siteId,
  goals,
  metric,
  onMetric,
  measure,
  onMeasure,
  submitted,
}: {
  readonly siteId: string;
  readonly goals: readonly GoalRef[];
  readonly metric: StepDraft;
  readonly onMetric: (metric: StepDraft) => void;
  readonly measure: ExperimentMeasure;
  readonly onMeasure: (measure: ExperimentMeasure) => void;
  readonly submitted: boolean;
}) {
  const problem = stepProblem(metric, goals);
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Field label={m("metric")} className="min-w-[300px] flex-1" error={submitted && problem ? (problem === "invalid" ? m("metricInvalid") : m("metricMissing")) : undefined}>
        <div className="flex min-w-0 items-center gap-2">
          <StepFields
            siteId={siteId}
            step={metric}
            goals={goals}
            invalid={submitted && problem !== null}
            onChange={(patch) => onMetric({ ...metric, ...patch })}
            labels={{ kind: m("metricKind"), goal: m("metricGoal"), op: m("metricOp"), url: m("metricUrl"), event: m("metricEvent") }}
            valueClassName="w-0 flex-1"
          />
        </div>
      </Field>
      <Field label={m("measure")}>
        <Segmented
          label={m("measure")}
          value={measure}
          onChange={onMeasure}
          options={[
            { value: "count", label: m("count") },
            { value: "rate", label: m("rate") },
          ]}
          className="h-9 [&>*]:h-8"
        />
      </Field>
    </div>
  );
}
