/**
 * Tracking links: the rules for codes and destinations, the edge copy the link Worker redirects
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
export { type LinkSafety, type SafetyVerdict, unconfiguredSafety, webRiskSafety } from "./safety.js";
