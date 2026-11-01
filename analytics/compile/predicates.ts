import type { Operator } from "../catalog.js";
import type { Matcher } from "../matcher.js";
import type { FilterGroup, ResolvedDimension } from "../resolve.js";
import { type Sql, column, p, property, sql } from "./sql.js";

/**
 * The one meaning of each operator, used by filters, goal conditions and funnel steps (A10):
 * `is` -> `expr IN values`; `is_not` -> `expr NOT IN values`; `contains` -> case-insensitive
 * substring of any value; `regex` -> RE2 `match` against any value.
 */
export function predicate(expr: Sql, op: Operator, values: readonly string[]): Sql {
  // TODO:
  // is       -> sql`${expr} IN ${p.strings(values)}`
  // is_not   -> sql`${expr} NOT IN ${p.strings(values)}`
  // contains -> sql`multiSearchAnyCaseInsensitive(${expr}, ${p.strings(values)})`
  // regex    -> sql`multiMatchAny(${expr}, ${p.strings(values)})`   (RE2, no backtracking)
  void expr;
  void op;
  void values;
  void sql;
  void p;
  throw new Error("not implemented");
}

/** The value expression of a dimension on an events row. */
export function dimensionExpr(dimension: ResolvedDimension, alias = "e"): Sql {
  // TODO: builtin -> column(spec.column, alias) (toString() for LowCardinality where compared
  // across subqueries); property -> property(key, alias).
  void dimension;
  void alias;
  void column;
  void property;
  throw new Error("not implemented");
}

/** OR of a group's clauses. */
export function groupPredicate(group: FilterGroup, alias = "e"): Sql {
  void group;
  void alias;
  throw new Error("not implemented");
}

/**
 * A goal or funnel step as a boolean expression on an events row. Pageview paths compile the
 * `*` glob to LIKE with `%`, `_` and `\` escaped; conditions go through `predicate`.
 */
export function matcherPredicate(matcher: Matcher, alias = "e"): Sql {
  void matcher;
  void alias;
  throw new Error("not implemented");
}
