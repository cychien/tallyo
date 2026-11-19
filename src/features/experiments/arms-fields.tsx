import { ChartAverageIcon, Delete02Icon, PlusIcon } from "@hugeicons/core-free-icons";

import { MAX_EXPERIMENT_ARMS } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { IconButton } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/feedback.js";
import { Field, Input } from "../../components/ui/field.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { ConditionList } from "./condition-row.js";
import { type ArmDraft, type ArmsDraft, armLetter, armProblem, comparesEnough, type ConditionDraft, emptyArm, overlappingArms } from "./model.js";

const m = messages({
  "zh-TW": {
    shared: "共同條件",
    optional: "選填",
    arms: "做法",
    armName: "做法 {letter} 的名稱",
    armPlaceholder: "例如 Threads",
    removeArm: "移除做法 {letter}",
    addArm: "新增做法",
    armMissing: "做法 {letter} 需要名稱和至少一個條件",
    overlap: "{pairs} 可能重疊",
    overlapBody: "同一次造訪可能同時符合兩者，這樣的人只會算進排在前面的做法。",
    pair: "{a} 和 {b}",
    baseline: "全站平均",
    baselineHint: "所有符合共同條件的訪客",
    addBaseline: "和全站平均比較",
    removeBaseline: "移除全站平均",
  },
  en: {
    shared: "Shared conditions",
    optional: "Optional",
    arms: "Variants",
    armName: "Variant {letter} name",
    armPlaceholder: "e.g. Threads",
    removeArm: "Remove variant {letter}",
    addArm: "Add variant",
    armMissing: "Variant {letter} needs a name and at least one condition",
    overlap: "{pairs} may overlap",
    overlapBody: "One visit could match both; such a person only counts toward the variant listed first.",
    pair: "{a} and {b}",
    baseline: "Site average",
    baselineHint: "Every visitor matching the shared conditions",
    addBaseline: "Compare with the site average",
    removeBaseline: "Remove the site average",
  },
});

/** The first arm missing a name or a condition, or -1 when every arm is complete. */
export function firstIncompleteArm(arms: readonly ArmDraft[]): number {
  return arms.findIndex((arm) => armProblem(arm) !== null);
}

const ADD_BUTTON =
  "flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-4 text-13 font-medium text-mute outline-none hover:border-mute-2 hover:bg-sunk hover:text-ink focus-visible:shadow-focus";

/** 共同條件 and the 做法 cards, then the site average when compared against, the overlap warning, 新增做法 and 和全站平均比較. */
export function ArmsFields({
  siteId,
  draft,
  onChange,
  submitted,
}: {
  readonly siteId: string;
  readonly draft: ArmsDraft;
  readonly onChange: (draft: ArmsDraft) => void;
  readonly submitted: boolean;
}) {
  const { shared, arms, baseline } = draft;
  const onShared = (next: readonly ConditionDraft[]) => onChange({ ...draft, shared: next });
  const onArms = (next: readonly ArmDraft[]) => onChange({ ...draft, arms: next });
  const removable = comparesEnough({ arms: arms.slice(1), baseline });
  const problems = arms.map(armProblem);
  const incomplete = firstIncompleteArm(arms);
  const overlaps = overlappingArms(arms);
  const overlapping = new Set(overlaps.flat());
  const setArm = (index: number, patch: Partial<ArmDraft>) => onArms(arms.map((arm, i) => (i === index ? { ...arm, ...patch } : arm)));
  return (
    <>
      <Field label={m("shared")} optional={m("optional")}>
        <ConditionList siteId={siteId} conditions={shared} onChange={onShared} />
      </Field>

      <Field label={m("arms")} error={submitted && incomplete >= 0 ? m("armMissing", { letter: armLetter(incomplete) }) : undefined}>
        <div className="grid gap-2">
          {arms.map((arm, index) => {
            const letter = armLetter(index);
            const flagged = overlapping.has(index);
            return (
              <div
                key={arm.id}
                className={cx(
                  "grid grid-cols-[22px_minmax(0,1fr)] gap-x-2 gap-y-1.5 rounded-lg p-2",
                  flagged ? "bg-warn-soft/60 shadow-[inset_0_0_0_1px_var(--color-warn-line)]" : "bg-sunk shadow-[inset_0_0_0_1px_var(--color-line-2)]",
                )}
              >
                <span className={cx("mt-[7px] grid size-[22px] place-items-center rounded-md text-11.5 font-medium", flagged ? "bg-warn-soft text-warn-ink" : "bg-well-2 text-mute")}>{letter}</span>
                <div className="flex items-center gap-1.5">
                  <Input
                    aria-label={m("armName", { letter })}
                    value={arm.label}
                    maxLength={60}
                    onChange={(event) => setArm(index, { label: event.target.value })}
                    placeholder={m("armPlaceholder")}
                    aria-invalid={submitted && problems[index] === "label"}
                    className="flex-1"
                  />
                  <IconButton icon={Delete02Icon} label={m("removeArm", { letter })} size="sm" disabled={!removable} onClick={() => onArms(arms.filter((_, i) => i !== index))} className="text-faint" />
                </div>
                <div className="col-start-2">
                  <ConditionList siteId={siteId} conditions={arm.conditions} onChange={(conditions) => setArm(index, { conditions })} invalid={submitted && problems[index] === "conditions"} />
                </div>
              </div>
            );
          })}
          {baseline ? (
            <div className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg bg-sunk p-2 shadow-[inset_0_0_0_1px_var(--color-line-2)]">
              <span className="grid size-[22px] place-items-center rounded-md bg-well-2 text-mute">
                <Icon icon={ChartAverageIcon} size={13} />
              </span>
              <div className="grid min-w-0 gap-0.5 py-0.5">
                <span className="text-13.5 font-medium text-ink-2">{m("baseline")}</span>
                <span className="truncate text-12 text-mute-2">{m("baselineHint")}</span>
              </div>
              <IconButton
                icon={Delete02Icon}
                label={m("removeBaseline")}
                size="sm"
                disabled={!comparesEnough({ arms, baseline: false })}
                onClick={() => onChange({ ...draft, baseline: false })}
                className="text-faint"
              />
            </div>
          ) : null}
          {overlaps.length > 0 ? (
            <Notice tone="warn" title={m("overlap", { pairs: overlaps.map(([a, b]) => m("pair", { a: armLetter(a), b: armLetter(b) })).join("、") })}>
              {m("overlapBody")}
            </Notice>
          ) : null}
          {arms.length < MAX_EXPERIMENT_ARMS || !baseline ? (
            <div className="flex gap-2">
              {arms.length < MAX_EXPERIMENT_ARMS ? (
                <button type="button" onClick={() => onArms([...arms, emptyArm()])} className={ADD_BUTTON}>
                  <Icon icon={PlusIcon} size={14} />
                  {m("addArm")}
                </button>
              ) : null}
              {baseline ? null : (
                <button type="button" onClick={() => onChange({ ...draft, baseline: true })} className={ADD_BUTTON}>
                  <Icon icon={ChartAverageIcon} size={14} />
                  {m("addBaseline")}
                </button>
              )}
            </div>
          ) : null}
        </div>
      </Field>
    </>
  );
}
