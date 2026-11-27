import { PAGEVIEW_EVENT } from "../ingest/index.js";
import type { GoalId, SiteHandle } from "../tenancy/index.js";
import { matcherPredicate } from "./compile/predicates.js";
import { eventsSource } from "./compile/source.js";
import { join, p, raw, SITE_PARAM, type Sql, sql, tenantQuery } from "./compile/sql.js";
import { isoInstant } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";
import { liveWindow } from "./live.js";
import type { Matcher } from "./matcher.js";

/**
 * The reads behind the embeddable widgets (分享與嵌入) that a report cannot express: who is on the
 * site or one page now, recent minutes and hours by instant, the recent orders and goal
 * completions a feed shows, and the busiest hour of the day. Ranges by date go through `runQuery`.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

type Deps = Pick<AnalyticsDeps, "clickhouse" | "now">;

/** Unique persons with a browser event in the live window, on `path` only when one is given. */
export async function visitorsNow(deps: Deps, site: SiteHandle, path: string | null): Promise<number> {
  const live = liveWindow(deps.now());
  const where = path === null ? sql`e.source = 'browser'` : sql`e.source = 'browser' AND e.url_path = ${p.string(path)}`;
  const recent = eventsSource({ window: live, where, columns: [sql`e.timestamp AS timestamp`] });
  const rows = await deps.clickhouse.run<{ visitors: string | number }>(tenantQuery(site, sql`SELECT uniqExact(pid) AS visitors FROM (${recent})`), { cacheSeconds: 0 });
  return Number(rows[0]?.visitors ?? 0);
}

/** The last 30 minutes by minute, or the last 24 hours by hour, oldest first, the current partial bucket last. */
export async function recentBuckets(
  deps: Deps,
  site: SiteHandle,
  span: "30m" | "24h",
  metric: "views" | "visitors",
): Promise<{ readonly total: number; readonly buckets: readonly number[] }> {
  const now = deps.now();
  const size = span === "30m" ? MINUTE_MS : HOUR_MS;
  const count = span === "30m" ? 30 : 24;
  const current = Math.floor(now.getTime() / size) * size;
  const start = new Date(current - (count - 1) * size);
  const end = new Date(current + size);
  const unit = raw(span === "30m" ? "toStartOfMinute" : "toStartOfHour");
  const value = metric === "views" ? sql`countIf(event = ${p.string(PAGEVIEW_EVENT)})` : sql`uniqExact(pid)`;
  const source = eventsSource({ window: { start, end }, where: sql`e.source = 'browser'`, columns: [sql`e.timestamp AS timestamp`, sql`e.event AS event`] });
  const [rows, totals] = await Promise.all([
    deps.clickhouse.run<{ bucket: string; value: string | number }>(
      tenantQuery(site, sql`SELECT ${unit}(timestamp) AS bucket, ${value} AS value FROM (${source}) GROUP BY bucket`),
      { cacheSeconds: 0 },
    ),
    deps.clickhouse.run<{ value: string | number }>(tenantQuery(site, sql`SELECT ${value} AS value FROM (${source})`), { cacheSeconds: 0 }),
  ]);
  const byStart = new Map(rows.map((row) => [Date.parse(isoInstant(row.bucket)), Number(row.value)]));
  const buckets = Array.from({ length: count }, (_, index) => byStart.get(start.getTime() + index * size) ?? 0);
  return { total: Number(totals[0]?.value ?? 0), buckets };
}

export interface FeedGoal {
  readonly id: GoalId;
  readonly name: string;
  readonly matcher: Matcher;
}

export interface RecentEvent {
  readonly kind: "order" | "goal" | "pageview";
  readonly at: string;
  readonly city: string;
  readonly product: string;
  readonly path: string;
  readonly goal: string | null;
}

/**
 * The newest orders, goal completions and pageviews since `since`, newest first. An order's product
 * is its `product` property (what the revenue integrations send) or else its `name` property.
 */
