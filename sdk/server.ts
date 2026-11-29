/**
 * Tallyo's server SDK: events from a backend, joined to the visitor's browser session. Zero
 * dependencies, `fetch` only, so it runs on Node 18+, Cloudflare Workers, Deno and Bun.
 *
 *   const tallyo = createTallyo({ key: process.env.TALLYO_SERVER_KEY });
 *   await tallyo.track({ event: "sign_up", distinctId: user.id, browser: tallyo.browser(request) });
 *
 * `browser(request)` reads the cookie t.js keeps (`tly_<public key>`), so the event lands in the
 * visit that led to it, with that visit's source, and the browser's anonymous history joins the
 * user. Calls never throw: a failure goes to `onError` and the call resolves `ok: false`. A failed
 * attempt is retried with the same event ids, which the collector stores once.
 */

export type Properties = Readonly<Record<string, string | number | boolean>>;

export interface TallyoOptions {
  /** The site's server key, `sk_...`. Without one every call does nothing, so development needs no key. */
  readonly key: string | undefined;
  /** The collector's origin. Default https://t.gettallyo.com. */
  readonly endpoint?: string;
  readonly fetch?: typeof fetch;
  /** Per attempt. Default 5000. */
  readonly timeoutMs?: number;
  /** Delays before each retry of a network failure, timeout, 429 or 5xx. Default 250 ms, then 1 s. */
  readonly retryDelaysMs?: readonly number[];
  /** Default: console.warn. */
  readonly onError?: (error: TallyoError) => void;
}

/** The visitor's browser, as `browser()` reads it; empty when the request carries no Tallyo cookie. */
export interface BrowserVisitor {
  readonly anonId?: string;
  readonly sessionId?: string;
}

export interface TrackInput {
  /** Letters, digits, `_ . : - /` and spaces; no leading `$`. */
  readonly event: string;
  /** Who did it: your user id once there is one. */
  readonly distinctId: string;
  readonly properties?: Properties;
  /** `tallyo.browser(request)`: puts the event in the visitor's session and links the browser to `distinctId`. */
  readonly browser?: BrowserVisitor;
  readonly url?: string;
  /** Default: the time of the call. Accepted up to 7 days back. */
  readonly timestamp?: Date;
  /** Retries with the same id store one event. Default: a new id per call. */
  readonly eventId?: string;
}

export interface RevenueInput extends Omit<TrackInput, "event"> {
  readonly orderId: string;
  readonly amount: number;
  /** ISO 4217, e.g. "TWD". */
  readonly currency: string;
  /** Default "purchase". */
  readonly event?: string;
}

export interface SendResult {
  readonly ok: boolean;
  readonly accepted: number;
  readonly rejected: readonly { readonly index: number; readonly reason: string }[];
}

export class TallyoError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly detail: unknown,
  ) {
    super(message);
    this.name = "TallyoError";
  }
}

export interface Tallyo {
  /** False without a key: every call resolves at once without sending. */
  readonly enabled: boolean;
  /** The public key of the site the server key belongs to. */
  readonly site: string | undefined;
  track(input: TrackInput): Promise<SendResult>;
  revenue(input: RevenueInput): Promise<SendResult>;
  /** The browser `anonId` is `userId` from now on; its anonymous history joins that person. */
  identify(input: { readonly userId: string; readonly anonId: string }): Promise<SendResult>;
  /** The visitor's browser from a request, its headers, or a Cookie header. */
  browser(source: Request | Headers | string | null | undefined): BrowserVisitor;
}

interface WireEvent {
  readonly name: string;
  readonly distinct_id: string;
  readonly anon_id?: string;
  readonly timestamp?: string;
  readonly event_id?: string;
  readonly session_id?: string;
  readonly url?: string;
  readonly properties?: Properties;
  readonly revenue?: { readonly order_id: string; readonly amount: number; readonly currency: string };
}

const DEFAULT_ENDPOINT = "https://t.gettallyo.com";
const IDENTIFY = "$identify";
const ANON_ID = /^[A-Za-z0-9_-]{8,64}$/;
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTHING_SENT: SendResult = { ok: true, accepted: 0, rejected: [] };

