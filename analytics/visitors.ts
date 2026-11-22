import { IDENTIFY_EVENT, PAGEVIEW_EVENT } from "../ingest/index.js";
import type { SiteHandle } from "../tenancy/index.js";
import { isLinkDimension } from "./catalog.js";
import { and, matcherPredicate, qualifiedValue } from "./compile/predicates.js";
import { EVENTS, firstTouchSource, selectSessions, windowPredicate } from "./compile/source.js";
import { join, p, PENDING_HASHES, PENDING_PERSONS, raw, SITE_PARAM, type Sql, sql, tenantQuery } from "./compile/sql.js";
import { isoInstant } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";
import { LIVE_WINDOW_MINUTES, liveWindow } from "./live.js";
import { EMPTY_LINK_CATALOG } from "./links.js";
import type { Matcher } from "./matcher.js";
import type { Filter, Range } from "./model.js";
import { resolveFilterGroups, resolveRange, type UtcWindow } from "./resolve.js";

/**
 * Who visited and what they did: the persons (devices merged) with an event in a range, newest
 * first, and one person's events across all their devices. A person is a user once a browser of
 * theirs called identify (its events then carry the user id), else an anonymous visitor named by
 * its browser's id.
 */
export const VISITOR_KINDS = ["all", "anonymous", "users"] as const;
export type VisitorKind = (typeof VISITOR_KINDS)[number];

/**
 * The people an overview number counts, to see who they are: those with an order in the range,
 * those with a visit that bounced, those on the site now (as the live count, whatever the range),
 * or those who completed a goal in the range (`goal: null`, a deleted one, keeps no one).
 */
export const VISITOR_SEGMENTS = ["paying", "bounced", "online"] as const;
export type VisitorSegment = (typeof VISITOR_SEGMENTS)[number] | { readonly goal: Matcher | null };

export const MAX_VISITORS = 500;
export const TIMELINE_PAGE = 200;

/** A goal the site counts, to name the events that complete it. */
export interface VisitorGoal {
  readonly name: string;
  readonly matcher: Matcher;
}

export type VisitorActionKind = "pageview" | "event" | "goal";

/** What a person did, as a row shows it: a page's path, an event's name, or the goal it completed. */
export interface VisitorAction {
  readonly kind: VisitorActionKind;
  readonly label: string;
}

export interface VisitorClient {
  readonly country: string;
  readonly region: string;
  readonly city: string;
  readonly browser: string;
  readonly os: string;
  readonly device: string;
}

export interface VisitorSummary extends VisitorClient {
  /** The person's id, what the visitor page is keyed by. */
  readonly id: string;
  /** The id the site identified the person with; null for an anonymous visitor. */
  readonly userId: string | null;
  /** A browser id of the person, what names an anonymous visitor. */
  readonly anonymousId: string | null;
  readonly lastSeen: string;
  /** An event in the last few minutes. */
  readonly online: boolean;
  readonly latest: VisitorAction | null;
  /** The person's first touch over all history, as a `source` dimension value. */
  readonly firstSource: string | null;
  /** Sessions over all history, as the visitor page counts them. */
  readonly visits: number;
  /** Order revenue over all history, in the site's currency. */
  readonly revenue: number;
}

export interface VisitorList {
  readonly visitors: readonly VisitorSummary[];
  readonly counts: { readonly all: number; readonly anonymous: number; readonly users: number };
  readonly currency: string;
  /** More persons matched after the ones returned. */
  readonly truncated: boolean;
  readonly range: { readonly from: string; readonly to: string };
}

export interface VisitorListRequest {
  readonly range: Range;
  readonly filters: readonly Filter[];
  readonly kind: VisitorKind;
  /** Keeps persons with an event whose user id, page or event name contains it. */
  readonly search: string;
  readonly segment?: VisitorSegment | undefined;
  readonly limit: number;
  /** Persons to skip, for a later page. */
  readonly offset?: number | undefined;
  readonly goals: readonly VisitorGoal[];
}

export interface VisitorBrowser {
  readonly id: string;
  readonly firstSeen: string;
  readonly browser: string;
  readonly os: string;
  readonly device: string;
}

