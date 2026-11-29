import type { Condition, ReportDefinitionInput } from "../../../analytics/index.js";
import { EVENT_NAME, PAGEVIEW_EVENT } from "../../../ingest/vocabulary.js";
import type { GoalId } from "../../../tenancy/index.js";
import { messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": { deletedGoal: "已刪除的目標", anyPageview: "任一頁面瀏覽", urlContains: "網址包含 {value}", home: "瀏覽首頁", flow: "{name}流程", browsing: "瀏覽流程" },
  "zh-CN": { deletedGoal: "已删除的目标", anyPageview: "任一页面浏览", urlContains: "网址包含 {value}", home: "浏览首页", flow: "{name}流程", browsing: "浏览流程" },
  en: { deletedGoal: "Deleted goal", anyPageview: "Any pageview", urlContains: "URL contains {value}", home: "View home page", flow: "{name} flow", browsing: "Browsing flow" },
});

export type FunnelSpec = Extract<ReportDefinitionInput["report"], { kind: "funnel" }>;
export type FunnelStepInput = FunnelSpec["steps"][number];

export interface SavedFunnel {
  readonly id: string;
  readonly name: string;
  readonly definition: ReportDefinitionInput & { readonly report: FunnelSpec };
}

/** A funnel the funnels page defines, not a report saved from one with its own range and filters. */
export function isFunnel<R extends { readonly definition: ReportDefinitionInput; readonly funnelId: string | null }>(report: R): report is R & { readonly definition: ReportDefinitionInput & { readonly report: FunnelSpec } } {
  return report.definition.report.kind === "funnel" && report.funnelId === null;
}

export const MIN_STEPS = 2;
export const MAX_STEPS = 8;
export const WINDOW_DAYS = [1, 7, 14, 30, 60, 90] as const;
export const DEFAULT_WINDOW_DAYS = 30;

export type StepKind = "page" | "goal" | "event";
export type PageOp = "contains" | "is";

/** One row of the funnel editor. `where` carries conditions the editor cannot show, untouched. */
export interface StepDraft {
  readonly id: string;
  readonly kind: StepKind;
  readonly pageOp: PageOp;
  readonly value: string;
  readonly goalId: string | null;
  readonly label: string;
  readonly where: readonly Condition[];
}

export interface GoalRef {
  readonly id: string;
  readonly name: string;
}

let nextId = 0;
const draftId = () => `step-${++nextId}`;

export function emptyStep(kind: StepKind = "page"): StepDraft {
  return { id: draftId(), kind, pageOp: kind === "page" ? "contains" : "is", value: "", goalId: null, label: "", where: [] };
}

/**
 * 網址包含 matches the text anywhere in the path. Patterns must start with "/", and every path
 * does, so a leading "/" in the text is dropped to let it match at the start too. Text that
 * already holds `*` is a pattern of its own and passes through.
 */
export function pathPattern(op: PageOp, value: string): string {
  const text = value.trim();
  if (op === "is") return text.startsWith("/") ? text : `/${text}`;
  if (text.includes("*")) return text.startsWith("/") ? text : `/${text}`;
  return `/*${text.replace(/^\/+/, "")}*`;
}

function fromPathPattern(path: string): { readonly pageOp: PageOp; readonly value: string } {
  if (!path.includes("*")) return { pageOp: "is", value: path };
  const contains = /^\/\*([^*]*)\*$/.exec(path);
  if (contains) return { pageOp: "contains", value: `/${contains[1]}` };
  return { pageOp: "contains", value: path };
}

export function fromStepInput(step: FunnelStepInput): StepDraft {
  if ("goal" in step) return { ...emptyStep("goal"), goalId: step.goal };
  const label = step.label ?? "";
  const where = step.match.where ?? [];
  if (step.match.kind === "event") return { ...emptyStep("event"), value: step.match.event, label, where };
  return { ...emptyStep("page"), ...fromPathPattern(step.match.path), label, where };
}

export function toStepInput(draft: StepDraft): FunnelStepInput {
  const label = draft.label.trim();
  const named = label ? { label } : {};
  if (draft.kind === "goal") return { goal: draft.goalId as GoalId };
  if (draft.kind === "event") return { match: { kind: "event", event: draft.value.trim(), where: [...draft.where] }, ...named };
  return { match: { kind: "pageview", path: pathPattern(draft.pageOp, draft.value), where: [...draft.where] }, ...named };
}

export type StepProblem = "missing" | "invalid";

export function stepProblem(draft: StepDraft, goals: readonly GoalRef[]): StepProblem | null {
  if (draft.kind === "goal") return draft.goalId && goals.some((goal) => goal.id === draft.goalId) ? null : "missing";
  const value = draft.value.trim();
  if (!value) return "missing";
  if (draft.kind === "event") return value === PAGEVIEW_EVENT || EVENT_NAME.test(value) ? null : "invalid";
  return pathPattern(draft.pageOp, value).length > 500 ? "invalid" : null;
}

export function kindOf(step: FunnelStepInput): StepKind {
  if ("goal" in step) return "goal";
  return step.match.kind === "event" ? "event" : "page";
}

/** What a step reads as on the page: its own name, its goal's, or what it matches. */
export function stepLabel(step: FunnelStepInput, goals: readonly GoalRef[], fallback?: string): string {
  if ("goal" in step) return goals.find((goal) => goal.id === step.goal)?.name ?? fallback ?? m("deletedGoal");
  if (step.label) return step.label;
  if (step.match.kind === "event") return step.match.event === PAGEVIEW_EVENT ? m("anyPageview") : step.match.event;
  const { pageOp, value } = fromPathPattern(step.match.path);
  return pageOp === "contains" && !value.includes("*") ? m("urlContains", { value }) : value;
}

/**
 * The editor's starting point on a site without funnels: its most visited page, then its goals
 * in the order they were made, so the first funnel already says something about the site.
 */
export function exampleFunnel(goals: readonly GoalRef[], topPages: readonly string[]): { readonly name: string; readonly steps: readonly StepDraft[] } {
  const entry = topPages[0] ?? "/";
  const steps: StepDraft[] = [{ ...emptyStep("page"), pageOp: "is", value: entry, label: entry === "/" ? m("home") : "" }];
  for (const goal of goals.slice(-3)) steps.push({ ...emptyStep("goal"), goalId: goal.id });
  for (const page of topPages.slice(1)) {
    if (steps.length >= MIN_STEPS) break;
    steps.push({ ...emptyStep("page"), pageOp: "is", value: page });
  }
  if (steps.length < MIN_STEPS) steps.push(emptyStep("page"));
  const last = goals.at(-1);
  return { name: last ? m("flow", { name: last.name }) : m("browsing"), steps };
}
