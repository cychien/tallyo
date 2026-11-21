import type { DimensionName, ExperimentInterval, ExperimentMeasure, ExperimentSpecInput, Filter, Operator } from "../../../analytics/index.js";
import { formatNumber, formatPercent } from "../../lib/format.js";
import { intervalOf, type RangeValue } from "../report/search.js";

export interface ConditionDraft {
  readonly id: string;
  readonly dimension: DimensionName;
  readonly op: Operator;
  readonly value: string;
  /** The saved filter this draft came from, kept whole until edited: it may hold several values or an event property the form cannot show. */
  readonly saved?: Filter;
}

export interface ArmDraft {
  readonly id: string;
  readonly label: string;
  readonly conditions: readonly ConditionDraft[];
}

let nextId = 0;
const draftId = (kind: string) => `${kind}-${++nextId}`;

export function emptyCondition(dimension: DimensionName = "referrer"): ConditionDraft {
  return { id: draftId("condition"), dimension, op: "is", value: "" };
}

export function emptyArm(): ArmDraft {
  return { id: draftId("arm"), label: "", conditions: [emptyCondition()] };
}

/** The conditions that are filled in, as filters. */
export function toFilters(conditions: readonly ConditionDraft[]): Filter[] {
  return conditions.flatMap((condition) => {
    if (condition.saved) return [condition.saved];
    const value = condition.value.trim();
    return value ? [{ dimension: condition.dimension, op: condition.op, values: [value] }] : [];
  });
}

export function fromFilters(filters: readonly Filter[]): ConditionDraft[] {
  return filters.map((filter) => ({
    id: draftId("condition"),
    dimension: typeof filter.dimension === "string" ? filter.dimension : "event",
    op: filter.op,
    value: filter.values[0] ?? "",
    saved: filter,
  }));
}

export function fromArms(arms: ExperimentSpecInput["arms"]): ArmDraft[] {
  return arms.map((arm) => ({ id: draftId("arm"), label: arm.label, conditions: fromFilters(arm.filters) }));
}

export type ArmProblem = "label" | "conditions";

export function armProblem(arm: ArmDraft): ArmProblem | null {
  if (!arm.label.trim()) return "label";
  return toFilters(arm.conditions).length === 0 ? "conditions" : null;
}

/**
 * Pairs of arms one visit might match both of. Two arms cannot overlap only when, on some
 * dimension, each has an `is` condition and their values share nothing: a visit has one value
 * there. Anything else (other dimensions, `contains`, `is_not`, regex) may overlap.
 */
export function overlappingArms(arms: readonly ArmDraft[]): readonly (readonly [number, number])[] {
  const pairs: [number, number][] = [];
  const filters = arms.map((arm) => toFilters(arm.conditions));
  for (let a = 0; a < arms.length; a++) {
    for (let b = a + 1; b < arms.length; b++) {
      if (filters[a]!.length === 0 || filters[b]!.length === 0) continue;
      if (!exclusive(filters[a]!, filters[b]!)) pairs.push([a, b]);
    }
  }
  return pairs;
}

function exclusive(a: readonly Filter[], b: readonly Filter[]): boolean {
  return a.some((left) =>
    b.some(
      (right) =>
        left.op === "is" &&
        right.op === "is" &&
        JSON.stringify(left.dimension) === JSON.stringify(right.dimension) &&
        !left.values.some((value) => right.values.includes(value)),
    ),
  );
}

/** An arm's letter: A, B, C... */
export function armLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/** The trend's bucket for a range, as every report picks it: hours for a day, weeks for a year. */
export function experimentInterval(range: RangeValue): ExperimentInterval {
  const interval = intervalOf({ range });
  return interval === "minute" ? "hour" : interval;
}

export function formatValue(measure: ExperimentMeasure, value: number | null): string {
  return measure === "rate" ? formatPercent(value) : formatNumber(value);
}

export interface ArmsDraft {
  readonly shared: readonly ConditionDraft[];
  readonly arms: readonly ArmDraft[];
  /** Also compare against the site average. */
  readonly baseline: boolean;
}

/** The draft's shared conditions, arms and baseline, as `updateExperiment` takes them. */
export function toArms(draft: ArmsDraft): Pick<ExperimentSpecInput, "shared" | "arms" | "baseline"> {
  return {
    shared: toFilters(draft.shared),
    arms: draft.arms.map((arm) => ({ label: arm.label.trim(), filters: toFilters(arm.conditions) })),
    baseline: draft.baseline,
  };
}

/** Whether a draft still compares at least two things: two arms, or one arm and the site average. */
export function comparesEnough(draft: Pick<ArmsDraft, "arms" | "baseline">): boolean {
  return draft.arms.length + (draft.baseline ? 1 : 0) >= 2;
}

/** The draft as the spec `createExperiment` takes. */
export function toSpec(draft: ArmsDraft & { readonly metric: ExperimentSpecInput["metric"]; readonly measure: ExperimentMeasure }): ExperimentSpecInput {
  return { metric: draft.metric, measure: draft.measure, ...toArms(draft) };
}
