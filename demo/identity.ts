import type { Locale } from "../i18n/index.js";

/**
 * The public demo: one store per language, each its own org with one site, the same in every
 * environment, that anyone can browse read-only from the website without signing in. A reader sees
 * the store of the language they read in (stores/), with places, sources, prices and campaigns of
 * its own market. Rows are created by `ensureDemo` (setup.ts), events only by the pipeline's demo
 * job (traffic.ts); nothing from the edge reaches them.
 */
export interface DemoIdentity {
  readonly locale: Locale;
  readonly orgId: string;
  readonly siteId: string;
  /** Fixed rather than taken from the `sites.ch_id` sequence, so the pipeline knows it without the app. Far above any sequence value. */
  readonly chId: number;
  /** Appended to DEMO_TOKEN for the store's own key: each demo org is reached by a credential bound to it alone. */
  readonly tokenSuffix: string;
}

export const DEMOS: Readonly<Record<Locale, DemoIdentity>> = {
  "zh-TW": { locale: "zh-TW", orgId: "org_tallyodemo", siteId: "site_tallyodemo", chId: 2_000_000_000, tokenSuffix: "" },
  "zh-CN": { locale: "zh-CN", orgId: "org_tallyodemocn", siteId: "site_tallyodemocn", chId: 2_000_000_001, tokenSuffix: "_zhcn" },
  en: { locale: "en", orgId: "org_tallyodemoen", siteId: "site_tallyodemoen", chId: 2_000_000_002, tokenSuffix: "_en" },
};

export const DEMO_CH_IDS: ReadonlySet<number> = new Set(Object.values(DEMOS).map((demo) => demo.chId));

/** How far back each store's history reaches: enough for a 30-day range and the period before it, and kept to that by retention, so the demos stay small. */
export const DEMO_HISTORY_DAYS = 60;

/** The token the website's proxy sends for a store, derived from the one DEMO_TOKEN both Workers hold. */
export function demoTokenFor(token: string, locale: Locale): string {
  return `${token}${DEMOS[locale].tokenSuffix}`;
}

/**
 * The demo reaches the app only through the website's caching proxy (website/worker.ts), which adds
 * `Authorization: Bearer $DEMO_TOKEN`: a secret both Workers hold, so no visitor can skip the cache
 * and load the app directly. Starting with this prefix, Parlor checks it as an API key, before any
 * session cookie. Unset, the demo is off.
 */
export const DEMO_TOKEN_PREFIX = "tly_live_demo_";

/** Where the website's proxy takes the demo's action calls: `<website>/demo/api/<locale>/actions/<name>` (`/demo/api/actions/<name>` is zh-TW's, from before there were others). */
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
