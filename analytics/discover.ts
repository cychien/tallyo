import type { SiteHandle } from "../tenancy/index.js";
import { isLinkDimension, type LinkDimensionName } from "./catalog.js";
import { dimensionExpr } from "./compile/predicates.js";
import { p, SITE_PARAM, type Sql, sql, tenantQuery } from "./compile/sql.js";
import { windowPredicate } from "./compile/source.js";
import type { AnalyticsDeps } from "./engine.js";
import { EMPTY_LINK_CATALOG } from "./links.js";
import type { DimensionRef, Range } from "./model.js";
import { resolveDimension, resolveRange } from "./resolve.js";

/**
 * What a site's data contains, so the UI's pickers and an agent can build valid filters, goals
 * and steps without guessing: event names (with when each was first and last seen), property keys, and the
 * top values of a dimension.
 * Each is one cheap tenant query over the range, ordered by frequency.
 */

export interface NameCount {
  readonly name: string;
  readonly events: number;
}

function inRange<Row>(deps: AnalyticsDeps, site: SiteHandle, range: Range, body: (window: Sql) => Sql): Promise<readonly Row[]> {
  const window = resolveRange(range, site.timezone, deps.now(), site.history);
  return deps.clickhouse.run<Row>(tenantQuery(site, body(windowPredicate(window))), { cacheSeconds: window.live ? 10 : 300 });
}

async function names(deps: AnalyticsDeps, site: SiteHandle, range: Range, body: (window: Sql) => Sql): Promise<readonly NameCount[]> {
  const rows = await inRange<{ name: string; events: string }>(deps, site, range, body);
  return rows.map((row) => ({ name: row.name, events: Number(row.events) }));
}

export interface EventNameStats extends NameCount {
  /** The name's first event ever, in or before the range, as an ISO 8601 instant. */
  readonly firstSeenAt: string;
  /** The name's last event in the range, as an ISO 8601 instant. */
  readonly lastSeenAt: string;
}

export async function listEventNames(deps: AnalyticsDeps, site: SiteHandle, range: Range): Promise<readonly EventNameStats[]> {
  const rows = await inRange<{ name: string; events: string; first: string; last: string }>(
    deps,
    site,
    range,
    (window) => sql`SELECT n.name AS name, n.events AS events, least(if(f.event = n.name, f.first_event_at, n.first), n.first) AS first, n.last AS last
FROM (
  SELECT toString(e.event) AS name, count() AS events, min(e.timestamp) AS first, max(e.timestamp) AS last FROM site_events(site_id = ${SITE_PARAM}) AS e
  WHERE ${window} GROUP BY name ORDER BY events DESC, name LIMIT 200
) AS n
LEFT JOIN site_event_extents(site_id = ${SITE_PARAM}) AS f ON f.event = n.name
ORDER BY events DESC, name`,
  );
  return rows.map((row) => ({ name: row.name, events: Number(row.events), firstSeenAt: isoInstant(row.first), lastSeenAt: isoInstant(row.last) }));
}

/** A DateTime64 as ClickHouse writes it in JSON (`2026-10-31 04:00:00.000`, UTC), as ISO 8601. */
export function isoInstant(text: string): string {
  return `${text.replace(" ", "T")}Z`;
}

export function listPropertyKeys(deps: AnalyticsDeps, site: SiteHandle, range: Range, event?: string): Promise<readonly NameCount[]> {
  return names(
    deps,
    site,
    range,
    (window) => sql`SELECT arrayJoin(JSONAllPaths(e.properties)) AS name, count() AS events FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${window}${event === undefined ? sql`` : sql` AND e.event = ${p.string(event)}`} GROUP BY name ORDER BY events DESC, name LIMIT 200`,
  );
}

export async function suggestValues(
  deps: AnalyticsDeps,
  site: SiteHandle,
  dimension: DimensionRef,
  range: Range,
  prefix: string,
): Promise<readonly NameCount[]> {
  if (typeof dimension === "string" && isLinkDimension(dimension)) return suggestLinkValues(deps, site, dimension, range, prefix);
  const resolved = resolveDimension(dimension);
  if (resolved.kind === "builtin" && "values" in resolved.spec && resolved.spec.values) {
    const lower = prefix.toLowerCase();
    return resolved.spec.values.filter((value) => value.toLowerCase().startsWith(lower)).map((name) => ({ name, events: 0 }));
  }
  const value = dimensionExpr(resolved);
  return names(
    deps,
    site,
    range,
    (window) => sql`SELECT ${value} AS name, count() AS events FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${window} AND name != '' AND startsWith(lower(name), lower(${p.string(prefix)})) GROUP BY name ORDER BY events DESC, name LIMIT 50`,
  );
}

/**
 * A link dimension's values come from the site's links, each with the events of the visits its links
 * started: a link's id, an owner's id or a tag, matched by `prefix` on what a person reads (the link's
 * or the owner's name, the tag), most events first. Links nobody visited yet are offered too.
 */
async function suggestLinkValues(deps: AnalyticsDeps, site: SiteHandle, dimension: LinkDimensionName, range: Range, prefix: string): Promise<readonly NameCount[]> {
  const [catalog, counts] = await Promise.all([
    deps.links ? deps.links(site) : EMPTY_LINK_CATALOG,
    names(
      deps,
      site,
      range,
      (window) => sql`SELECT toString(e.session_entry_link) AS name, count() AS events FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${window} AND e.session_entry_link != '' GROUP BY name`,
    ),
  ]);
  const eventsOf = new Map(counts.map((row) => [row.name, row.events]));
  const lower = prefix.toLowerCase();
  const totals = new Map<string, { readonly label: string; events: number }>();
  const add = (value: string, label: string, events: number) => {
    if (value === "" || !label.toLowerCase().startsWith(lower)) return;
    const entry = totals.get(value) ?? { label, events: 0 };
    entry.events += events;
    totals.set(value, entry);
  };
  for (const link of catalog.links) {
    const events = eventsOf.get(link.id) ?? 0;
    if (dimension === "link") add(link.id, link.name, events);
    else for (const tag of link.tags) add(tag, tag, events);
  }
  return [...totals.entries()]
    .sort((a, b) => b[1].events - a[1].events || a[1].label.localeCompare(b[1].label))
    .slice(0, 50)
    .map(([name, entry]) => ({ name, events: entry.events }));
}

/** The country each city was seen in most over a range: a city's name alone does not say where it is. */
export async function cityCountries(deps: AnalyticsDeps, site: SiteHandle, range: Range, cities: readonly string[]): Promise<Readonly<Record<string, string>>> {
  if (cities.length === 0) return {};
  const rows = await inRange<{ city: string; country: string }>(
    deps,
    site,
    range,
    (window) => sql`SELECT toString(e.city) AS city, toString(topK(1)(e.country)[1]) AS country FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${window} AND has(${p.strings(cities)}, toString(e.city)) AND e.country != '' GROUP BY city`,
  );
  return Object.fromEntries(rows.map((row) => [row.city, row.country]));
}
