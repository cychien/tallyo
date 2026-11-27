import {
  classifyChannel,
  hostOf,
  isUnwantedReferrer,
  registrableDomain,
  searchKeyword,
} from "./channel.js";
import { inAppBrowserOf } from "./channel-rules.js";
import { linkIdOf } from "./link-routes.js";
import { type ClientStamp, clientOf } from "./user-agent.js";
import type { EdgeSiteConfig } from "./edge-config.js";
import { emailKey, hashEmail } from "./email.js";
import type { Geo, IngestEnvelope, IngestEvent, SessionStamp, TrackedEvent } from "./envelope.js";
import { pageTitleOf } from "./page-title.js";
import { CLICK_ID_PARAMS, EMAIL_PROPERTY, IDENTIFY_EVENT, PAGEVIEW_EVENT } from "./vocabulary.js";
import type { BrowserEvent, BrowserPayload, Revenue, ServerEvent, ServerPayload } from "./wire.js";

/**
 * Wire payloads -> one queue envelope. Pure but for Web Crypto: time, ids, geo and the user agent
 * come in as arguments, so the collector's behavior is unit-testable without a Worker. Async only
 * because hashing an email address is (ingest/email.ts).
 *
 * Browser events: timestamp = receivedAt - (payload.now - event.ts), clamped to [receivedAt - 24 h,
 * receivedAt] (the client clock's offset is not trusted, its elapsed time is, so a payload the
 * script resent after a 503 keeps the event's true time); the session stamp is derived from the
 * event's `entry` (channel via classifyChannel, referrer domain, utm, keyword, landing path, link) and
 * the request's user agent (in-app browser, browser, OS, device), identical for every event of a session because both are. A
 * referrer on the site's own hostname, or one `isUnwantedReferrer` names (built-in gateways and
 * logins plus `config.unwantedReferrers`, D51), counts as none.
 * `email_hash` becomes the event's `emailKey`; an `email` property that still arrived raw is
 * hashed the same way and removed (D53).
 * `$identify` becomes an IdentifyEvent and is not stored as an event row.
 */
export async function fromBrowser(
  payload: BrowserPayload,
  config: EdgeSiteConfig,
  receivedAt: Date,
  geo: Geo | null,
  userAgent: string,
): Promise<IngestEnvelope> {
  const received = receivedAt.getTime();
  const inAppBrowser = inAppBrowserOf(userAgent);
  const client = clientOf(userAgent);
  const events: IngestEvent[] = [];
  for (const event of payload.events) {
    const at = Math.min(received, Math.max(received - BROWSER_MAX_AGE_MS, received - (payload.now - event.ts)));
    const timestamp = new Date(at).toISOString();
    if (event.name === IDENTIFY_EVENT) {
      if (event.anon_id !== undefined && event.anon_id !== event.distinct_id) {
        events.push({ kind: "identify", anonId: event.anon_id, userId: event.distinct_id, timestamp });
      }
      continue;
    }
    const url = new URL(event.url);
    const { properties, emailKey: hashedKey } = await withoutEmail(event.properties);
    const key = event.email_hash !== undefined ? emailKey(event.email_hash) : hashedKey;
    events.push({
      kind: "track",
      eventId: event.id,
      name: event.name,
      timestamp,
      distinctId: event.distinct_id,
      session: sessionStampOf(event, url.hostname.toLowerCase(), config, inAppBrowser, client),
      hostname: url.hostname.toLowerCase(),
      path: url.pathname,
      title: event.name === PAGEVIEW_EVENT ? pageTitleOf(event.title) : undefined,
      properties,
      emailKey: key,
      anonId: event.anon_id,
      revenue: revenueOf(event.revenue),
    });
  }
  return {
    v: 1,
    site: { chId: config.chId, currency: config.currency },
    receivedAt: receivedAt.toISOString(),
    source: "browser",
    geo,
    events,
  };
}

const BROWSER_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const SERVER_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SERVER_MAX_AHEAD_MS = 5 * 60 * 1000;