export interface VisitorProfile {
  readonly id: string;
  readonly userId: string | null;
  readonly anonymousId: string | null;
  readonly online: boolean;
  readonly lastSeen: string;
  /** The page of the latest pageview, for a person online. */
  readonly currentPage: string | null;
  readonly visits: number;
  readonly revenue: number;
  readonly currency: string;
  /** Where and on what the person was last seen. */
  readonly latest: VisitorClient;
  readonly first: { readonly at: string; readonly source: string; readonly landingPage: string };
  /** The anonymous browsers merged into a user, oldest first; empty for an anonymous visitor. */
  readonly browsers: readonly VisitorBrowser[];
}

export interface VisitorEvent {
  readonly id: string;
  readonly at: string;
  /** `identify`: the visit's events switched from the browser's anonymous id to a user id, `name` being the user id. */
  readonly kind: "entry" | "pageview" | "identify" | "event" | "goal";
  readonly name: string;
  readonly path: string | null;
  /** The completed goal's name, for a goal. */
  readonly goal: string | null;
  /** For an entry: the session's source, as a `source` dimension value. */
  readonly source: string | null;
  readonly origin: "browser" | "server";
  readonly properties: Readonly<Record<string, unknown>>;
  readonly revenue: { readonly amount: number; readonly currency: string; readonly orderId: string } | null;
}

export interface VisitorTimeline {
  /** Newest first. */
  readonly events: readonly VisitorEvent[];
  /** Pass as `before` for the page of older events; null when none is left. */
  readonly next: string | null;
}

const MINUTE_MS = 60_000;
const ANONYMOUS = raw(`match(e.distinct_id, '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')`);
const SOURCE = qualifiedValue(raw("e.session_entry_referrer_domain"), raw("e.session_entry_channel"));
const PERSON = sql`transform(e.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, e.person_id)`;

function revenueAmount(site: SiteHandle): Sql {
  const currency = p.string(site.currency);
  return sql`if(e.order_id = '', 0, toFloat64(e.revenue) * if(e.currency = ${currency} OR e.currency = '', 1, tallyo_fx(e.currency, ${currency}, toDate(e.timestamp))))`;
}

/** The index (1-based) of the first goal an event completes, 0 for none. */
function goalIndex(goals: readonly VisitorGoal[]): Sql {
  if (goals.length === 0) return raw("toUInt8(0)");
  return sql`multiIf(${join(
    goals.flatMap((goal, index) => [matcherPredicate(goal.matcher), raw(String(index + 1))]),
    ", ",
  )}, 0)`;
}

function actionOf(event: string, path: string, goal: number, goals: readonly VisitorGoal[]): VisitorAction | null {
  if (goal > 0 && goals[goal - 1]) return { kind: "goal", label: goals[goal - 1]!.name };
  if (event === PAGEVIEW_EVENT) return { kind: "pageview", label: path || "/" };
  if (!event) return null;
  return { kind: "event", label: event };
}

interface ListRow {
  readonly pid: string;
  readonly last_seen: string;
  readonly user_id: string;
  readonly anon_id: string;
  readonly country: string;
  readonly region: string;
  readonly city: string;
  readonly browser: string;
  readonly os: string;
  readonly device: string;
  readonly latest_event: string;
  readonly latest_path: string;
  readonly latest_goal: string | number;
  readonly n_all: string;
  readonly n_users: string;
}

