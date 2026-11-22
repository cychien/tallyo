import type { SiteHandle } from "../tenancy/index.js";
import { eventsSource } from "./compile/source.js";
import { p, sql, tenantQuery } from "./compile/sql.js";
import { isoInstant } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";

/**
 * Who is on a site right now: unique persons (merged across devices) with a browser event in the
 * last few minutes, and the same count for each of the last half hour's minutes. Report ranges are
 * local dates, so this reads the recent events directly, by instant, never through a rollup.
 */
export interface LiveVisitors {
  readonly visitors: number;
  readonly windowMinutes: number;
  /** The last `SERIES_MINUTES` minutes, oldest first, the current (partial) minute last. */
  readonly minutes: readonly { readonly start: string; readonly visitors: number }[];
  readonly asOf: string;
}

export const LIVE_WINDOW_MINUTES = 5;
const SERIES_MINUTES = 30;
const MINUTE_MS = 60_000;
/** Client clocks run a little ahead; an event stamped up to this far in the future still counts as now. */
const CLOCK_SKEW_MS = 2 * MINUTE_MS;

/** The instants a browser event counts as someone being on the site now. */
export function liveWindow(now: Date): { readonly start: Date; readonly end: Date } {
  return { start: new Date(now.getTime() - LIVE_WINDOW_MINUTES * MINUTE_MS), end: new Date(now.getTime() + CLOCK_SKEW_MS) };
}

export async function liveVisitors(deps: AnalyticsDeps, site: SiteHandle): Promise<LiveVisitors> {
  const now = deps.now();
  const current = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const seriesStart = new Date(current - (SERIES_MINUTES - 1) * MINUTE_MS);
  const live = liveWindow(now);
  const recent = eventsSource({
    window: { start: seriesStart, end: live.end },
    where: sql`e.source = 'browser'`,
    columns: [sql`e.timestamp AS timestamp`],
  });
  const [rows, totals] = await Promise.all([
    deps.clickhouse.run<{ minute: string; visitors: string | number }>(
      tenantQuery(site, sql`SELECT toStartOfMinute(least(timestamp, ${p.instant(now)})) AS minute, uniqExact(pid) AS visitors FROM (${recent}) GROUP BY minute`),
      { cacheSeconds: 0 },
    ),
    deps.clickhouse.run<{ visitors: string | number }>(
      tenantQuery(site, sql`SELECT uniqExactIf(pid, timestamp >= ${p.instant(live.start)}) AS visitors FROM (${recent})`),
      { cacheSeconds: 0 },
    ),
  ]);
  const byMinute = new Map(rows.map((row) => [Date.parse(isoInstant(row.minute)), Number(row.visitors)]));
  const minutes = Array.from({ length: SERIES_MINUTES }, (_, index) => {
    const start = seriesStart.getTime() + index * MINUTE_MS;
    return { start: new Date(start).toISOString(), visitors: byMinute.get(start) ?? 0 };
  });
  return { visitors: Number(totals[0]?.visitors ?? 0), windowMinutes: LIVE_WINDOW_MINUTES, minutes, asOf: now.toISOString() };
}
