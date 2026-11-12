import type { GoalId, SiteHandle } from "../tenancy/index.js";
import { matcherPredicate } from "./compile/predicates.js";
import { eventsSource } from "./compile/source.js";
import { join, p, raw, SITE_PARAM, type Sql, sql, tenantQuery } from "./compile/sql.js";
import { isoInstant } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";
import type { Matcher } from "./matcher.js";

/**
 * The reads behind notifications (docs/notifications.md): the orders and goal completions written
 * since a cursor, whether a source ever brought an order, and who is on the site right now by
 * source. Each reads only recent parts or the narrow conversion rows, by `inserted_at` where it
 * follows a cursor, so a late insert is still seen once its batch lands.
 */
export interface NotableEvent {
  readonly id: string;
  readonly at: string;
  readonly insertedAt: string;
  /** Present when the event is an order. */
  readonly order: { readonly id: string; readonly amount: number; readonly currency: string } | null;
  readonly entry: { readonly channel: string; readonly domain: string };
  /** The last non-Direct visit before this one's session, when there was one. */
  readonly touch: { readonly channel: string; readonly domain: string; readonly ageMs: number } | null;
  readonly goals: readonly GoalId[];
}

export interface NotableGoal {
  readonly id: GoalId;
  readonly matcher: Matcher;
}

const MINUTE_MS = 60_000;
/** An event stamped longer than this before its insert is not news anymore. */
const STAMP_LOOKBACK_MS = 30 * MINUTE_MS;
const CLOCK_SKEW_MS = 2 * MINUTE_MS;
const LIMIT = 1000;

interface EventRow {
  readonly id: string;
  readonly at: string;
  readonly inserted_at: string;
  readonly order_id: string;
  readonly revenue: number | string;
  readonly currency: string;
  readonly entry_channel: string;
  readonly entry_domain: string;
  readonly touch_kind: "none" | "same" | "other";
  readonly touch_age_ms: number | string;
  readonly touch_channel: string;
  readonly touch_domain: string;
  readonly goals: readonly string[];
}

export async function notableEvents(deps: Pick<AnalyticsDeps, "clickhouse" | "now">, site: SiteHandle, since: Date, goals: readonly NotableGoal[]): Promise<readonly NotableEvent[]> {
  const now = deps.now();
  const predicates = goals.map((goal) => ({ id: goal.id, sql: matcherPredicate(goal.matcher, "e") }));
  const matched: Sql = predicates.length === 0 ? sql`CAST([], 'Array(String)')` : sql`arrayFilter(x -> x != '', [${join(predicates.map((goal) => sql`if(${goal.sql}, ${p.string(goal.id)}, '')`), ", ")}])`;
  const wanted: Sql = predicates.length === 0 ? sql`e.order_id != ''` : sql`(e.order_id != '' OR ${join(predicates.map((goal) => sql`(${goal.sql})`), " OR ")})`;
  const rows = await deps.clickhouse.run<EventRow>(
    tenantQuery(
      site,
      sql`SELECT toString(e.event_id) AS id, e.timestamp AS at, e.inserted_at AS inserted_at, e.order_id AS order_id,
       toFloat64(e.revenue) AS revenue, toString(e.currency) AS currency,
       toString(e.session_entry_channel) AS entry_channel, toString(e.session_entry_referrer_domain) AS entry_domain,
       toString(e.touch_kind) AS touch_kind, e.touch_age_ms AS touch_age_ms, toString(e.touch_channel) AS touch_channel,
       toString(e.touch_referrer_domain) AS touch_domain, ${matched} AS goals
FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
WHERE e.timestamp >= ${p.instant(new Date(now.getTime() - STAMP_LOOKBACK_MS))} AND e.timestamp < ${p.instant(new Date(now.getTime() + CLOCK_SKEW_MS))}
  AND e.inserted_at >= ${p.instant(since)} AND ${wanted}
ORDER BY e.timestamp, e.event_id
LIMIT ${raw(String(LIMIT))}`,
    ),
    { cacheSeconds: 0, executionSeconds: 5 },
  );
  return rows.map((row) => ({
    id: row.id,
    at: isoInstant(row.at),
    insertedAt: isoInstant(row.inserted_at),
    order: row.order_id ? { id: row.order_id, amount: Number(row.revenue), currency: row.currency } : null,
    entry: { channel: row.entry_channel, domain: row.entry_domain },
    touch: row.touch_kind === "other" ? { channel: row.touch_channel, domain: row.touch_domain, ageMs: Number(row.touch_age_ms) } : null,
    goals: row.goals as GoalId[],
  }));
}

