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

export type OutgoingPayload = Omit<BrowserPayload, "now">;

interface Parked {
  readonly at: number;
  readonly payload: OutgoingPayload;
}

export interface SendOptions {
  /** D43: the anonymous id, sent as a header only to a same-origin proxy that opted into the cookie. */
  readonly cookieAnonId?: string | undefined;
}

export function send(api: string, payload: OutgoingPayload, options: SendOptions = {}, resend = false): Promise<void> {
  const headers: Record<string, string> = { "content-type": "text/plain" };
  if (options.cookieAnonId) headers["x-tallyo-cookie"] = options.cookieAnonId;
  return fetch(`${api}/e`, {
    method: "POST",
    keepalive: true,
    credentials: options.cookieAnonId ? "same-origin" : "omit",
    headers,
    body: JSON.stringify({ ...payload, now: Date.now() }),
  }).then(
    (response) => {
      if (response.status >= 500 && !resend) park(payload);
    },
    () => {
      if (!resend) park(payload);
    },
  );
}

export function flushParked(api: string, site: string, options: SendOptions = {}): void {
  const parked = readParked(site);
  if (parked.length === 0) return;
  writeParked(site, []);
  const now = Date.now();
  for (const entry of parked) {
    if (now - entry.at <= RETRY_PARK_MAX_AGE_MS) void send(api, entry.payload, options, true);
  }
}

function parkedKey(site: string): string {
  return `tallyo:${site}:parked`;
}

function park(payload: OutgoingPayload): void {
  const parked = [...readParked(payload.site), { at: Date.now(), payload }];
  writeParked(payload.site, parked.slice(-RETRY_PARK_MAX));
}

function readParked(site: string): Parked[] {
  try {
    const raw = globalThis.localStorage?.getItem(parkedKey(site));
    const value = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(value) ? (value as Parked[]) : [];
  } catch {
    return [];
  }
}

function writeParked(site: string, parked: readonly Parked[]): void {
  try {
    if (parked.length === 0) globalThis.localStorage?.removeItem(parkedKey(site));
    else globalThis.localStorage?.setItem(parkedKey(site), JSON.stringify(parked));
  } catch {
    // storage blocked: a failed send is lost, as it would be without storage
  }
}

/** UUIDv7: time-ordered, for event ids and session ids (PostHog does the same). */
export function uuidv7(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let time = Date.now();
  for (let i = 5; i >= 0; i--) {
    bytes[i] = time & 0xff;
    time = Math.floor(time / 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
