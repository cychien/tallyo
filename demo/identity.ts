/**
 * The public demo: one org with one site, the same in every environment, that anyone can browse
 * read-only from the website without signing in. Its rows are created by `ensureDemo` (setup.ts),
 * its events only by the pipeline's demo job (traffic.ts); nothing from the edge reaches it.
 */
export const DEMO_ORG_ID = "org_tallyodemo";
export const DEMO_SITE_ID = "site_tallyodemo";
/** Fixed rather than taken from the `sites.ch_id` sequence, so the pipeline knows it without the app. Far above any sequence value. */
export const DEMO_CH_ID = 2_000_000_000;
export const DEMO_TIMEZONE = "Asia/Taipei";
export const DEMO_CURRENCY = "TWD" as const;

/**
 * The demo reaches the app only through the website's caching proxy (website/worker.ts), which adds
 * `Authorization: Bearer $DEMO_TOKEN`: a secret both Workers hold, so no visitor can skip the cache
 * and load the app directly. Starting with this prefix, Parlor checks it as an API key, before any
 * session cookie. Unset, the demo is off.
 */
export const DEMO_TOKEN_PREFIX = "tly_live_demo_";

/** Where the website's proxy takes the demo's action calls: `<website>/demo/api/actions/<name>`. */
export const DEMO_API_PATH = "/demo/api";

/** What the demo posts to the page framing it once its first page has its data and is drawn. */
export const DEMO_READY_MESSAGE = "tallyo-demo:ready";

/** The URL prefix the app runs the demo under: `/demo/sites/...`. */
export const DEMO_BASEPATH = "/demo";

/** The only actions the demo may call: what the overview, distribution, visitors, sources, funnels and goals pages read. */
export const DEMO_ACTIONS: ReadonlySet<string> = new Set([
  "listMyOrgs",
  "listSites",
  "getSite",
  "siteOrg",
  "getBilling",
  "listGoals",
  "listReports",
  "query",
  "suggestValues",
  "listEventNames",
  "listPropertyKeys",
  "cityCountries",
  "getLiveVisitors",
  "describeQueryModel",
  "listVisitors",
  "getVisitor",
  "visitorEvents",
]);
