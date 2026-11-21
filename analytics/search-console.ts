import type { SiteHandle } from "../tenancy/index.js";
import type { AttributionModel } from "./catalog.js";
import { p, SITE_PARAM, sql, tenantQuery } from "./compile/sql.js";
import { type AnalyticsDeps, runQuery } from "./engine.js";
import { type Range, type RankingResult, reportDefinitionSchema } from "./model.js";
import { resolveRange } from "./resolve.js";

/**
 * The Google searches behind a site's organic visits, from its imported Search Console rows: clicks,
 * impressions, click-through rate and average position per query over a range's days. Each query also
 * gets an estimate of the revenue it brought: every landing page's revenue from Google organic visits
 * (under the attribution model) is shared among the queries that sent clicks to it, by those clicks.
 * Search Console counts searches, not visitors, so no visit filter applies but a page's: with
 * `pages`, only searches that landed on those paths count.
 */
export interface SearchKeyword {
  readonly query: string;
  readonly clicks: number;
  readonly impressions: number;
  /** Clicks over impressions; null without impressions. */
  readonly ctr: number | null;
  /** Average position over the impressions, 1 being the top result. */
  readonly position: number | null;
  /** In the site's currency; null when no landing page of the query earned any. */
  readonly revenue: number | null;
}

export interface SearchKeywords {
  readonly rows: readonly SearchKeyword[];
  readonly totals: Omit<SearchKeyword, "query">;
  /** The latest Google day with rows in the range, null when it has none. */
  readonly lastDay: string | null;
  /** The latest Google day with rows at all, null before Google has sent any. */
  readonly latestDay: string | null;
  /** The site-local days the range resolved to. */
  readonly range: { readonly from: string; readonly to: string };
  readonly currency: string;
  /** More queries matched than `limit`. */
  readonly truncated: boolean;
}

export const KEYWORD_SORTS = ["clicks", "impressions", "revenue"] as const;
export type KeywordSort = (typeof KEYWORD_SORTS)[number];

export interface KeywordsRequest {
  readonly range: Range;
  readonly attribution: AttributionModel;
  /** Landing paths to keep, from a page or landing page filter; absent keeps every page. */
  readonly pages?: readonly string[] | undefined;
  readonly sort: KeywordSort;
  readonly limit: number;
}

/** Queries ranked before the revenue sort: the estimate is spread over this many at most. */
const CANDIDATES = 500;

export async function searchKeywords(deps: AnalyticsDeps, site: SiteHandle, request: KeywordsRequest): Promise<SearchKeywords> {
  const window = resolveRange(request.range, site.timezone, deps.now(), site.history);
  const days = sql`r.day BETWEEN toDate(${p.string(window.dates.from)}) AND toDate(${p.string(window.dates.to)})`;
  const pages = request.pages && request.pages.length > 0 ? sql` AND path(r.page) IN ${p.strings(request.pages)}` : sql``;
  const cache = { cacheSeconds: 600 };
  const [queries, pageTotals, latest, revenue] = await Promise.all([
    deps.clickhouse.run<{ query: string; clicks: string; impressions: string; weighted: number; pages: readonly (readonly [string, string])[]; total: string }>(
      tenantQuery(
        site,
        sql`SELECT r.query AS query, sum(r.clicks) AS clicks, sum(r.impressions) AS impressions, sum(r.position * r.impressions) AS weighted,
  sumMap([path(r.page)], [toUInt64(r.clicks)]) AS by_page, arrayZip(by_page.1, by_page.2) AS pages,
  count() OVER () AS total
FROM site_search_console(site_id = ${SITE_PARAM}) AS r
WHERE ${days}${pages}
GROUP BY r.query
ORDER BY ${request.sort === "impressions" ? sql`impressions` : sql`clicks`} DESC, impressions DESC, query
LIMIT ${p.uint32(request.sort === "revenue" ? Math.max(CANDIDATES, request.limit) : request.limit)}`,
      ),
      cache,
    ),
    deps.clickhouse.run<{ page: string; clicks: string; impressions: string; weighted: number; last: string }>(
      tenantQuery(
        site,
        sql`SELECT path(r.page) AS page, sum(r.clicks) AS clicks, sum(r.impressions) AS impressions, sum(r.position * r.impressions) AS weighted, toString(max(r.day)) AS last
FROM site_search_console(site_id = ${SITE_PARAM}) AS r
WHERE ${days}${pages}
GROUP BY page`,
      ),
      cache,
    ),
    deps.clickhouse.run<{ latest: string | null }>(
      tenantQuery(site, sql`SELECT toString(maxOrNull(r.day)) AS latest FROM site_search_console(site_id = ${SITE_PARAM}) AS r`),
      cache,
    ),
    runQuery(deps, site, reportDefinitionSchema.parse({
      range: request.range,
      attribution: request.attribution,
      filters: [
        { dimension: "channel", op: "is", values: ["Organic Search"] },
        { dimension: "referrer", op: "contains", values: ["google."] },
        ...(request.pages && request.pages.length > 0 ? [{ dimension: "landing_page" as const, op: "is" as const, values: [...request.pages] }] : []),
      ],
      report: { kind: "ranking", dimension: "landing_page", metrics: ["revenue"], sort: "revenue", limit: 500 },
    })),
  ]);

  const ranking = revenue as RankingResult;
  const revenueByPage = new Map(ranking.rows.map((row) => [row.value, Number(row.values.revenue ?? 0)]));
  const clicksByPage = new Map(pageTotals.map((row) => [row.page, Number(row.clicks)]));
  const estimate = (byPage: readonly (readonly [string, string])[]): number | null => {
    let sum = 0;
    let earned = false;
    for (const [page, clicks] of byPage) {
      const pageRevenue = revenueByPage.get(page);
      const pageClicks = clicksByPage.get(page) ?? 0;
      if (!pageRevenue || pageClicks === 0) continue;
      earned = true;
      sum += (pageRevenue * Number(clicks)) / pageClicks;
    }
    return earned ? Math.round(sum * 100) / 100 : null;
  };
  const rows = queries.map(
    (row): SearchKeyword => ({
      query: row.query,
      ...measures(Number(row.clicks), Number(row.impressions), row.weighted),
      revenue: estimate(row.pages),
    }),
  );
  if (request.sort === "revenue") rows.sort((a, b) => (b.revenue ?? -1) - (a.revenue ?? -1) || b.clicks - a.clicks);
  const clicks = sum(pageTotals.map((row) => Number(row.clicks)));
  const impressions = sum(pageTotals.map((row) => Number(row.impressions)));
  const earned = [...revenueByPage].filter(([page]) => (clicksByPage.get(page) ?? 0) > 0).map(([, value]) => value);
  return {
    rows: rows.slice(0, request.limit),
    totals: { ...measures(clicks, impressions, sum(pageTotals.map((row) => row.weighted))), revenue: earned.length > 0 ? sum(earned) : null },
    lastDay: pageTotals.reduce<string | null>((last, row) => (last === null || row.last > last ? row.last : last), null),
    latestDay: latest[0]?.latest ?? null,
    range: { from: window.dates.from, to: window.dates.to },
    currency: ranking.meta.currency,
    truncated: Number(queries[0]?.total ?? 0) > request.limit,
  };
}

function measures(clicks: number, impressions: number, weighted: number): Pick<SearchKeyword, "clicks" | "impressions" | "ctr" | "position"> {
  return {
    clicks,
    impressions,
    ctr: impressions > 0 ? clicks / impressions : null,
    position: impressions > 0 ? Math.round((weighted / impressions) * 10) / 10 : null,
  };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