export async function listVisitors(deps: AnalyticsDeps, site: SiteHandle, request: VisitorListRequest): Promise<VisitorList> {
  const now = deps.now();
  const window = resolveRange(request.range, site.timezone, now, site.history);
  const needsLinks = request.filters.some((filter) => typeof filter.dimension === "string" && isLinkDimension(filter.dimension));
  const links = needsLinks && deps.links ? await deps.links(site) : EMPTY_LINK_CATALOG;
  const selection = selectSessions(resolveFilterGroups(request.filters, links), window, { firstTouch: false, source: EVENTS });
  const notIdentify = sql`e.event != ${p.string(IDENTIFY_EVENT)}`;
  const rows = sql`SELECT e.timestamp AS ts, e.session_id AS session_id, e.distinct_id AS distinct_id, ${ANONYMOUS} AS anonymous,
       toString(e.source) AS origin, toString(e.event) AS event, toString(e.url_path) AS path,
       toString(e.country) AS country, toString(e.region) AS region, toString(e.city) AS city,
       toString(e.session_browser) AS browser, toString(e.session_os) AS os, toString(e.session_device) AS device,
       ${goalIndex(request.goals)} AS goal, ${notIdentify} AS shown, e.is_session_entry = 1 AS entry,
       ${PERSON} AS pid
FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${and([windowPredicate(window), selection?.predicate])}`;
  const term = request.search.trim();
  const matches = and([
    term
      ? sql`countIf(positionCaseInsensitiveUTF8(distinct_id, ${p.string(term)}) > 0 OR positionCaseInsensitiveUTF8(path, ${p.string(term)}) > 0 OR positionCaseInsensitiveUTF8(event, ${p.string(term)}) > 0) > 0`
      : undefined,
    request.segment ? segmentCondition(request.segment, window, now) : undefined,
  ]);
  const persons = sql`SELECT pid, max(ts) AS last_seen,
       argMaxIf(distinct_id, ts, NOT anonymous) AS user_id, argMaxIf(distinct_id, ts, anonymous) AS anon_id,
       argMaxIf(country, ts, origin = 'browser') AS country, argMaxIf(region, ts, origin = 'browser') AS region, argMaxIf(city, ts, origin = 'browser') AS city,
       argMaxIf(browser, ts, origin = 'browser') AS browser, argMaxIf(os, ts, origin = 'browser') AS os, argMaxIf(device, ts, origin = 'browser') AS device,
       argMaxIf(event, ts, shown) AS latest_event, argMaxIf(path, ts, shown) AS latest_path, argMaxIf(goal, ts, shown) AS latest_goal
FROM (${rows}) GROUP BY pid HAVING ${matches}`;
  const kind = request.kind === "users" ? sql`WHERE user_id != ''` : request.kind === "anonymous" ? sql`WHERE user_id = ''` : sql``;
  const query = sql`SELECT toString(pid) AS pid, last_seen, user_id, anon_id, country, region, city, browser, os, device,
       latest_event, latest_path, latest_goal, n_all, n_users
FROM (SELECT *, count() OVER () AS n_all, countIf(user_id != '') OVER () AS n_users FROM (${persons}))
${kind}
ORDER BY last_seen DESC, pid DESC
LIMIT ${raw(String(request.limit + 1))} OFFSET ${raw(String(request.offset ?? 0))}`;
  const found = await deps.clickhouse.run<ListRow>(tenantQuery(site, query), { cacheSeconds: window.live ? 10 : 300, executionSeconds: 30 });
  const shown = found.slice(0, request.limit);
  const pids = shown.map((row) => row.pid);
  const [sources, totals] = await Promise.all([firstSources(deps, site, pids), lifetimeTotals(deps, site, pids)]);
  const all = Number(found[0]?.n_all ?? 0);
  const users = Number(found[0]?.n_users ?? 0);
  const onlineSince = now.getTime() - LIVE_WINDOW_MINUTES * MINUTE_MS;
  return {
    visitors: shown.map((row) => {
      const lastSeen = isoInstant(row.last_seen);
      return {
        id: row.pid,
        userId: row.user_id || null,
        anonymousId: row.anon_id || null,
        lastSeen,
        online: Date.parse(lastSeen) >= onlineSince,
        country: row.country,
        region: row.region,
        city: row.city,
        browser: row.browser,
        os: row.os,
        device: row.device,
        latest: actionOf(row.latest_event, row.latest_path, Number(row.latest_goal), request.goals),
        firstSource: sources.get(row.pid) ?? null,
        visits: totals.get(row.pid)?.visits ?? 0,
        revenue: totals.get(row.pid)?.revenue ?? 0,
      };
    }),
    counts: { all, anonymous: all - users, users },
    currency: site.currency,
    truncated: found.length > request.limit,
    range: { from: window.dates.from, to: window.dates.to },
  };
}

