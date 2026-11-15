/**
 * A site's page rules: which pageviews count. `*` matches any run of characters and nothing else is
 * special, as in a goal's path (analytics/matcher.ts). An excluded path never counts; when there is
 * a tracked list, only its paths count. Only pageviews are filtered: a custom event or revenue on
 * an excluded page still counts.
 */
export interface PageRules {
  readonly trackedPaths?: readonly string[] | undefined;
  readonly excludedPaths?: readonly string[] | undefined;
}

export function pathPatternMatches(pattern: string, path: string): boolean {
  const parts = pattern.split("*");
  if (parts.length === 1) return pattern === path;
  const [head = "", ...rest] = parts;
  const tail = rest.pop() ?? "";
  if (!path.startsWith(head) || path.length < head.length + tail.length || !path.endsWith(tail)) return false;
  let at = head.length;
  const end = path.length - tail.length;
  for (const middle of rest) {
    const found = path.indexOf(middle, at);
    if (found === -1 || found + middle.length > end) return false;
    at = found + middle.length;
  }
  return true;
}

export function pageviewCounts(rules: PageRules, path: string): boolean {
  if (rules.excludedPaths?.some((pattern) => pathPatternMatches(pattern, path))) return false;
  const tracked = rules.trackedPaths ?? [];
  return tracked.length === 0 || tracked.some((pattern) => pathPatternMatches(pattern, path));
}
