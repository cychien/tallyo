import type { SiteHandle } from "../tenancy/index.js";
import { dimensionExpr } from "./compile/predicates.js";
import { p, SITE_PARAM, type Sql, sql, tenantQuery } from "./compile/sql.js";
import { windowPredicate } from "./compile/source.js";
import type { AnalyticsDeps } from "./engine.js";
import type { DimensionRef, Range } from "./model.js";
import { resolveDimension, resolveRange } from "./resolve.js";

/**
 * What a site's data contains, so the UI's pickers and an agent can build valid filters, goals
 * and steps without guessing: event names, property keys, and the top values of a dimension.
 * Each is one cheap tenant query over the range, ordered by frequency.
 */

export interface NameCount {
  readonly name: string;
  readonly events: number;
}

async function names(deps: AnalyticsDeps, site: SiteHandle, range: Range, body: (window: Sql) => Sql): Promise<readonly NameCount[]> {
  const window = resolveRange(range, site.timezone, deps.now(), site.history);
  const rows = await deps.clickhouse.run<{ name: string; events: string }>(tenantQuery(site, body(windowPredicate(window))), {
    cacheSeconds: window.live ? 10 : 300,
  });
  return rows.map((row) => ({ name: row.name, events: Number(row.events) }));
}

export function listEventNames(deps: AnalyticsDeps, site: SiteHandle, range: Range): Promise<readonly NameCount[]> {
  return names(
    deps,
    site,
    range,
    (window) => sql`SELECT toString(e.event) AS name, count() AS events FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE ${window} GROUP BY name ORDER BY events DESC, name LIMIT 200`,
  );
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
