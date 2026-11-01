import type { BrowserPayload } from "../../ingest/wire.js";

/**
 * POST `${api}/e` as text/plain JSON with `fetch(..., { keepalive: true })`: a CORS-simple request
 * (no preflight, no cookies) that survives page unload and, unlike sendBeacon, returns a status.
 * 204 means the events are durable in the queue. A network failure or 5xx parks the payload in
 * storage (`tallyo:<site>:parked`, at most RETRY_PARK_MAX payloads, each resent once, dropped after
 * RETRY_PARK_MAX_AGE_MS) and `flushParked` resends it on the next emit or page load. Event ids
 * make a resend idempotent (the consumer skips stored ids), and `ts`/`now` keep its true time.
 * The payload type is the collector's schema output (ingest/wire.ts), so the two cannot drift.
 */
export const RETRY_PARK_MAX = 20;
export const RETRY_PARK_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function send(api: string, payload: Omit<BrowserPayload, "now">): void {
  // TODO: body = JSON.stringify({ ...payload, now: Date.now() }); fetch keepalive; on !ok (>= 500)
  // or a thrown TypeError -> park(payload); 4xx -> drop (a bug, not transient).
  void api;
  void payload;
  throw new Error("not implemented");
}

export function flushParked(api: string): void {
  // TODO: for each parked payload not older than RETRY_PARK_MAX_AGE_MS: unpark, send once (a second
  // failure drops it; storage is not an outbox).
  void api;
  throw new Error("not implemented");
}

/** UUIDv7: time-ordered, for event ids and session ids (PostHog does the same). */
export function uuidv7(): string {
  throw new Error("not implemented");
}
