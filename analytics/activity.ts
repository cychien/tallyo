import type { SiteHandle } from "../tenancy/index.js";
import { p, SITE_PARAM, sql, tenantQuery } from "./compile/sql.js";
import { isoInstant } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";

/**
 * Whether a site's tracking works, for the install check and onboarding's wait for its first
 * visitor, which polls it every few seconds: two narrow reads, never a scan of the site's history.
 */
export interface SiteActivity {
  /** When the latest event was received, as an ISO 8601 instant; null when none arrived in the last 30 days. */
  readonly lastEventAt: string | null;
  /** The earliest retained visit: where it came from and the page it landed on. */
  readonly firstVisit: FirstVisit | null;
}

export interface FirstVisit {
  readonly city: string | null;
  readonly country: string | null;
  readonly page: string | null;
  /** ISO 8601 instant. */
  readonly at: string;
}

const DAY_MS = 86_400_000;

export async function siteActivity(deps: AnalyticsDeps, site: SiteHandle): Promise<SiteActivity> {
  const [lastEventAt, firstVisit] = await Promise.all([lastReceived(deps, site), earliestVisit(deps, site)]);
  return { lastEventAt, firstVisit };
}

/**
 * The latest receipt among the last day's events, else among the last 30 days' for a quiet site with
 * any history, so a site still waiting for its first event costs one read of one day.
 */
async function lastReceived(deps: AnalyticsDeps, site: SiteHandle): Promise<string | null> {
  const recent = await latestReceipt(deps, site, 1);
  if (recent !== null || site.history.firstEventAt === undefined) return recent;
  return latestReceipt(deps, site, 30);
}

async function latestReceipt(deps: AnalyticsDeps, site: SiteHandle, days: number): Promise<string | null> {
  const since = new Date(deps.now().getTime() - days * DAY_MS);
  const [row] = await deps.clickhouse.run<{ last: string | null }>(
    tenantQuery(site, sql`SELECT maxOrNull(e.received_at) AS last FROM site_events(site_id = ${SITE_PARAM}) AS e WHERE e.timestamp >= ${p.instant(since)}`),
    { cacheSeconds: 0 },
  );
  return row?.last ? isoInstant(row.last) : null;
}

/** session_entries is sorted by time within a site, so the earliest entry is read from its first granules. */
async function earliestVisit(deps: AnalyticsDeps, site: SiteHandle): Promise<FirstVisit | null> {
  const [row] = await deps.clickhouse.run<{ at: string; city: string; country: string; page: string }>(
    tenantQuery(
      site,
      sql`SELECT e.timestamp AS at, toString(e.city) AS city, toString(e.country) AS country, toString(e.session_landing_page) AS page
FROM site_session_entries(site_id = ${SITE_PARAM}) AS e ORDER BY e.timestamp LIMIT 1`,
    ),
    { cacheSeconds: 0 },
  );
  if (!row) return null;
  return { city: row.city || null, country: row.country || null, page: row.page || null, at: isoInstant(row.at) };
}
