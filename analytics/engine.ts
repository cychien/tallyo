import type { GoalId, SiteHandle } from "../tenancy/index.js";
import type { AnalyticsClickHouse } from "./clickhouse.js";
import { compileFunnel, compileRanking, compileTrend } from "./compile/reports.js";
import type { QueryResult, ReportDefinition } from "./model.js";
import { type GoalRecord, type UtcWindow, referencedGoals, resolveQuery } from "./resolve.js";

export interface AnalyticsDeps {
  readonly clickhouse: AnalyticsClickHouse;
  /** The site's goals by id, tombstones included (they are never hard-deleted). */
  readonly goals: (site: SiteHandle, ids: readonly GoalId[]) => Promise<readonly GoalRecord[]>;
  readonly now: () => Date;
}

/**
 * Runs any report for one site: resolve (dates, goals, defaults), compile to one ClickHouse query,
 * execute, shape. Two round trips at most: one Postgres read for the goals a report names
 * (skipped when it names none) and one ClickHouse query.
 */
export async function runQuery(
  deps: AnalyticsDeps,
  site: SiteHandle,
  definition: ReportDefinition,
  options: { readonly signal?: AbortSignal | undefined } = {},
): Promise<QueryResult> {
  // TODO:
  // const ids = referencedGoals(definition)
  // const goals = ids.length ? new Map((await deps.goals(site, ids)).map(g => [g.id, g])) : new Map()
  // const resolved = resolveQuery(site, definition, goals, deps.now())
  // switch resolved.report.kind:
  //   trend   -> rows = await ch.run(compileTrend(resolved), { cacheSeconds, signal }); shapeTrend
  //   ranking -> compileRanking ...; shapeRanking (drop the +1 row -> truncated; meta.direct and
  //              meta.lookbackDays under last_non_direct)
  //   funnel  -> steps undefined ? answer with issues only : compileFunnel ...; shapeFunnel
  // meta.cacheSeconds = cacheSecondsFor(resolved.window)
  void deps;
  void site;
  void definition;
  void options;
  void referencedGoals;
  void resolveQuery;
  void compileTrend;
  void compileRanking;
  void compileFunnel;
  throw new Error("not implemented");
}

/**
 * Freshness policy (A2: an event shows in reports within 60 s). A window that reaches today is
 * live: cache 10 s, so ingest delay plus cache stays far under a minute. A closed window only
 * changes by late events: cache 300 s.
 */
export function cacheSecondsFor(window: UtcWindow): number {
  return window.live ? 10 : 300;
}
