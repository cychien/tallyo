/**
 * Links: the rules for codes, destinations and UTM, the edge copy the link Worker redirects
 * from, and the safety check every destination passes. The actions in actions/links.ts are the
 * only writers of links; this module holds what they and the minute sweep share.
 */
export { publishLinks, publishPendingLinks, publishSiteCodes, routeOf } from "./edge.js";
export {
  allowedHost,
  cleanTags,
  cleanUtm,
  isReservedSiteCode,
  LINK_CODE,
  parseDestination,
  randomCode,
  SHORT_DOMAIN,
  shortUrl,
  SITE_CODE,
  siteCodeCandidates,
  slug,
  targetUrl,
} from "./rules.js";
export { bareDomain, destinationUrl, normalizeUtmValue, type Utm, UTM_FIELDS, type UtmField, utmUrl } from "./utm.js";
export { type LinkSafety, type SafetyVerdict, unconfiguredSafety, webRiskSafety } from "./safety.js";