/** A HAVING condition over a person's rows in the list's window keeping the segment's people. */
function segmentCondition(segment: VisitorSegment, window: Pick<UtcWindow, "start" | "end">, now: Date): Sql {
  const personsWhere = (where: Sql) => sql`pid IN (SELECT ${PERSON} FROM site_events(site_id = ${SITE_PARAM}) AS e WHERE ${where})`;
  if (typeof segment === "object") return segment.goal ? personsWhere(sql`${windowPredicate(window)} AND ${matcherPredicate(segment.goal)}`) : raw("0");
  switch (segment) {
    case "paying":
      return personsWhere(sql`${windowPredicate(window)} AND e.order_id != ''`);
    case "online":
      return personsWhere(sql`e.source = 'browser' AND ${windowPredicate(liveWindow(now))}`);
    case "bounced":
      // A visit bounces when the window holds none of its events besides its entry.
      return raw("uniqExact(session_id) > uniqExactIf(session_id, NOT entry)");
  }
}

/** Each person's first touch over all history, as a `source` dimension value. */
async function firstSources(deps: AnalyticsDeps, site: SiteHandle, pids: readonly string[]): Promise<ReadonlyMap<string, string>> {
  if (pids.length === 0) return new Map();
  const touches = firstTouchSource(["referrer_domain", "channel"], sql`SELECT arrayJoin(${p.uint64s(pids)}) AS pid`);
  const rows = await deps.clickhouse.run<{ pid: string; source: string }>(
    tenantQuery(site, sql`SELECT toString(ft.pid) AS pid, ${qualifiedValue(raw("toString(ft.referrer_domain)"), raw("toString(ft.channel)"))} AS source FROM (${touches}) AS ft`),
    { cacheSeconds: 300 },
  );
  return new Map(rows.filter((row) => row.source).map((row) => [row.pid, row.source]));
}

/** Each person's sessions and order revenue over all history, counted as `visitorProfile` counts them. */
async function lifetimeTotals(deps: AnalyticsDeps, site: SiteHandle, pids: readonly string[]): Promise<ReadonlyMap<string, { readonly visits: number; readonly revenue: number }>> {
  if (pids.length === 0) return new Map();
  const persons = p.uint64s(pids);
  const ids = sql`SELECT arrayJoin(${persons}) UNION ALL SELECT distinct_id_hash FROM site_overrides_all(site_id = ${SITE_PARAM}) WHERE has(${persons}, person_id)
  UNION ALL SELECT arrayJoin(arrayFilter((h, q) -> has(${persons}, q), ${PENDING_HASHES}, ${PENDING_PERSONS}))`;
  const rows = await deps.clickhouse.run<{ pid: string; visits: string; revenue: number }>(
    tenantQuery(
      site,
      sql`SELECT toString(person) AS pid, uniqExactIf(session_id, browser) AS visits, arraySum(x -> x.2, groupUniqArrayIf((order_id, amount), order_id != '')) AS revenue
FROM (SELECT transform(e.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, e.person_id) AS person, e.session_id AS session_id, e.source = 'browser' AS browser, e.order_id AS order_id, ${revenueAmount(site)} AS amount
  FROM site_events(site_id = ${SITE_PARAM}) AS e WHERE e.distinct_id_hash IN (${ids}))
WHERE has(${persons}, person)
GROUP BY person`,
    ),
    { cacheSeconds: 10, executionSeconds: 30 },
  );
  return new Map(rows.map((row) => [row.pid, { visits: Number(row.visits), revenue: Number(row.revenue) }]));
}

/** The person's own rows: every distinct id that resolves to it, and only those. */
function personRows(pid: string, columns: Sql, where?: Sql): Sql {
  const id = p.uint64s([pid]);
  const ids = sql`SELECT arrayJoin(${id}) UNION ALL SELECT distinct_id_hash FROM site_overrides_all(site_id = ${SITE_PARAM}) WHERE person_id = ${id}[1]
  UNION ALL SELECT arrayJoin(arrayFilter((h, q) -> q = ${id}[1], ${PENDING_HASHES}, ${PENDING_PERSONS}))`;
  return sql`SELECT ${columns}
FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${and([sql`e.distinct_id_hash IN (${ids})`, sql`transform(e.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, e.person_id) = ${id}[1]`, where])}`;
}

