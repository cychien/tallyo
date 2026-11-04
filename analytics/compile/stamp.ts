import { CREDITED_COLUMNS, type CreditedDimension } from "../../clickhouse/conversion-days.js";
import { ROWS_MAX_DAYS } from "../catalog.js";
import { windowDays } from "../plan.js";
import type { ResolvedDimension, ResolvedQuery } from "../resolve.js";
import { dimensionExpr } from "./predicates.js";
import { p, raw, type Sql, sql } from "./sql.js";

type Attribution = "last_non_direct" | "converting_session" | "first_touch";

/**
 * Whether a report credits rows from each events_v2 row's stored touch: past ROWS_MAX_DAYS on a site
 * whose history is in events_v2, for a model and dimensions the stamp holds.
 */
export function stampsCredit(query: ResolvedQuery, attribution: Attribution, dimensions: readonly ResolvedDimension[]): boolean {
  return (
    attribution !== "first_touch" &&
    query.site.rollups.ready &&
    windowDays(query) > ROWS_MAX_DAYS &&
    dimensions.every((dimension) => dimension.kind === "builtin" && dimension.key in CREDITED_COLUMNS)
  );
}

/** The value a row's stored touch credits under the model: the last non-Direct touch within the lookback, else the row's own. */
export function stampedValue(dimension: ResolvedDimension, attribution: Attribution, lookbackDays: number): Sql {
  const own = dimensionExpr(dimension);
  if (attribution !== "last_non_direct") return own;
  const [, touch] = CREDITED_COLUMNS[(dimension as Extract<ResolvedDimension, { kind: "builtin" }>).key as CreditedDimension];
  return sql`if(e.touch_kind = 'other' AND e.touch_age_ms <= ${p.uint64(lookbackDays * 86_400_000)}, toString(e.${raw(touch)}), ${own})`;
}

/** Whether the row has a non-Direct touch within the lookback, its own session's entry included. */
export function stampHasTouch(lookbackDays: number): Sql {
  return sql`(e.touch_kind != 'none' AND e.touch_age_ms <= ${p.uint64(lookbackDays * 86_400_000)})`;
}
