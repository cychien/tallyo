import { isLinkDimension, type LinkDimensionName, type Operator } from "./catalog.js";
import type { DimensionRef, ReportDefinition } from "./model.js";

/**
 * The tracking links of a site as reports read them (D: link owner and tags are looked up, not
 * stored on events). Events carry only the link's id (`session_entry_link`); a link's owner and
 * tags come from here at query time, so a renamed owner or a retagged link regroups its history.
 */
export interface LinkCatalog {
  readonly links: readonly CatalogLink[];
}

export interface CatalogLink {
  readonly id: string;
  readonly name: string;
  /** '' for a link without an owner. */
  readonly ownerId: string;
  readonly ownerName: string;
  readonly tags: readonly string[];
}

export const EMPTY_LINK_CATALOG: LinkCatalog = { links: [] };

/** How a ranking or breakdown turns a session's link id into the value it groups by. */
export type LinkLookup =
  | { readonly kind: "owner"; readonly links: readonly string[]; readonly owners: readonly string[] }
  /** Parallel arrays, one pair per (link, tag): a link with three tags appears three times. */
  | { readonly kind: "tags"; readonly links: readonly string[]; readonly tags: readonly string[] };

/** Whether a definition names a link dimension, so the engine loads the site's links for it. */
export function referencesLinks(definition: ReportDefinition): boolean {
  const report = definition.report;
  const refs: DimensionRef[] = [
    ...definition.filters.map((filter) => filter.dimension),
    ...(report.kind === "ranking" ? [report.dimension] : []),
    ...(report.kind === "funnel" && report.breakdown ? [report.breakdown] : []),
  ];
  return refs.some((ref) => typeof ref === "string" && isLinkDimension(ref));
}

export function lookupOf(dimension: "link_owner" | "link_tag", catalog: LinkCatalog): LinkLookup {
  const links = [...catalog.links].sort((a, b) => a.id.localeCompare(b.id));
  if (dimension === "link_owner") {
    const owned = links.filter((link) => link.ownerId !== "");
    return { kind: "owner", links: owned.map((link) => link.id), owners: owned.map((link) => link.ownerId) };
  }
  const pairs = links.flatMap((link) => [...link.tags].sort().map((tag) => [link.id, tag] as const));
  return { kind: "tags", links: pairs.map(([id]) => id), tags: pairs.map(([, tag]) => tag) };
}

/**
 * A filter clause on a link dimension as a clause on the session's link id, exact because the owner
 * and tags are functions of the link: `is` keeps the sessions whose link has a matching value, `is_not`
 * drops them. A session without a link has the empty value ('' as owner, as its only tag, as its link),
 * and so does a link without an owner or tags. `is`/`is_not` compare ids (a link's, an owner's) and tag
 * names; `contains` and `regex` compare what a person reads: the link's name, the owner's name, the tag.
 */
export function linkClause(
  dimension: LinkDimensionName,
  clause: { readonly op: Operator; readonly values: readonly string[] },
  catalog: LinkCatalog,
): { readonly op: "is" | "is_not"; readonly values: readonly string[] } {
  if (dimension === "link" && (clause.op === "is" || clause.op === "is_not")) return { op: clause.op, values: clause.values };
  const matches = matcherOf(clause);
  const comparedOf = (link: CatalogLink): readonly string[] => {
    const exact = clause.op === "is" || clause.op === "is_not";
    switch (dimension) {
      case "link":
        return [link.name];
      case "link_owner":
        return [exact ? link.ownerId : link.ownerName];
      case "link_tag":
        return link.tags.length > 0 ? link.tags : [""];
    }
  };
  const ids = catalog.links.filter((link) => comparedOf(link).some(matches)).map((link) => link.id);
  const withNone = matches("") ? [...ids, ""] : ids;
  const values = [...new Set(withNone)].sort();
  return { op: clause.op === "is_not" ? "is_not" : "is", values };
}

function matcherOf(clause: { readonly op: Operator; readonly values: readonly string[] }): (value: string) => boolean {
  switch (clause.op) {
    case "is":
    case "is_not":
      return (value) => clause.values.includes(value);
    case "contains": {
      const needles = clause.values.map((needle) => needle.toLowerCase());
      return (value) => needles.some((needle) => value.toLowerCase().includes(needle));
    }
    case "regex": {
      const patterns = clause.values.flatMap((pattern) => {
        try {
          return [new RegExp(pattern)];
        } catch {
          return [];
        }
      });
      return (value) => patterns.some((pattern) => pattern.test(value));
    }
  }
}
