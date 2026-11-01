import {
  IN_APP_BROWSER_RULE,
  IN_APP_BROWSERS,
  type InAppBrowser,
  matchesHost,
  TAIWAN_SOURCES,
  UNWANTED_REFERRERS,
} from "./channel-rules.js";
import type { Channel } from "./vocabulary.js";

/**
 * D17 default channel grouping, GA4's manual-tagging rules in order, with D52's Taiwan sources
 * tried first and its in-app browser rule last. Hosts match by suffix on a dot boundary (not
 * umami's substrings, which put get.company.co under t.co). Rule data lives in `channel-rules.ts`.
 * Runs in the collect Worker once per event; a rules change reclassifies new sessions only.
 */
export interface EntryAttribution {
  /** Host of the session's referrer after the unwanted-referrer rule; '' when none or same-site. */
  readonly referrerHost: string;
  /** Registrable domain (eTLD+1) of `referrerHost`; '' when none. */
  readonly referrerDomain: string;
  readonly utm: {
    readonly source: string;
    readonly medium: string;
    readonly campaign: string;
  };
  /** Click ids present on the landing URL (CLICK_ID_PARAMS). */
  readonly clickIds: ReadonlySet<string>;
  /** The in-app browser of the request's user agent (`inAppBrowserOf`), if any. */
  readonly inAppBrowser: InAppBrowser | undefined;
}

export interface ChannelClassification {
  readonly channel: Channel;
  /**
   * The referrer domain stamped on the session: the entry's own, or, under the in-app browser
   * rule, the app's domain (`line.me`, `facebook.com`, `instagram.com`), so the referrer
   * dimension names LINE for a LINE visit that arrived without a Referer.
   */
  readonly referrerDomain: string;
}

export function classifyChannel(entry: EntryAttribution): ChannelClassification {
  // TODO, first match wins (case-insensitive):
  // campaign contains cross-network -> Cross-network
  // paid = medium ~ ^(.*cp.*|ppc|retargeting|paid.*)$ or a paid click id
  // paid && shopping source/campaign -> Paid Shopping; search source -> Paid Search;
  //   social -> Paid Social; video -> Paid Video
  // medium in display/banner/expandable/interstitial/cpm -> Display
  // paid -> Paid Other
  // untagged and referrerHost matches a TAIWAN_SOURCES host -> its channel (D52)
  // shopping -> Organic Shopping; search source or medium = organic -> Organic Search;
  // social source or social medium -> Organic Social; video -> Organic Video; AI assistant -> AI
  // email source/medium -> Email; affiliate -> Affiliates; sms -> SMS; push -> Mobile Push
  // medium referral/app/link or a referrer -> Referral
  // no referrer, no utm, no click id:
  //   IN_APP_BROWSER_RULE && inAppBrowser -> Organic Social, referrerDomain = the app's (D52)
  //   else Direct
  // else Unassigned
  void entry;
  void TAIWAN_SOURCES;
  void IN_APP_BROWSERS;
  void IN_APP_BROWSER_RULE;
  void matchesHost;
  throw new Error("not implemented");
}

/**
 * D51: a referrer host that never counts as a source, so the entry is classified as if it had no
 * referrer: UNWANTED_REFERRERS plus the site's own additions, matched by host suffix.
 */
export function isUnwantedReferrer(host: string, siteAdditions: readonly string[]): boolean {
  return [...UNWANTED_REFERRERS, ...siteAdditions].some((suffix) => matchesHost(host, suffix));
}

/**
 * Registrable domain (eTLD+1) of a URL's host, `www.` dropped: `l.facebook.com` ->
 * `facebook.com`, `news.google.com.tw` -> `google.com.tw`. Uses a bundled public-suffix subset.
 */
export function registrableDomain(url: string): string {
  void url;
  throw new Error("not implemented");
}

/**
 * D16: utm_term if set, else `q`, `query`, `p`, `wd`, `text` of a search-engine referrer when it
 * still carries one. Google organic is mostly empty by design ("not provided").
 */
export function searchKeyword(utmTerm: string, referrer: string): string {
  void utmTerm;
  void referrer;
  throw new Error("not implemented");
}