export async function recentEvents(
  deps: Deps,
  site: SiteHandle,
  options: { readonly since: Date; readonly orders: boolean; readonly goals: readonly FeedGoal[]; readonly pageviews: boolean; readonly limit: number },
): Promise<readonly RecentEvent[]> {
  const now = deps.now();
  const goalSql = options.goals.map((goal) => ({ id: goal.id, sql: matcherPredicate(goal.matcher, "e") }));
  const wanted: Sql[] = [];
  if (options.orders) wanted.push(sql`e.order_id != ''`);
  for (const goal of goalSql) wanted.push(sql`(${goal.sql})`);
  if (options.pageviews) wanted.push(sql`e.event = ${p.string(PAGEVIEW_EVENT)}`);
  if (wanted.length === 0) return [];
  const goalOf: Sql = goalSql.length === 0 ? sql`''` : sql`multiIf(${join(goalSql.map((goal) => sql`${goal.sql}, ${p.string(goal.id)}`), ", ")}, '')`;
  const rows = await deps.clickhouse.run<{ at: string; order_id: string; event: string; city: string; path: string; product: string; goal: string }>(
    tenantQuery(
      site,
      sql`SELECT e.timestamp AS at, e.order_id AS order_id, toString(e.event) AS event, toString(e.city) AS city, toString(e.url_path) AS path,
       coalesce(nullIf(toString(e.properties.\`product\`), ''), toString(e.properties.\`name\`), '') AS product, ${goalOf} AS goal
FROM site_events_v2(site_id = {site_id:UInt32}) AS e
WHERE e.timestamp >= ${p.instant(options.since)} AND e.timestamp < ${p.instant(new Date(now.getTime() + 2 * MINUTE_MS))} AND (${join(wanted, " OR ")})
ORDER BY e.timestamp DESC
LIMIT ${raw(String(options.limit))}`,
    ),
    { cacheSeconds: 0, executionSeconds: 5 },
  );
  const names = new Map(options.goals.map((goal) => [goal.id as string, goal.name]));
  return rows.map((row) => ({
    kind: row.order_id ? "order" : row.goal ? "goal" : "pageview",
    at: isoInstant(row.at),
    city: row.city,
    product: row.product === "null" ? "" : row.product,
    path: row.path,
    goal: row.goal ? (names.get(row.goal) ?? null) : null,
  }));
}

/** Orders of one product since `since`. */
export async function productOrders(deps: Deps, site: SiteHandle, product: string, since: Date): Promise<number> {
  const rows = await deps.clickhouse.run<{ orders: string | number }>(
    tenantQuery(
      site,
      sql`SELECT uniqExact(e.order_id) AS orders FROM site_events_v2(site_id = {site_id:UInt32}) AS e
WHERE e.timestamp >= ${p.instant(since)} AND e.order_id != ''
  AND coalesce(nullIf(toString(e.properties.\`product\`), ''), toString(e.properties.\`name\`), '') = ${p.string(product)}`,
    ),
    { cacheSeconds: 60 },
  );
  return Number(rows[0]?.orders ?? 0);
}

/** The hour of day, in the site's timezone, with the most pageviews in the window; null with none. */
export async function busiestHour(deps: Deps, site: SiteHandle, window: { readonly start: Date; readonly end: Date }): Promise<number | null> {
  const source = eventsSource({ window, where: sql`e.event = ${p.string(PAGEVIEW_EVENT)}`, columns: [sql`e.timestamp AS timestamp`] });
  const rows = await deps.clickhouse.run<{ hour: string | number; views: string | number }>(
    tenantQuery(site, sql`SELECT toHour(timestamp, ${p.string(site.timezone)}) AS hour, count() AS views FROM (${source}) GROUP BY hour ORDER BY views DESC, hour LIMIT 1`),
    { cacheSeconds: 300 },
  );
  return rows[0] && Number(rows[0].views) > 0 ? Number(rows[0].hour) : null;
}

/** The newest title seen on each of `paths` (pages that never sent one are left out). */
export async function pageTitles(deps: Deps, site: SiteHandle, paths: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const wanted = [...new Set(paths)];
  if (wanted.length === 0) return new Map();
  const rows = await deps.clickhouse.run<{ path: string; title: string }>(
    tenantQuery(
      site,
      sql`SELECT t.url_path AS path, t.title AS title
FROM site_page_titles(site_id = ${SITE_PARAM}) AS t
WHERE t.url_path IN ${p.strings(wanted)}`,
    ),
    { cacheSeconds: 300 },
  );
  return new Map(rows.filter((row) => row.title !== "").map((row) => [row.path, row.title]));
}
