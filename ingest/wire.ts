import { z } from "zod";

import {
  CURRENCIES,
  EVENT_NAME,
  IDENTIFY_EVENT,
  MAX_DISTINCT_ID_LENGTH,
  MAX_ORDER_ID_LENGTH,
  MAX_PROPERTIES,
  MAX_PROPERTY_VALUE_LENGTH,
  PAGEVIEW_EVENT,
  PROPERTY_KEY,
} from "./vocabulary.js";

/**
 * The two public ingest contracts. These are wire types: the collect Worker parses them and
 * hands only `IngestEnvelope` (envelope.ts) onward.
 *
 * Browser: POST https://t.gettallyo.com/e, body `text/plain` JSON (a CORS-simple request, so no
 * preflight; fetch keepalive). 204 once the events are durable in the queue, 503 when they are
 * not (the script resends them later, their ids make that idempotent); the body says nothing.
 *
 * Server:  POST https://t.gettallyo.com/v1/events, `Authorization: Bearer sk_<site public key>_<secret>`,
 * JSON, answered 202 with per-event rejections so a developer can fix a bad payload.
 */

const distinctId = z.string().min(1).max(MAX_DISTINCT_ID_LENGTH);
const emailHash = z.string().regex(/^[0-9a-f]{64}$/);
const customOrPageview = z
  .string()
  .refine((name) => name === PAGEVIEW_EVENT || EVENT_NAME.test(name), "Invalid event name");

/**
 * An `email` property (vocabulary.ts EMAIL_PROPERTY) is accepted here only to be hashed and removed by the
 * collector (D53); it is never enqueued or stored. The script never sends it raw.
 */
export const propertiesSchema = z
  .record(
    z.string().regex(PROPERTY_KEY),
    z.union([z.string().max(MAX_PROPERTY_VALUE_LENGTH), z.number().finite(), z.boolean()]),
  )
  .refine((props) => Object.keys(props).length <= MAX_PROPERTIES, "Too many properties");

/** D6: revenue rides on an event and is de-duplicated by `order_id` at query time. */
export const revenueSchema = z.object({
  order_id: z.string().min(1).max(MAX_ORDER_ID_LENGTH),
  amount: z.number().finite().nonnegative(),
  currency: z.enum(CURRENCIES),
});

/**
 * Session entry attributes (D11, D35): the script keeps them for the life of the session and
 * stamps them on every event, so the collector classifies the channel without session state.
 */
export const entrySchema = z.object({
  /** document.referrer at the session's first pageview, '' for none. */
  referrer: z.string().max(2000),
  /** location.pathname + search of the session's first pageview (search carries utm and click ids). */
  landing: z.string().max(2000),
});

export const browserEventSchema = z.object({
  /** UUIDv7 minted by the script: the idempotency key from browser to ClickHouse. */
  id: z.uuid(),
  /** Client clock at the event, ms. Stored as receipt time minus (now - ts): a resend keeps its time. */
  ts: z.number().int().nonnegative(),
  name: z.union([customOrPageview, z.literal(IDENTIFY_EVENT)]),
  /** location.href without the hash. */
  url: z.url().max(2000),
  distinct_id: distinctId,
  /**
   * This browser's anonymous id, sent with `$identify` (the id whose history merges into
   * `distinct_id`) and with every event that carries `email_hash`.
   */
  anon_id: distinctId.optional(),
  /**
   * D53: SHA-256 hex of the event's email address (ingest/email.ts), computed by the script, which
   * then drops the address. Identifies the visitor without an identify call.
   */
  email_hash: emailHash.optional(),
  session_id: z.uuid(),
  session_entry: z.boolean(),
  entry: entrySchema,
  properties: propertiesSchema.optional(),
  revenue: revenueSchema.optional(),
  /** `document.title`, on pageviews: widgets name a page by it (the collector keeps PAGE_TITLE_MAX characters). */
  title: z.string().max(1000).optional(),
}).refine((event) => event.email_hash === undefined || event.anon_id !== undefined, {
  message: "email_hash needs anon_id",
  path: ["anon_id"],
});

export const browserPayloadSchema = z.object({
  v: z.literal(1),
  /** The site's public key from `data-site`. */
  site: z.string().regex(/^pk_[A-Za-z0-9]{6,32}$/),
  /** Client clock at send, ms; with each event's `ts` it corrects the client's clock skew. */
  now: z.number().int().nonnegative(),
  events: z.array(browserEventSchema).min(1).max(20),
});

export const serverEventSchema = z.object({
  name: z.union([customOrPageview, z.literal(IDENTIFY_EVENT)]),
  distinct_id: distinctId,
  /** The browser's anonymous id when the server knows it; with an `email` property it decides which side the email joins. */
  anon_id: distinctId.optional(),
  /** Defaults to the time of receipt; accepted up to 7 days back and 5 minutes ahead. */
  timestamp: z.iso.datetime({ offset: true }).optional(),
  /** Optional idempotency key; retries with the same id store one event. */
  event_id: z.uuid().optional(),
  /** The browser session to credit (tallyo.getSessionId()); else the visitor's latest session. */
  session_id: z.uuid().optional(),
  url: z.url().max(2000).optional(),
  /** An `email` property identifies the visitor (D53); the collector hashes it and drops the address. */
  properties: propertiesSchema.optional(),
  revenue: revenueSchema.optional(),
});

export const serverPayloadSchema = z.object({
  events: z.array(serverEventSchema).min(1).max(100),
});

export type BrowserPayload = z.output<typeof browserPayloadSchema>;
export type BrowserEvent = z.output<typeof browserEventSchema>;
export type ServerPayload = z.output<typeof serverPayloadSchema>;
export type ServerEvent = z.output<typeof serverEventSchema>;
export type Revenue = z.output<typeof revenueSchema>;

export interface ServerIngestReply {
  readonly accepted: number;
  readonly rejected: readonly { readonly index: number; readonly reason: string }[];
}