interface ProfileRow {
  readonly rows: string;
  readonly last_seen: string;
  readonly first_seen: string;
  readonly visits: string;
  readonly user_id: string;
  readonly anon_id: string;
  readonly country: string;
  readonly region: string;
  readonly city: string;
  readonly browser: string;
  readonly os: string;
  readonly device: string;
  readonly current_page: string;
  readonly first_source: string;
  readonly first_landing: string;
  readonly revenue: number;
}

interface BrowserRow {
  readonly id: string;
  readonly first_seen: string;
  readonly browser: string;
  readonly os: string;
  readonly device: string;
}

/** A person over all their history; null when no event resolves to them. */
export async function visitorProfile(deps: AnalyticsDeps, site: SiteHandle, pid: string): Promise<VisitorProfile | null> {
  const now = deps.now();
  const browser = raw("e.source = 'browser'");
  const [profile, browsers] = await Promise.all([
    deps.clickhouse.run<ProfileRow>(
      tenantQuery(
        site,
        personRows(
          pid,
          sql`count() AS rows, max(e.timestamp) AS last_seen, min(e.timestamp) AS first_seen, uniqExactIf(e.session_id, ${browser}) AS visits,
       argMaxIf(e.distinct_id, e.timestamp, NOT ${ANONYMOUS}) AS user_id, argMaxIf(e.distinct_id, e.timestamp, ${ANONYMOUS}) AS anon_id,
       argMaxIf(toString(e.country), e.timestamp, ${browser}) AS country, argMaxIf(toString(e.region), e.timestamp, ${browser}) AS region,
       argMaxIf(toString(e.city), e.timestamp, ${browser}) AS city, argMaxIf(toString(e.session_browser), e.timestamp, ${browser}) AS browser,
       argMaxIf(toString(e.session_os), e.timestamp, ${browser}) AS os, argMaxIf(toString(e.session_device), e.timestamp, ${browser}) AS device,
       argMaxIf(toString(e.url_path), e.timestamp, e.event = ${p.string(PAGEVIEW_EVENT)}) AS current_page,
       argMinIf(${SOURCE}, e.timestamp, e.is_session_entry = 1) AS first_source, argMinIf(toString(e.session_landing_page), e.timestamp, e.is_session_entry = 1) AS first_landing,
       arraySum(x -> x.2, groupUniqArrayIf((e.order_id, ${revenueAmount(site)}), e.order_id != '')) AS revenue`,
        ),
      ),
      { cacheSeconds: 10, executionSeconds: 30 },
    ),
    deps.clickhouse.run<BrowserRow>(
      tenantQuery(
        site,
        sql`SELECT distinct_id AS id, min(ts) AS first_seen, argMin(browser, ts) AS browser, argMin(os, ts) AS os, argMin(device, ts) AS device FROM (${personRows(
          pid,
          sql`e.distinct_id AS distinct_id, e.timestamp AS ts, toString(e.session_browser) AS browser, toString(e.session_os) AS os, toString(e.session_device) AS device`,
          sql`${ANONYMOUS} AND ${browser}`,
        )}) GROUP BY distinct_id ORDER BY first_seen`,
      ),
      { cacheSeconds: 10, executionSeconds: 30 },
    ),
  ]);
  const row = profile[0];
  if (!row || Number(row.rows) === 0) return null;
  const lastSeen = isoInstant(row.last_seen);
  const online = Date.parse(lastSeen) >= now.getTime() - LIVE_WINDOW_MINUTES * MINUTE_MS;
  const userId = row.user_id || null;
  return {
    id: pid,
    userId,
    anonymousId: row.anon_id || null,
    online,
    lastSeen,
    currentPage: online ? row.current_page || null : null,
    visits: Number(row.visits),
    revenue: Number(row.revenue),
    currency: site.currency,
    latest: { country: row.country, region: row.region, city: row.city, browser: row.browser, os: row.os, device: row.device },
    first: { at: isoInstant(row.first_seen), source: row.first_source, landingPage: row.first_landing },
    browsers: userId
      ? browsers.map((browser) => ({ id: browser.id, firstSeen: isoInstant(browser.first_seen), browser: browser.browser, os: browser.os, device: browser.device }))
      : [],
  };
}

