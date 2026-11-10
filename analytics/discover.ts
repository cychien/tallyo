import type { SiteHandle } from "../tenancy/index.js";
import { dimensionExpr } from "./compile/predicates.js";
import { p, SITE_PARAM, type Sql, sql, tenantQuery } from "./compile/sql.js";
import { windowPredicate } from "./compile/source.js";
import type { AnalyticsDeps } from "./engine.js";
import type { DimensionRef, Range } from "./model.js";
import { resolveDimension, resolveRange } from "./resolve.js";

/**
 * What a site's data contains, so the UI's pickers and an agent can build valid filters, goals
 * and steps without guessing: event names (with when each was last seen), property keys, and the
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
  /** The name's last event in the range, as an ISO 8601 instant. */
  readonly lastSeenAt: string;
}

export async function listEventNames(deps: AnalyticsDeps, site: SiteHandle, range: Range): Promise<readonly EventNameStats[]> {
  const rows = await inRange<{ name: string; events: string; last: string }>(
    deps,
    site,
    range,
    (window) => sql`SELECT toString(e.event) AS name, count() AS events, max(e.timestamp) AS last FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${window} GROUP BY name ORDER BY events DESC, name LIMIT 200`,
  );
  return rows.map((row) => ({ name: row.name, events: Number(row.events), lastSeenAt: isoInstant(row.last) }));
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
