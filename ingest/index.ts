/**
 * The ingest contract: what browsers and servers send, what the queue carries, what KV holds for
 * the collector, and the pure rules applied on the way (screening, channel, session, identity).
 * Environment-neutral TypeScript, compiled into the app, both Workers and the browser script.
 */
export {
  type ChannelClassification,
  categoryOfHost,
  classifyChannel,
  type EntryAttribution,
  hostOf,
  isUnwantedReferrer,
  registrableDomain,
  searchKeyword,
} from "./channel.js";
export { inAppBrowserOf, type InAppBrowser, UNWANTED_REFERRERS } from "./channel-rules.js";
export { EMAIL_KEY_PREFIX, emailKey, hashEmail, normalizeEmail } from "./email.js";
export { type EdgeSiteConfig, parseIngestKey, siteConfigKey } from "./edge-config.js";
export { pageviewCounts, type PageRules, pathPatternMatches } from "./paths.js";
export {
  isLinkClickMessage,
  LINK_ID,
  LINK_PARAM,
  type LinkClickMessage,
  type LinkHost,
  linkHostKey,
  linkIdOf,
  type LinkNamespace,
  linkNamespaceKey,
  type LinkRoute,
  linkRouteKey,
  SHORT_DOMAIN,
} from "./link-routes.js";
export {
  decodeEnvelope,
  type Geo,
  type IdentifyEvent,
  type IngestEnvelope,
  type IngestEvent,
  type SessionStamp,
  type TrackedEvent,
} from "./envelope.js";
export {
  type IdentityLink,
  identityLinks,
  type IdentitySignal,
  type IdentityStrength,
  type KnownIdentities,
  overrideVersion,
  personKeyAtIngest,
} from "./identity.js";
export { fromBrowser, fromServer } from "./normalize.js";
export { isBotRequest, type RequestFacts, screen, type ScreenVerdict } from "./screen.js";
export {
  type EntryTags,
  nextSession,
  pageTagsOf,
  type PageTags,
  SESSION_IDLE_MS,
  SESSION_MAX_MS,
  type SessionState,
} from "./session.js";
export { BROWSER_NAMES, type ClientStamp, clientOf, DEVICE_CLASSES, type DeviceClass, OS_NAMES } from "./user-agent.js";
export * from "./vocabulary.js";
export {
  type BrowserEvent,
  type BrowserPayload,
  browserPayloadSchema,
  type Revenue,
  type ServerEvent,
  type ServerIngestReply,
  type ServerPayload,
  serverPayloadSchema,
} from "./wire.js";
export { addDays, CALENDAR_FROM, CALENDAR_TO, type CalendarInterval, calendarIntervals, localDate, localMidnight, offsetMs } from "./calendar.js";