interface EventRow {
  readonly id: string;
  readonly session_id: string;
  readonly distinct_id: string;
  readonly anonymous: number | string;
  readonly at: string;
  readonly name: string;
  readonly origin: "browser" | "server";
  readonly path: string;
  readonly entry: number | string;
  readonly source: string;
  readonly goal: number | string;
  readonly properties: string;
  readonly revenue: string;
  readonly currency: string;
  readonly order_id: string;
}

/**
 * A person's events, newest first, `TIMELINE_PAGE` at a time. A session's entry comes as two
 * events: the entry (where the visit came from) and its pageview. identify is not stored as an
 * event, so a login shows where a visit's events switch from the anonymous id to a user id.
 */
export async function visitorTimeline(
  deps: AnalyticsDeps,
  site: SiteHandle,
  pid: string,
  options: { readonly before?: Date | undefined; readonly goals: readonly VisitorGoal[] },
): Promise<VisitorTimeline> {
  const rows = await deps.clickhouse.run<EventRow>(
    tenantQuery(
      site,
      sql`${personRows(
        pid,
        sql`toString(e.event_id) AS id, toString(e.session_id) AS session_id, e.distinct_id AS distinct_id, ${ANONYMOUS} AS anonymous, e.timestamp AS at, toString(e.event) AS name, toString(e.source) AS origin, toString(e.url_path) AS path,
       e.is_session_entry AS entry, ${SOURCE} AS source, ${goalIndex(options.goals)} AS goal, toJSONString(e.properties) AS properties,
       toString(e.revenue) AS revenue, toString(e.currency) AS currency, e.order_id AS order_id`,
        options.before ? sql`e.timestamp < ${p.instant(options.before)}` : undefined,
      )}
ORDER BY e.timestamp DESC, e.event_id DESC
LIMIT ${raw(String(TIMELINE_PAGE + 1))}`,
    ),
    { cacheSeconds: 10, executionSeconds: 30 },
  );
  const page = rows.slice(0, TIMELINE_PAGE);
  const logins = loginsOf(page);
  const events = page.flatMap((row): VisitorEvent[] => {
    const at = isoInstant(row.at);
    const goal = Number(row.goal);
    const base = {
      at,
      name: row.name,
      path: row.path || null,
      goal: goal > 0 ? (options.goals[goal - 1]?.name ?? null) : null,
      source: null,
      origin: row.origin,
      properties: JSON.parse(row.properties) as Record<string, unknown>,
      revenue: row.order_id ? { amount: Number(row.revenue), currency: row.currency, orderId: row.order_id } : null,
    };
    const kind: VisitorEvent["kind"] = base.goal !== null ? "goal" : row.name === PAGEVIEW_EVENT ? "pageview" : "event";
    const shown: VisitorEvent[] = [{ ...base, id: row.id, kind }];
    if (logins.has(row.id)) shown.push({ ...base, id: `${row.id}:identify`, kind: "identify", name: row.distinct_id, goal: null, properties: {}, revenue: null });
    if (Number(row.entry) === 1) shown.push({ ...base, id: `${row.id}:entry`, kind: "entry", goal: null, source: row.source, properties: {}, revenue: null });
    return shown;
  });
  return { events, next: rows.length > TIMELINE_PAGE ? isoInstant(page.at(-1)!.at) : null };
}

/** The events (newest first) where a visit's events turn from an anonymous id to a user id. */
function loginsOf(rows: readonly EventRow[]): ReadonlySet<string> {
  const logins = new Set<string>();
  const previous = new Map<string, boolean>();
  for (const row of [...rows].reverse()) {
    const anonymous = Number(row.anonymous) === 1;
    if (previous.get(row.session_id) === true && !anonymous) logins.add(row.id);
    previous.set(row.session_id, anonymous);
  }
  return logins;
}
