import type { EventInsertRow } from "../clickhouse/tables.js";
import type { GoalId } from "../tenancy/index.js";
import type { QueryResult, ReportDefinition } from "./model.js";
import type { GoalRecord } from "./resolve.js";

/**
 * The oracle for A7-A10 and A16: the same query model evaluated by plain TypeScript over
 * in-memory rows, written from the definitions in the catalog and spec.md, sharing no code with
 * `compile/`. Specs seed edge-shaped events into a real ClickHouse through the pipeline, run each
 * report through `runQuery`, and require equal results; the A10 property spec generates random
 * filter sets and compares every report kind.
 * Spec-only: nothing outside `*.spec.ts` imports this.
 */
export interface ReferenceData {
  readonly site: { readonly timezone: string; readonly currency: string };
  /** Rows as the pipeline inserts them; `person_key` is the person known at ingest. */
  readonly events: readonly EventInsertRow[];
  /** Every identify ever seen: distinct id -> person key (user id). */
  readonly identities: ReadonlyMap<string, string>;
  readonly goals: ReadonlyMap<GoalId, GoalRecord>;
}

export function evaluateReference(
  data: ReferenceData,
  definition: ReportDefinition,
  now: Date,
): QueryResult {
  // TODO: person = identities.get(distinct_id) ?? distinct_id; sessions = group by session_id;
  // apply the selection rule, metrics, attribution and funnel semantics literally, O(n log n).
  // last_non_direct: per conversion, the latest session-entry row with a non-Direct channel and
  // conversion - 90 d <= entry <= conversion (D49), else the conversion's own row.
  void data;
  void definition;
  void now;
  throw new Error("not implemented");
}
