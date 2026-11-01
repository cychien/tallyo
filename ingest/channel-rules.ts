import type { Channel } from "./vocabulary.js";

/**
 * Rule data for `classifyChannel` and the unwanted-referrer rule, kept apart from the logic so a
 * list change is a data change. Hosts match by suffix on a dot boundary (`matchesHost`), because a
 * registrable domain is too coarse here: `pay.line.me` is a payment gateway while `line.me` is LINE
 * itself, and `accounts.google.com` is a login while `google.com` is search. The GA4-derived
 * source lists (search, social, video, shopping, AI; adapted from umami, MIT) are added with the
 * implementation.
 */

/**
 * D51: referrers that never count as a source, built in so owners never need to configure them;
 * a site's `unwantedReferrers` setting extends the list. Payment gateways and login providers
 * send the visitor back mid-purchase or mid-login. Whether each Taiwan gateway's return actually
 * carries a Referer is checked in phase 1 (A22); the list holds them either way.
 */
export const UNWANTED_REFERRERS = [
  // Taiwan payment gateways
  "ecpay.com.tw",
  "newebpay.com",
  "spgateway.com",
  "pay.line.me",
  "jkopay.com",
  "payuni.com.tw",
  "ezpay.com.tw",
  "opay.tw",
  "tappaysdk.com",
  // global payment gateways
  "paypal.com",
  "stripe.com",
  "adyen.com",
  // login providers
  "accounts.google.com",
  "access.line.me",
  "appleid.apple.com",
  "login.microsoftonline.com",
  "login.live.com",
  "auth0.com",
] as const;

/** D52: Taiwan sources classified explicitly, before the generic lists. */
export const TAIWAN_SOURCES: readonly { readonly host: string; readonly channel: Channel }[] = [
  { host: "line.me", channel: "Organic Social" },
  { host: "lin.ee", channel: "Organic Social" },
  { host: "ptt.cc", channel: "Organic Social" },
  { host: "dcard.tw", channel: "Organic Social" },
  { host: "threads.net", channel: "Organic Social" },
  { host: "threads.com", channel: "Organic Social" },
  { host: "mobile01.com", channel: "Organic Social" },
  // link shims: l.facebook.com, lm.facebook.com, l.instagram.com
  { host: "facebook.com", channel: "Organic Social" },
  { host: "instagram.com", channel: "Organic Social" },
  { host: "search.yahoo.com", channel: "Organic Search" },
];

/**
 * D52: in-app browsers that open links without a Referer. A visit from one with no referrer and
 * no tags is Organic Social from that app instead of Direct, when IN_APP_BROWSER_RULE is on.
 */
export const IN_APP_BROWSERS = [
  { app: "line", userAgent: / Line\//, referrerDomain: "line.me" },
  { app: "facebook", userAgent: /FBAN\/|FBAV\//, referrerDomain: "facebook.com" },
  { app: "instagram", userAgent: / Instagram /, referrerDomain: "instagram.com" },
] as const;
export type InAppBrowser = (typeof IN_APP_BROWSERS)[number]["app"];

/**
 * Off until phase 1's device test confirms that LINE, Facebook and Instagram in-app browsers
 * really arrive with an empty referrer (D52); the test is named in workers/collect/collect.spec.ts.
 */
export const IN_APP_BROWSER_RULE = false;

/** `host` is `suffix` or a subdomain of it. */
export function matchesHost(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`);
}

/** The in-app browser a user agent belongs to, if any. */
export function inAppBrowserOf(userAgent: string): InAppBrowser | undefined {
  return IN_APP_BROWSERS.find((browser) => browser.userAgent.test(userAgent))?.app;
}