export function createTallyo(options: TallyoOptions): Tallyo {
  const key = options.key?.trim() || undefined;
  const publicKey = key === undefined ? undefined : /^sk_(pk_[A-Za-z0-9]+)_[A-Za-z0-9]+$/.exec(key)?.[1];
  const endpoint = (options.endpoint ?? DEFAULT_ENDPOINT).replace(/\/+$/, "");
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? 5000;
  const retryDelays = options.retryDelaysMs ?? [250, 1000];
  const report = options.onError ?? ((error: TallyoError) => console.warn(`tallyo: ${error.message}`, error.detail ?? ""));

  if (key !== undefined && publicKey === undefined) report(new TallyoError("the key is not a server key (sk_...)", undefined, undefined));
  const enabled = publicKey !== undefined;

  async function send(events: readonly WireEvent[]): Promise<SendResult> {
    if (!enabled) return NOTHING_SENT;
    const body = JSON.stringify({ events });
    for (let attempt = 0; ; attempt++) {
      const outcome = await post(body);
      if (outcome.kind === "done") return outcome.result;
      const wait = retryDelays[attempt];
      if (outcome.kind === "final" || wait === undefined) {
        report(outcome.error);
        return { ok: false, accepted: 0, rejected: [] };
      }
      await new Promise((done) => setTimeout(done, wait));
    }
  }

  type Outcome =
    | { readonly kind: "done"; readonly result: SendResult }
    | { readonly kind: "retry" | "final"; readonly error: TallyoError };

  async function post(body: string): Promise<Outcome> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(`${endpoint}/v1/events`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body,
        signal: controller.signal,
      });
      const detail = await response.json().catch(() => undefined);
      if (response.status === 202) {
        const reply = detail as Partial<SendResult> | undefined;
        const rejected = reply?.rejected ?? [];
        if (rejected.length > 0) report(new TallyoError("the collector rejected events", 202, rejected));
        return { kind: "done", result: { ok: rejected.length === 0, accepted: reply?.accepted ?? 0, rejected } };
      }
      const error = new TallyoError(`the collector answered ${response.status}`, response.status, detail);
      return { kind: response.status === 429 || response.status >= 500 ? "retry" : "final", error };
    } catch (cause) {
      return { kind: "retry", error: new TallyoError(controller.signal.aborted ? "the collector timed out" : "the collector is unreachable", undefined, String(cause)) };
    } finally {
      clearTimeout(timer);
    }
  }

  function events(input: TrackInput, extra: Pick<WireEvent, "revenue"> = {}): WireEvent[] {
    const { anonId, sessionId } = input.browser ?? {};
    const timestamp = (input.timestamp ?? new Date()).toISOString();
    const event: WireEvent = {
      name: input.event,
      distinct_id: input.distinctId,
      timestamp,
      event_id: input.eventId ?? crypto.randomUUID(),
      ...(anonId !== undefined ? { anon_id: anonId } : {}),
      ...(sessionId !== undefined ? { session_id: sessionId } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      ...(input.properties !== undefined ? { properties: input.properties } : {}),
      ...extra,
    };
    // First in the same request, so the collector links the browser before it stamps the event.
    const link = anonId !== undefined && anonId !== input.distinctId;
    return link ? [{ name: IDENTIFY, distinct_id: input.distinctId, anon_id: anonId, timestamp }, event] : [event];
  }

  return {
    enabled,
    site: publicKey,
    track: (input) => send(events(input)),
    revenue: ({ orderId, amount, currency, event, ...input }) =>
      send(events({ ...input, event: event ?? "purchase" }, { revenue: { order_id: orderId, amount, currency: currency.toUpperCase() } })),
    identify: ({ userId, anonId }) => (userId === anonId ? Promise.resolve(NOTHING_SENT) : send([{ name: IDENTIFY, distinct_id: userId, anon_id: anonId }])),
    browser: (source) => (publicKey === undefined ? {} : browserOf(cookieHeaderOf(source), `tly_${publicKey}`)),
  };
}

function cookieHeaderOf(source: Request | Headers | string | null | undefined): string {
  if (source === null || source === undefined) return "";
  if (typeof source === "string") return source;
  const headers = "headers" in source ? source.headers : source;
  return headers.get("cookie") ?? "";
}

function browserOf(cookieHeader: string, name: string): BrowserVisitor {
  for (const part of cookieHeader.split(";")) {
    const at = part.indexOf("=");
    if (at === -1 || part.slice(0, at).trim() !== name) continue;
    const [anonId = "", sessionId = ""] = part.slice(at + 1).trim().split(".");
    if (!ANON_ID.test(anonId)) return {};
    return SESSION_ID.test(sessionId) ? { anonId, sessionId } : { anonId };
  }
  return {};
}
