import { chinese, messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": { tooMany: "最多 100 筆", line: "第 {n} 行「{text}」不是{what}" },
  "zh-CN": { tooMany: "最多 100 条", line: "第 {n} 行“{text}”不是{what}" },
  en: { tooMany: "Up to 100 entries", line: "Line {n} (“{text}”) isn't {what}" },
});

interface Issue {
  readonly path: readonly PropertyKey[];
  readonly code: string;
}

/** The validation issues an action refused its input with; empty for any other failure. */
export function issuesOf(error: unknown): readonly Issue[] {
  const issues = (error as { readonly issues?: unknown } | null)?.issues;
  return Array.isArray(issues) ? (issues as Issue[]) : [];
}

/**
 * The lines of a one-per-line list the action refused, as a field message ("第 2 行「x」..."),
 * or undefined when that field passed.
 */
export function listFieldError(error: unknown, field: string, lines: readonly string[], what: string): string | undefined {
  const issues = issuesOf(error).filter((issue) => issue.path[0] === field);
  if (issues.length === 0) return undefined;
  if (issues.some((issue) => issue.path.length === 1)) return m("tooMany");
  const rows = [...new Set(issues.map((issue) => Number(issue.path[1])))].sort((a, b) => a - b);
  return rows.map((row) => m("line", { n: row + 1, text: lines[row] ?? "", what })).join(chinese ? "；" : "; ");
}

export function fieldHasIssue(error: unknown, field: string): boolean {
  return issuesOf(error).some((issue) => issue.path[0] === field);
}