export interface SourceKey {
  readonly channel: string;
  readonly domain: string;
}

/**
 * Which of `sources` brought an order before `before`, and whether the site had any order at all,
 * read from the conversion rows (orders and custom events only), by each order's session entry.
 */
export async function priorOrders(
  deps: Pick<AnalyticsDeps, "clickhouse">,
  site: SiteHandle,
  before: Date,
  sources: readonly SourceKey[],
): Promise<{ readonly any: boolean; readonly sources: ReadonlySet<string> }> {
  const domains = [...new Set(sources.filter((source) => source.domain).map((source) => source.domain))];
  const channels = [...new Set(sources.filter((source) => !source.domain).map((source) => source.channel))];
  const rows = await deps.clickhouse.run<{ any_order: number | string; domains: readonly string[]; channels: readonly string[] }>(
    tenantQuery(
      site,
      sql`SELECT count() > 0 AS any_order,
       groupUniqArrayIf(toString(c.session_entry_referrer_domain), has(${p.strings(domains)}, toString(c.session_entry_referrer_domain))) AS domains,
       groupUniqArrayIf(toString(c.session_entry_channel), c.session_entry_referrer_domain = '' AND has(${p.strings(channels)}, toString(c.session_entry_channel))) AS channels
FROM site_conversion_events(site_id = ${SITE_PARAM}) AS c
WHERE c.order_id != '' AND c.timestamp < ${p.instant(before)}`,
    ),
    { cacheSeconds: 0, executionSeconds: 5 },
  );
  const row = rows[0];
  const seen = new Set<string>([...(row?.domains ?? []).map((domain) => sourceKey({ domain, channel: "" })), ...(row?.channels ?? []).map((channel) => sourceKey({ domain: "", channel }))]);
  return { any: Number(row?.any_order ?? 0) > 0, sources: seen };
}

/** One string per source: the referrer domain when there is one, else the channel. */
export function sourceKey(source: SourceKey): string {
  return source.domain ? `d:${source.domain}` : `c:${source.channel}`;
}

/**
 * Persons on the site in the last `windowMinutes`, and the source more than half of them came
 * from, if one did and it is not Direct.
 */
export async function liveSources(deps: Pick<AnalyticsDeps, "clickhouse" | "now">, site: SiteHandle, windowMinutes: number): Promise<{ readonly visitors: number; readonly top: SourceKey | null }> {
  const now = deps.now();
  const recent = eventsSource({
    window: { start: new Date(now.getTime() - windowMinutes * MINUTE_MS), end: new Date(now.getTime() + CLOCK_SKEW_MS) },
    where: sql`e.source = 'browser'`,
    columns: [sql`toString(e.session_entry_channel) AS channel`, sql`toString(e.session_entry_referrer_domain) AS domain`],
  });
  const [totals, sources] = await Promise.all([
    deps.clickhouse.run<{ visitors: number | string }>(tenantQuery(site, sql`SELECT uniqExact(pid) AS visitors FROM (${recent})`), { cacheSeconds: 0, executionSeconds: 5 }),
    deps.clickhouse.run<{ channel: string; domain: string; visitors: number | string }>(
      tenantQuery(site, sql`SELECT channel, domain, uniqExact(pid) AS visitors FROM (${recent}) GROUP BY channel, domain ORDER BY visitors DESC, domain LIMIT 1`),
      { cacheSeconds: 0, executionSeconds: 5 },
    ),
  ]);
  const visitors = Number(totals[0]?.visitors ?? 0);
  const top = sources[0];
  const most = top && Number(top.visitors) * 2 > visitors && !(top.channel === "Direct" && !top.domain);
  return { visitors, top: most ? { channel: top.channel, domain: top.domain } : null };
}
