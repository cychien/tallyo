import { PAGEVIEW_EVENT } from "../../ingest/index.js";
import { type Operator, QUALIFIER_SEPARATOR } from "../catalog.js";
import type { Matcher } from "../matcher.js";
import type { FilterGroup, ResolvedDimension } from "../resolve.js";
import { column, hasProperty, join, p, property, raw, type Sql, sql } from "./sql.js";

/**
 * The one meaning of each operator, used by filters, goal conditions and funnel steps (A10):
 * `is` -> `expr IN values`; `is_not` -> `expr NOT IN values`; `contains` -> case-insensitive
 * substring of any value; `regex` -> RE2 `match` against any value.
 */
export function predicate(expr: Sql, op: Operator, values: readonly string[]): Sql {
  switch (op) {
    case "is":
      return sql`${expr} IN ${p.strings(values)}`;
    case "is_not":
      return sql`${expr} NOT IN ${p.strings(values)}`;
    case "contains":
      return sql`multiSearchAnyCaseInsensitiveUTF8(${expr}, ${p.strings(values)})`;
    case "regex":
      return sql`arrayExists(pattern -> match(${expr}, pattern), ${p.strings(values)})`;
  }
}

/** The value expression of a dimension on an events row, as text. */
export function dimensionExpr(dimension: ResolvedDimension, alias = "e"): Sql {
  if (dimension.kind === "property") return property(dimension.property, alias);
  const spec = dimension.spec;
  if ("qualifier" in spec) return qualifiedValue(sql`toString(${column(spec.qualifier.column, alias)})`, sql`toString(${column(spec.label.column, alias)})`);
  return sql`toString(${column(spec.column, alias)})`;
}

/**
 * The value a ranking or breakdown groups a row under, from the value it credits: a link owner or tag
 * ranking credits the link and groups by its owner, or by each of its tags (`arrayJoin`, so a row
 * counts once under every tag; '' when the link has none or there is no link).
 */
export function groupedValue(dimension: ResolvedDimension, credited: Sql): Sql {
  if (dimension.kind !== "builtin" || !dimension.lookup) return credited;
  const lookup = dimension.lookup;
  if (lookup.kind === "owner") return sql`transform(${credited}, ${p.strings(lookup.links)}, ${p.strings(lookup.owners)}, '')`;
  const links = p.strings(lookup.links);
  return sql`arrayJoin(arrayConcat(arrayFilter((tag_, link_) -> link_ = ${credited}, ${p.strings(lookup.tags)}, ${links}), if(has(${links}, ${credited}), [], [''])))`;
}

/** `<qualifier> · <label>`, or the label alone when the qualifier is empty (a qualified dimension's value). */
export function qualifiedValue(qualifier: Sql, label: Sql): Sql {
  return sql`if(${qualifier} = '', ${label}, concat(${qualifier}, ${p.string(QUALIFIER_SEPARATOR)}, ${label}))`;
}

/**
 * Whether an events row carries the dimension when counting visits and selecting sessions: a page
 * is a pageview's path, a property must be present; every other dimension is on every row.
 */
export function carries(dimension: ResolvedDimension, alias = "e"): Sql | undefined {
  if (dimension.kind === "property") return hasProperty(dimension.property, alias);
  const only = "onlyEvent" in dimension.spec ? dimension.spec.onlyEvent : undefined;
  return only === undefined ? undefined : sql`${column("event", alias)} = ${p.string(only)}`;
}

/** OR of a group's clauses on an expression (a row's column, or an attributed value). */
export function groupPredicate(group: FilterGroup, expr: Sql): Sql {
  return sql`(${join(
    group.clauses.map((clause) => predicate(expr, clause.op, clause.values)),
    " OR ",
  )})`;
}

/**
 * A goal or funnel step as a boolean expression on an events row. Pageview paths compile the
 * `*` glob to LIKE with `%`, `_` and `\` escaped; conditions require the property and go through
 * `predicate`.
 */
export function matcherPredicate(matcher: Matcher, alias = "e"): Sql {
  const head =
    matcher.kind === "event"
      ? sql`${column("event", alias)} = ${p.string(matcher.event)}`
      : sql`${column("event", alias)} = ${p.string(PAGEVIEW_EVENT)} AND ${column("url_path", alias)} LIKE ${p.string(globToLike(matcher.path))}`;
  const conditions = matcher.where.map(
    (condition) =>
      sql`(${hasProperty(condition.property, alias)} AND ${predicate(property(condition.property, alias), condition.op, condition.values)})`,
  );
  return sql`(${join([head, ...conditions], " AND ")})`;
}

function globToLike(pattern: string): string {
  return pattern.replace(/[\\%_]/g, (char) => `\\${char}`).replaceAll("*", "%");
}

export function and(parts: readonly (Sql | undefined)[]): Sql {
  const present = parts.filter((part): part is Sql => part !== undefined);
  return present.length === 0 ? raw("1") : sql`(${join(present, " AND ")})`;
}
