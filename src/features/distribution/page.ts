import type { DimensionName, TrendResult } from "../../../analytics/index.js";
import type { GoalSummary } from "../../../actions/goals.js";
import type { Computed } from "../report/queries.js";
import type { FilterSearch, ReportSearch } from "../report/search.js";

/** What every distribution card reads from the page: the shared report state and the totals shares divide by. */
export interface DistributionPage {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly goals: readonly GoalSummary[];
  readonly totals: (TrendResult & Computed) | undefined;
  readonly filterBy: (dimension: DimensionName, value: string) => void;
}

/**
 * Clicking a value narrows the page to it, as in Plausible: an `is` filter on that dimension
 * takes the value in place of what it held, any other filter stays.
 */
export function withValueFilter(filters: readonly FilterSearch[], dimension: DimensionName, value: string): FilterSearch[] {
  const index = filters.findIndex((filter) => filter.dimension === dimension && filter.op === "is");
  const next: FilterSearch = { dimension, op: "is", values: [value] };
  if (index === -1) return [...filters, next];
  return filters.map((filter, at) => (at === index ? next : filter));
}
