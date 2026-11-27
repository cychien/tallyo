import type { ClientStamp } from "./user-agent.js";
import type { Channel, Currency } from "./vocabulary.js";

/**
 * One queue message: what the collect Worker accepted from one request, validated, screened,
 * classified and geo-stamped. The pipeline trusts it. It holds no IP address (A18): the visitor's
 * IP exists only in the collect Worker's memory while it screens the request. It holds no email
 * address either (D53): only the hash, as an email key.
 *
 * Versioned: the pipeline decodes every version it has ever been sent, because a queue can hold
 * messages for up to 14 days across a deploy.
 */
export interface IngestEnvelopeV1 {
  readonly v: 1;
  readonly site: { readonly chId: number; readonly currency: Currency };
  readonly receivedAt: string;
  readonly source: "browser" | "server";
  /** From the edge for browser requests; null for server requests, whose IP is the customer's. */
  readonly geo: Geo | null;
  readonly events: readonly IngestEvent[];
}

export type IngestEnvelope = IngestEnvelopeV1;

export interface Geo {
  readonly country: string;
  /** ISO 3166-2 like `TW-TPE` (D32: county or city precision in Taiwan, not guaranteed). */
  readonly region: string;
  readonly city: string;
}

export type IngestEvent = TrackedEvent | IdentifyEvent;

export interface TrackedEvent {
  readonly kind: "track";
  readonly eventId: string;
  readonly name: string;
  readonly timestamp: string;
  readonly distinctId: string;
  /** Browser events carry their session; server events name one or inherit the latest. */
  readonly session: SessionStamp | { readonly inherit: true; readonly sessionId?: string | undefined };
  readonly hostname: string;
  readonly path: string;
  /** The page's title, on browser pageviews that had one. */
  readonly title?: string | undefined;
  /** Never holds an `email` property: the collector hashed and removed it (D53). */
  readonly properties: Readonly<Record<string, string | number | boolean>>;
  /** D53: the email key (`em_<sha256>`) when the event carried an address; an identity signal. */
  readonly emailKey?: string | undefined;
  /** The sending browser's anonymous id, when the event carried an email (always for browser events). */
  readonly anonId?: string | undefined;
  readonly revenue?:
    | { readonly orderId: string; readonly amount: number; readonly currency: Currency }
    | undefined;
}

/** The session attributes stamped on every event of a session (D35). */
export interface SessionStamp {
  readonly id: string;
  readonly isEntry: boolean;
  readonly channel: Channel;
  readonly referrerDomain: string;
  readonly utm: {
    readonly source: string;
    readonly medium: string;
    readonly campaign: string;
    readonly content: string;
    readonly term: string;
  };
  /** D16: utm_term, else the referrer's search parameter when an engine still passes one. */
  readonly keyword: string;
  readonly landingPage: string;
  /** The tracking link the session entered through (`_tl` on the landing URL), '' for none. Absent in messages queued before links existed. */
  readonly link?: string;
  /** The browser, OS and device class of the session's user agent (user-agent.ts), '' when unknown. Absent in messages queued before they were recorded. */
  readonly client?: ClientStamp;
}

/** `identify(userId)` on a browser whose anonymous id is `anonId` (D7, ingest/identity.ts). */
export interface IdentifyEvent {
  readonly kind: "identify";
  readonly anonId: string;
  readonly userId: string;
  readonly timestamp: string;
}

export function decodeEnvelope(body: unknown): IngestEnvelope | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const candidate = body as Partial<IngestEnvelopeV1>;
  if (candidate.v !== 1) return undefined;
  if (typeof candidate.site?.chId !== "number" || typeof candidate.receivedAt !== "string") return undefined;
  if (candidate.source !== "browser" && candidate.source !== "server") return undefined;
  if (!Array.isArray(candidate.events)) return undefined;
  return candidate as IngestEnvelopeV1;
}
