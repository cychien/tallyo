import {
  IN_APP_BROWSERS,
  type InAppBrowser,
  matchesHost,
  MULTI_LABEL_SUFFIXES,
  SOURCE_BRANDS,
  SOURCE_HOSTS,
  SOURCE_NAME_DOMAINS,
  SOURCE_NAMES,
  type SourceCategory,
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
   * The source domain stamped on the session: the referrer's, else the in-app browser's app
   * (`line.me`), else the domain a well-known `utm_source` names (`reddit` -> `reddit.com`), so a
   * visit that arrived without a Referer still names its platform.
   */
  readonly referrerDomain: string;
}

export function classifyChannel(entry: EntryAttribution): ChannelClassification {
  const channel = channelOf(entry);
  const inAppDomain = IN_APP_BROWSERS.find((browser) => browser.app === entry.inAppBrowser)?.referrerDomain;
  return {
    channel: channel === "Direct" && inAppDomain ? "Organic Social" : channel,
    referrerDomain: entry.referrerDomain || inAppDomain || domainOfSourceName(entry.utm.source),
  };
}

const HOSTNAME = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

function domainOfSourceName(utmSource: string): string {
  const source = utmSource.trim().toLowerCase();
  return SOURCE_NAME_DOMAINS[source] ?? (HOSTNAME.test(source) ? domainOfHost(source) : "");
}

const PAID_MEDIUM = /^(.*cp.*|ppc|retargeting|paid.*)$/;
const SHOP_CAMPAIGN = /^(.*(([^a-df-z]|^)shop|shopping).*)$/;
const DISPLAY_MEDIUMS = new Set(["display", "banner", "expandable", "interstitial", "cpm"]);
const SOCIAL_MEDIUMS = new Set(["social", "social-network", "social-media", "sm", "social network", "social media"]);
const PAID_SEARCH_CLICK_IDS = ["gclid", "gbraid", "wbraid", "msclkid", "yclid"];
const PAID_SOCIAL_CLICK_IDS = ["ttclid", "twclid", "li_fat_id"];

function channelOf(entry: EntryAttribution): Channel {
  const source = entry.utm.source.trim().toLowerCase();
  const medium = entry.utm.medium.trim().toLowerCase();
  const campaign = entry.utm.campaign.trim().toLowerCase();
  const host = entry.referrerHost.toLowerCase();
  const tagged = source !== "" || medium !== "" || campaign !== "";
  const category = source !== "" ? categoryOfSource(source) : host !== "" ? categoryOfHost(host) : undefined;
  const has = (ids: readonly string[]) => ids.some((id) => entry.clickIds.has(id));

  if (campaign.includes("cross-network")) return "Cross-network";
  const paid = PAID_MEDIUM.test(medium);
  if (paid) {
    if (category === "shopping" || SHOP_CAMPAIGN.test(campaign)) return "Paid Shopping";
    if (category === "search") return "Paid Search";
    if (category === "social") return "Paid Social";
    if (category === "video") return "Paid Video";
  }
  if (!tagged && has(PAID_SEARCH_CLICK_IDS)) return "Paid Search";
  if (!tagged && has(PAID_SOCIAL_CLICK_IDS)) return "Paid Social";
  if (!tagged && host === "" && entry.clickIds.has("fbclid")) return "Organic Social";
  if (DISPLAY_MEDIUMS.has(medium) || (!tagged && entry.clickIds.has("dclid"))) return "Display";
  if (paid) return "Paid Other";
  if (!tagged && host !== "") {
    const taiwan = TAIWAN_SOURCES.find((rule) => matchesHost(host, rule.host));
    if (taiwan) return taiwan.channel;
  }
  if (category === "shopping" || SHOP_CAMPAIGN.test(campaign)) return "Organic Shopping";
  if (category === "search" || medium === "organic") return "Organic Search";
  if (category === "social" || SOCIAL_MEDIUMS.has(medium)) return "Organic Social";
  if (category === "video" || medium.includes("video")) return "Organic Video";
  if (category === "ai") return "AI";
  if (category === "email" || SOURCE_NAMES.email.includes(medium)) return "Email";
  if (medium === "affiliate") return "Affiliates";
  if (source === "sms" || medium === "sms") return "SMS";
  if (medium.endsWith("push") || medium.includes("mobile") || medium.includes("notification") || source === "firebase") {
    return "Mobile Push";
  }
  if (medium === "referral" || medium === "app" || medium === "link" || host !== "") return "Referral";
  if (!tagged && entry.clickIds.size === 0) return "Direct";
  if (source === "(direct)" && (medium === "" || medium === "(none)" || medium === "(not set)")) return "Direct";
  return "Unassigned";
}

const CATEGORIES = Object.keys(SOURCE_HOSTS) as SourceCategory[];

/** The source category of a referrer host: the longest matching host suffix, else a brand's registrable domain. */
export function categoryOfHost(host: string): SourceCategory | undefined {
  let best: { category: SourceCategory; length: number } | undefined;
  for (const category of CATEGORIES) {
    for (const suffix of SOURCE_HOSTS[category]) {
      if (matchesHost(host, suffix) && (!best || suffix.length > best.length)) best = { category, length: suffix.length };
    }
  }
  if (best) return best.category;
  const brand = domainOfHost(host).split(".")[0] ?? "";
  return CATEGORIES.find((category) => SOURCE_BRANDS[category]?.includes(brand));
}

function categoryOfSource(source: string): SourceCategory | undefined {
  return (
    CATEGORIES.find((category) => SOURCE_NAMES[category].includes(source)) ??
    (source.includes(".") ? categoryOfHost(source.replace(/^www\./, "")) : undefined)
  );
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
  const host = hostOf(url);
  return host === "" ? "" : domainOfHost(host);
}

/** Lowercased host of a URL without `www.`; '' when it does not parse or has no host. */
export function hostOf(url: string): string {
  if (url === "") return "";
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  } catch {
    return "";
  }
}

function domainOfHost(host: string): string {
  const bare = host.replace(/^www\./, "");
  if (/^[0-9.]+$/.test(bare) || bare.includes(":") || bare.startsWith("[")) return bare;
  const labels = bare.split(".");
  if (labels.length <= 2) return bare;
  const lastTwo = labels.slice(-2).join(".");
  return MULTI_LABEL_SUFFIXES.has(lastTwo) ? labels.slice(-3).join(".") : lastTwo;
}

/**
 * D16: utm_term if set, else `q`, `query`, `p`, `wd`, `text` of a search-engine referrer when it
 * still carries one. Google organic is mostly empty by design ("not provided").
 */
export function searchKeyword(utmTerm: string, referrer: string): string {
  const term = utmTerm.trim();
  if (term !== "") return term;
  const host = hostOf(referrer);
  if (host === "" || categoryOfHost(host) !== "search") return "";
  const params = new URL(referrer).searchParams;
  for (const name of SEARCH_KEYWORD_PARAMS) {
    const value = params.get(name)?.trim();
    if (value) return value.slice(0, 200);
  }
  return "";
}

const SEARCH_KEYWORD_PARAMS = ["q", "query", "p", "wd", "word", "text"];
