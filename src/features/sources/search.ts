import * as z from "zod";

import type { LinkSummary } from "../../../actions/links.js";
import { type FilterSearch, filterSearch } from "../report/search.js";

/** What the group comparison ranks by: sources, channels, the short links or their tags, or a UTM field. */
export const RANKED_DIMENSIONS = ["source", "channel", "link", "link_tag", "utm_source", "utm_medium", "campaign", "utm_content", "utm_term"] as const;
export type RankedDimension = (typeof RANKED_DIMENSIONS)[number];

export const MAX_COMPARED = 6;
export const DEFAULT_COMPARED = 3;

export const COMPARE_MODES = ["group", "free"] as const;
export type CompareMode = (typeof COMPARE_MODES)[number];

/** One line of the free comparison: visits matching every filter, under an optional name. */
export const compareGroupSchema = z.object({
  name: z.string().trim().max(80).optional(),
  filters: z.array(filterSearch).min(1).max(8),
});
export type CompareGroup = z.output<typeof compareGroupSchema>;

/**
 * The sources page's own state in the URL, beside the range, filters and attribution every site
 * page shares, so a comparison can be linked or opened from 短連結 and UTM 產生器 already set up.
 * `pick` left out means the ranking's top values; an empty one means none.
 */
export const sourcesSearchSchema = z.object({
  mode: z.enum(COMPARE_MODES).optional().catch(undefined),
  by: z.enum(RANKED_DIMENSIONS).optional().catch(undefined),
  pick: z.array(z.string()).max(MAX_COMPARED).optional().catch(undefined),
  groups: z.array(compareGroupSchema).max(MAX_COMPARED).optional().catch(undefined),
  baseline: z.boolean().optional().catch(undefined),
});
export type SourcesSearch = z.output<typeof sourcesSearchSchema>;

/** A ranked value as a group of the free comparison. */
export function groupOfValue(dimension: RankedDimension, value: string): CompareGroup {
  return { filters: [{ dimension, op: "is", values: [value] }] };
}

function filterKey(filter: FilterSearch): string {
  return JSON.stringify([filter.dimension, filter.op, [...filter.values].sort()]);
}

/** Two groups are the same when they match the same visits, whatever their names. */
export function sameGroup(a: CompareGroup, b: CompareGroup): boolean {
  const keys = (group: CompareGroup) => group.filters.map(filterKey).sort().join("|");
  return keys(a) === keys(b);
}

/** `groups` with `added` appended, leaving out any already there, at most `MAX_COMPARED`. */
export function withGroups(groups: readonly CompareGroup[], added: readonly CompareGroup[]): CompareGroup[] {
  const merged: CompareGroup[] = [];
  for (const group of [...groups, ...added]) if (!merged.some((kept) => sameGroup(kept, group))) merged.push(group);
  return merged.slice(0, MAX_COMPARED);
}

/** The groups the free comparison opens with: what was checked in the group comparison first, then what it held before. */
export function carriedGroups(dimension: RankedDimension, picked: readonly string[], groups: readonly CompareGroup[]): CompareGroup[] {
  return withGroups(
    picked.map((value) => groupOfValue(dimension, value)),
    groups,
  );
}

/** The visits a group draws: the page's filters with its own dimensions replaced by the group's. */
export function groupFilters(filters: readonly FilterSearch[], group: CompareGroup): FilterSearch[] {
  const own = new Set(group.filters.map((filter) => JSON.stringify(filter.dimension)));
  return [...filters.filter((filter) => !own.has(JSON.stringify(filter.dimension))), ...group.filters];
}

/** The page's filters without any on `dimension`, so every value of it can be ranked. */
export function withoutDimension(filters: readonly FilterSearch[], dimension: RankedDimension): FilterSearch[] {
  return filters.filter((filter) => filter.dimension !== dimension);
}

type LinkUtm = LinkSummary["utm"];

/** The UTM fields in the order that best names a saved URL, each with the dimension it is ranked by. */
const UTM_DIMENSIONS = [
  ["campaign", "campaign"],
  ["source", "utm_source"],
  ["medium", "utm_medium"],
  ["content", "utm_content"],
  ["term", "utm_term"],
] as const satisfies readonly (readonly [keyof LinkUtm, RankedDimension])[];

/** Where a saved UTM URL opens in 來源分析: grouped by its most telling field, that value checked. */
export function utmComparison(utm: LinkUtm): { readonly mode: "group"; readonly by: RankedDimension; readonly pick: string[] } | null {
  for (const [field, dimension] of UTM_DIMENSIONS) {
    const value = utm[field];
    if (value) return { mode: "group", by: dimension, pick: [value] };
  }
  return null;
}
