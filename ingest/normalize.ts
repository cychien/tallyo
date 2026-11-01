import type { EdgeSiteConfig } from "./edge-config.js";
import type { Geo, IngestEnvelope, IngestEvent } from "./envelope.js";
import type { BrowserPayload, ServerEvent, ServerPayload } from "./wire.js";

/**
 * Wire payloads -> one queue envelope. Pure but for Web Crypto: time, ids, geo and the user agent
 * come in as arguments, so the collector's behavior is unit-testable without a Worker. Async only
 * because hashing an email address is (ingest/email.ts).
 *
 * Browser events: timestamp = receivedAt - (payload.now - event.ts), clamped to [receivedAt - 24 h,
 * receivedAt] (the client clock's offset is not trusted, its elapsed time is, so a payload the
 * script resent after a 503 keeps the event's true time); the session stamp is derived from the
 * event's `entry` (channel via classifyChannel, referrer domain, utm, keyword, landing path) and
 * the request's in-app browser, identical for every event of a session because both are. A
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
  void payload;
  void config;
  void receivedAt;
  void geo;
  void userAgent;
  throw new Error("not implemented");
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
  void payload;
  void config;
  void receivedAt;
  void newEventId;
  throw new Error("not implemented");
}

export async function serverEventToIngest(
  event: ServerEvent,
  receivedAt: Date,
  newEventId: () => string,
): Promise<IngestEvent | { readonly rejected: string }> {
  void event;
  void receivedAt;
  void newEventId;
  throw new Error("not implemented");
}