function sessionStampOf(
  event: BrowserEvent,
  pageHost: string,
  config: EdgeSiteConfig,
  inAppBrowser: ReturnType<typeof inAppBrowserOf>,
  client: ClientStamp,
): SessionStamp {
  const landing = parseLanding(event.entry.landing);
  const referrerHost = hostOf(event.entry.referrer);
  const counts =
    referrerHost !== "" &&
    referrerHost !== pageHost.replace(/^www\./, "") &&
    !isUnwantedReferrer(referrerHost, config.unwantedReferrers);
  const referrer = counts ? event.entry.referrer : "";
  const utm = {
    source: landing.params.get("utm_source")?.trim() ?? "",
    medium: landing.params.get("utm_medium")?.trim() ?? "",
    campaign: landing.params.get("utm_campaign")?.trim() ?? "",
    content: landing.params.get("utm_content")?.trim() ?? "",
    term: landing.params.get("utm_term")?.trim() ?? "",
  };
  const clickIds = new Set(CLICK_ID_PARAMS.filter((name) => (landing.params.get(name) ?? "") !== ""));
  const referrerDomain = registrableDomain(referrer);
  const classified = classifyChannel({
    referrerHost: counts ? referrerHost : "",
    referrerDomain,
    utm,
    clickIds,
    inAppBrowser,
  });
  return {
    id: event.session_id,
    isEntry: event.session_entry,
    channel: classified.channel,
    referrerDomain: classified.referrerDomain,
    utm,
    keyword: searchKeyword(utm.term, referrer),
    landingPage: landing.path,
    link: linkIdOf(landing.params),
    client,
  };
}

function parseLanding(landing: string): { readonly path: string; readonly params: URLSearchParams } {
  const queryAt = landing.indexOf("?");
  const path = (queryAt === -1 ? landing : landing.slice(0, queryAt)) || "/";
  return { path, params: new URLSearchParams(queryAt === -1 ? "" : landing.slice(queryAt + 1)) };
}

async function withoutEmail(
  properties: Readonly<Record<string, string | number | boolean>> | undefined,
): Promise<{ readonly properties: Record<string, string | number | boolean>; readonly emailKey: string | undefined }> {
  const { [EMAIL_PROPERTY]: raw, ...rest } = properties ?? {};
  const hash = typeof raw === "string" ? await hashEmail(raw) : undefined;
  return { properties: rest, emailKey: hash === undefined ? undefined : emailKey(hash) };
}

function revenueOf(revenue: Revenue | undefined): TrackedEvent["revenue"] {
  return revenue && { orderId: revenue.order_id, amount: revenue.amount, currency: revenue.currency };
}

/**
 * Server events keep their own timestamp within [-7 d, +5 min] of receipt and get a minted event
 * id when they bring none. Their session is `{ inherit: true, sessionId? }`: the pipeline stamps
 * it from the visitor's session (A16), along with geo. An `email` property is hashed into the
 * event's `emailKey` and removed before the envelope exists (D53).
 */
export async function fromServer(
  payload: ServerPayload,
  config: EdgeSiteConfig,
  receivedAt: Date,
  newEventId: () => string,
): Promise<{
  readonly envelope: IngestEnvelope | undefined;
  readonly rejected: readonly { readonly index: number; readonly reason: string }[];
}> {
  const events: IngestEvent[] = [];
  const rejected: { index: number; reason: string }[] = [];
  for (const [index, event] of payload.events.entries()) {
    const result = await serverEventToIngest(event, receivedAt, newEventId);
    if ("rejected" in result) rejected.push({ index, reason: result.rejected });
    else events.push(result);
  }
  const envelope: IngestEnvelope | undefined =
    events.length === 0
      ? undefined
      : {
          v: 1,
          site: { chId: config.chId, currency: config.currency },
          receivedAt: receivedAt.toISOString(),
          source: "server",
          geo: null,
          events,
        };
  return { envelope, rejected };
}

export async function serverEventToIngest(
  event: ServerEvent,
  receivedAt: Date,
  newEventId: () => string,
): Promise<IngestEvent | { readonly rejected: string }> {
  const received = receivedAt.getTime();
  const at = event.timestamp === undefined ? received : Date.parse(event.timestamp);
  if (at < received - SERVER_MAX_AGE_MS || at > received + SERVER_MAX_AHEAD_MS) {
    return { rejected: "timestamp_out_of_range" };
  }
  const timestamp = new Date(at).toISOString();
  if (event.name === IDENTIFY_EVENT) {
    if (event.anon_id === undefined) return { rejected: "identify_needs_anon_id" };
    if (event.anon_id === event.distinct_id) return { rejected: "identify_same_id" };
    return { kind: "identify", anonId: event.anon_id, userId: event.distinct_id, timestamp };
  }
  const url = event.url === undefined ? undefined : new URL(event.url);
  const { properties, emailKey: key } = await withoutEmail(event.properties);
  return {
    kind: "track",
    eventId: event.event_id ?? newEventId(),
    name: event.name,
    timestamp,
    distinctId: event.distinct_id,
    session: { inherit: true, sessionId: event.session_id },
    hostname: url?.hostname.toLowerCase() ?? "",
    path: url?.pathname ?? "",
    properties,
    emailKey: key,
    anonId: event.anon_id,
    revenue: revenueOf(event.revenue),
  };
}
