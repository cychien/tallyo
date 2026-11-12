import type { SiteHandle } from "../tenancy/index.js";
import { windowPredicate } from "./compile/source.js";
import { p, SITE_PARAM, sql, tenantQuery } from "./compile/sql.js";
import type { AnalyticsDeps } from "./engine.js";
import type { Range } from "./model.js";
import { addDays, resolveRange } from "./resolve.js";

/**
 * Counted clicks on a site's tracking links over a range (the link Worker's, not visits): each link's
 * total and its count per local day of the range, days in order. Links without a click are left out.
 */
export interface LinkClicks {
  readonly days: readonly string[];
  readonly links: readonly { readonly id: string; readonly total: number; readonly daily: readonly number[] }[];
}

export async function linkClicks(deps: AnalyticsDeps, site: SiteHandle, range: Range): Promise<LinkClicks> {
  const window = resolveRange(range, site.timezone, deps.now(), site.history);
  const rows = await deps.clickhouse.run<{ link: string; day: string; clicks: string | number }>(
    tenantQuery(
      site,
      sql`SELECT toString(e.link_id) AS link, toString(toDate(e.timestamp, ${p.string(site.timezone)})) AS day, count() AS clicks
FROM site_link_clicks(site_id = ${SITE_PARAM}) AS e
WHERE ${windowPredicate(window)}
GROUP BY link, day`,
    ),
    { cacheSeconds: window.live ? 10 : 300 },
  );
  const days: string[] = [];
  for (let day = window.dates.from; day <= window.dates.to; day = addDays(day, 1)) days.push(day);
  const index = new Map(days.map((day, at) => [day, at]));
  const byLink = new Map<string, number[]>();
  for (const row of rows) {
    const at = index.get(row.day);
    if (at === undefined) continue;
    const daily = byLink.get(row.link) ?? new Array<number>(days.length).fill(0);
    daily[at]! += Number(row.clicks);
    byLink.set(row.link, daily);
  }
  return { days, links: [...byLink].map(([id, daily]) => ({ id, total: daily.reduce((sum, n) => sum + n, 0), daily })) };
}
