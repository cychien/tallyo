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
  if (issues.some((issue) => issue.path.length === 1)) return "最多 100 筆";
  const rows = [...new Set(issues.map((issue) => Number(issue.path[1])))].sort((a, b) => a - b);
  return rows.map((row) => `第 ${row + 1} 行「${lines[row] ?? ""}」不是${what}`).join("；");
}

export function fieldHasIssue(error: unknown, field: string): boolean {
  return issuesOf(error).some((issue) => issue.path[0] === field);
}
