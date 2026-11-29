/**
 * Links: the rules for codes, destinations and UTM, the edge copy the link Worker redirects
 * from, and the safety check every destination passes. The actions in actions/links.ts are the
 * only writers of links; this module holds what they and the minute sweep share.
 */
export {
  activeLinkDomain,
  addLinkDomain,
  type DnsRecord,
  hostnameHolder,
  LINK_DOMAIN_PENDING_DAYS,
  linkDomainOf,
  type LinkDomainView,
  RECHECK,
  refreshLinkDomain,
  removeLinkDomain,
  sweepLinkDomains,
  viewOf,
} from "./domains.js";
export { publishLinks, publishPendingLinks, publishSiteCodes, routeOf, unpublishLink } from "./edge.js";
export {
  allowedHost,
  cleanTags,
  cleanUtm,
  CUSTOM_DOMAIN_TARGET,
  isReservedSiteCode,
  type LinkDomainProblem,
  parseLinkDomain,
  LINK_CODE,
  parseDestination,
  randomCode,
  SHORT_DOMAIN,
  shortBase,
  shortUrl,
  SITE_CODE,
  siteCodeCandidates,
  slug,
  targetUrl,
} from "./rules.js";
export { bareDomain, destinationUrl, normalizeUtmValue, type Utm, UTM_FIELDS, type UtmField, utmUrl } from "./utm.js";
export {
  cloudflareHostnames,
  type CustomHostname,
  type CustomHostnames,
  HostnameRefused,
  type Ownership,
  HostnamesUnavailable,
  simulatedHostnames,
  stateOf,
  unavailableHostnames,
} from "./hostnames.js";
export { type LinkSafety, type SafetyVerdict, unconfiguredSafety, webRiskSafety } from "./safety.js";
