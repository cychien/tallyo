import {
  type EdgeSiteConfig,
  type Geo,
  type IngestEnvelope,
  type ServerIngestReply,
  browserPayloadSchema,
  fromBrowser,
  fromServer,
  PAGEVIEW_EVENT,
  pageviewCounts,
  parseIngestKey,
  screen,
  serverPayloadSchema,
  siteConfigKey,
} from "../../ingest/index.js";
import { isWidgetRequest, serveWidget, type WidgetEnv } from "./widgets.js";

/**
 * The collect Worker (D36): runs at the visitor's nearest Cloudflare edge (TPE for Taiwan) and
 * never touches a database. Hot path per request: parse, one KV read (isolate-memory cached),
 * screen, drop the pageviews the site's page rules leave out, normalize (hashing any raw email address, D53),
 * one queue send, answer. No Durable Object, no origin round trip.
 *
 *   GET  /t.js        the browser script (static asset, Workers Assets, not this code)
 *   POST /e           browser events, text/plain JSON; 204 accepted, 503 resend, 4xx dropped
 *   POST /v1/events   server events, Bearer sk_<public key>_<secret>, 202 with rejections
 *   GET  /w.js        the embed script (static asset), and GET /w/<embed id> its widgets' data (widgets.ts)
 *
 * A1 (100 ms p95 from Taiwan) and A15 (nothing accepted is lost) meet at the queue send, whose
 * latency from the edge was unmeasured (research 2.2). `enqueue` races the send against
 * SEND_DEADLINE_MS: confirmed in time -> 204; failed in time -> 503 and the script resends;
 * still pending at the deadline -> the send keeps retrying in `waitUntil` and the response is
 * PENDING_STATUS. The first measurement on the deployed collector settles the constants: the
 * Queue send p50/p95/p99 from the TPE colo and the share of browser requests answered pending.
 * If p95 is under the deadline, PENDING_STATUS stays 503 (the rare slow send is resent by the
 * script, duplicates are removed by the consumer, and every 204 is durable by construction); if
 * it is over, PENDING_STATUS becomes 204 (A1 keeps, and the pending send is lost only when the
 * queue stays unreachable from that colo for the whole retry window, which a counter reports).
 * The server path always awaits the send: its callers retry on non-2xx and revenue matters more
 * than 50 ms.
 */
export interface CollectEnv extends WidgetEnv {
  /** The same KV namespace the app writes as EDGE_CONFIG. */
  readonly EDGE_CONFIG: KVNamespace;
  readonly EVENTS: Queue<IngestEnvelope>;
}

export const SEND_DEADLINE_MS = 40;
/** 204: the deployed collector's Queue send measured p50 32 ms, p95 471 ms (SIN) and p95 662 ms (TPE). */
export const PENDING_STATUS: 204 | 503 = 204;
/** Retries of a failed or still-pending send inside waitUntil (whole-request limit is 30 s). */
export const SEND_RETRY_DELAYS_MS = [50, 200, 1000, 5000, 15000] as const;

export const collect = {
  async fetch(request: Request, env: CollectEnv, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === "OPTIONS") return preflight(request);
    if (request.method === "POST" && pathname === "/e") return collectBrowser(request, env, ctx);
    if (request.method === "POST" && pathname === "/v1/events") return collectServer(request, env);
    if (isWidgetRequest(request, pathname)) return serveWidget(request, env, edgeCache(), (work) => ctx.waitUntil(work));
    return new Response(null, { status: 404 });
  },
};

/** Workers' shared edge cache; absent outside Workers (tests, local runs without it). */
function edgeCache(): Cache | undefined {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default;
}

const MAX_BROWSER_BODY = 32 * 1024;
const MAX_SERVER_BODY = 512 * 1024;

/**
 * D43: the header the script sends, with its anonymous id, only when it reaches the collector
 * through the site's same-origin proxy and the site opted in (`data-cookie`). Same-origin, so no
 * CORS preflight on the proxy path.
 */
export const COOKIE_HEADER = "x-tallyo-cookie";
export const COOKIE_NAME = "tly_id";
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

function preflight(request: Request): Response {
  const headers: Record<string, string> = {
    "access-control-allow-origin": request.headers.get("origin") ?? "*",
    "access-control-allow-methods": "POST",
    "access-control-max-age": "86400",
  };
  const requested = request.headers.get("access-control-request-headers");
  if (requested) headers["access-control-allow-headers"] = requested;
  return new Response(null, { status: 204, headers });
}

const browserAnswer = (status: 204 | 400 | 503, cookie?: string): Response => {
  const headers = new Headers({ "access-control-allow-origin": "*" });
  if (status === 503) headers.set("retry-after", "5");
  if (cookie) headers.set("set-cookie", `${COOKIE_NAME}=${cookie}; Max-Age=${COOKIE_MAX_AGE}; Path=/; SameSite=Lax; Secure`);
  return new Response(null, { status, headers });
};

async function readCapped(request: Request, limit: number): Promise<string | undefined> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > limit) return undefined;
  const text = await request.text();
  return text.length > limit ? undefined : text;
}

function parseJson(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function collectBrowser(request: Request, env: CollectEnv, ctx: ExecutionContext): Promise<Response> {
  const parsed = browserPayloadSchema.safeParse(parseJson(await readCapped(request, MAX_BROWSER_BODY)));
  if (!parsed.success) return browserAnswer(400);
  const payload = parsed.data;
  const config = await siteConfig(env, payload.site);
  const userAgent = request.headers.get("user-agent") ?? "";
  const verdict = screen(config, {
    source: "browser",
    ip: clientIp(request),
    userAgent,
    asn: request.cf?.asn,
    hostname: new URL(payload.events[0]!.url).hostname,
  });
  if (!verdict.keep || !config) return browserAnswer(204);
  const cookie = cookieValue(request.headers.get(COOKIE_HEADER));
  const counted = payload.events.filter((event) => event.name !== PAGEVIEW_EVENT || pageviewCounts(config, new URL(event.url).pathname));
  if (counted.length === 0) return browserAnswer(204, cookie);
  const envelope = await fromBrowser({ ...payload, events: counted }, config, new Date(), geoOf(request.cf), userAgent);
  if (envelope.events.length === 0) return browserAnswer(204, cookie);
  switch (await enqueue(env, envelope, ctx)) {
    case "confirmed":
      return browserAnswer(204, cookie);
    case "failed":
      return browserAnswer(503);
    case "pending":
      return browserAnswer(PENDING_STATUS, PENDING_STATUS === 204 ? cookie : undefined);
  }
}

/** The proxy forwards the visitor's address; without a proxy it is the visitor's own. Never stored. */
function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "";
}

function cookieValue(header: string | null): string | undefined {
  return header !== null && /^[A-Za-z0-9_-]{8,64}$/.test(header) ? header : undefined;
}

async function collectServer(request: Request, env: CollectEnv): Promise<Response> {
  const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const key = bearer === undefined ? undefined : parseIngestKey(bearer);
  const config = key && (await siteConfig(env, key.publicKey));
  if (!key || !config || !config.ingestSecretHashes.includes(await sha256Hex(key.secret))) {
    return Response.json({ error: "invalid_key" }, { status: 401 });
  }
  const json = parseJson(await readCapped(request, MAX_SERVER_BODY));
  if (json === undefined) return Response.json({ error: "invalid_json" }, { status: 400 });
  const parsed = serverPayloadSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_payload", issues: parsed.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) },
      { status: 400 },
    );
  }
  const events = parsed.data.events;
  if (!config.collecting) {
    const reply: ServerIngestReply = { accepted: 0, rejected: events.map((_, index) => ({ index, reason: "collection_stopped" })) };
    return Response.json(reply, { status: 202 });
  }
  const rejected: { index: number; reason: string }[] = [];
  const kept = events.filter((event, index) => {
    const url = event.url === undefined ? undefined : new URL(event.url);
    const verdict = screen(config, { source: "server", ip: "", userAgent: "", asn: undefined, hostname: url?.hostname });
    if (!verdict.keep) rejected.push({ index, reason: verdict.reason });
    else if (event.name === PAGEVIEW_EVENT && url && !pageviewCounts(config, url.pathname)) rejected.push({ index, reason: "excluded_path" });
    else return true;
    return false;
  });
  const indexOf = kept.map((event) => events.indexOf(event));
  const normalized = await fromServer({ events: kept }, config, new Date(), () => crypto.randomUUID());
  rejected.push(...normalized.rejected.map((rejection) => ({ ...rejection, index: indexOf[rejection.index]! })));
  if (normalized.envelope) {
    try {
      await sendWithRetries(env, normalized.envelope);
    } catch {
      return Response.json({ error: "unavailable" }, { status: 503, headers: { "retry-after": "5" } });
    }
  }
  const reply: ServerIngestReply = {
    accepted: normalized.envelope?.events.length ?? 0,
    rejected: rejected.sort((a, b) => a.index - b.index),
  };
  return Response.json(reply, { status: 202 });
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The site's config: isolate memory for 30 s, then KV with `cacheTtl: 60` (D37 accepts ~60 s of
 * staleness, so a stopped site may take a minute to stop). A missing key is cached as unknown too.
 */
const configs = new Map<string, { readonly config: EdgeSiteConfig | undefined; readonly until: number }>();
const CONFIG_MEMO_MS = 30_000;

export async function siteConfig(env: CollectEnv, publicKey: string): Promise<EdgeSiteConfig | undefined> {
  const now = Date.now();
  const memo = configs.get(publicKey);
  if (memo && memo.until > now) return memo.config;
  const stored = (await env.EDGE_CONFIG.get(siteConfigKey(publicKey), { type: "json", cacheTtl: 60 })) as
    | EdgeSiteConfig
    | null;
  const config = stored?.v === 1 ? stored : undefined;
  configs.set(publicKey, { config, until: now + CONFIG_MEMO_MS });
  return config;
}

/** Forgets memoized configs; tests and nothing else. */
export function clearSiteConfigMemo(): void {
  configs.clear();
}

/** D32: country, ISO 3166-2 region and city from the edge; no IP leaves this function's caller. */
export function geoOf(cf: IncomingRequestCfProperties | undefined): Geo | null {
  if (!cf) return null;
  const country = cf.country && cf.country !== "XX" && cf.country !== "T1" ? cf.country : "";
  return {
    country,
    region: country && cf.regionCode ? `${country}-${cf.regionCode}` : "",
    city: cf.city ?? "",
  };
}

export type SendOutcome = "confirmed" | "pending" | "failed";

const delay = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** `env.EVENTS.send` with SEND_RETRY_DELAYS_MS between attempts; resolves when written to disk. */
async function sendWithRetries(env: CollectEnv, envelope: IngestEnvelope): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await env.EVENTS.send(envelope, { contentType: "json" });
      return;
    } catch (error) {
      const wait = SEND_RETRY_DELAYS_MS[attempt];
      if (wait === undefined) {
        console.error(JSON.stringify({ event: "queue_send_failed", site: envelope.site.chId, error: String(error) }));
        throw error;
      }
      await delay(wait);
    }
  }
}

/**
 * Races `sendWithRetries` against SEND_DEADLINE_MS. "confirmed" and "failed" settled in time;
 * "pending" means the send continues in `ctx.waitUntil` and its eventual outcome is only counted.
 */
async function enqueue(env: CollectEnv, envelope: IngestEnvelope, ctx: ExecutionContext): Promise<SendOutcome> {
  const started = Date.now();
  const sent = sendWithRetries(env, envelope).then(
    () => "confirmed" as const,
    () => "failed" as const,
  );
  const outcome = await Promise.race([sent, delay(SEND_DEADLINE_MS).then(() => "pending" as const)]);
  if (outcome === "pending") {
    ctx.waitUntil(
      sent.then((settled) =>
        console.log(JSON.stringify({ event: "queue_send_pending", outcome: settled, ms: Date.now() - started })),
      ),
    );
  } else {
    console.log(JSON.stringify({ event: "queue_send", outcome, ms: Date.now() - started }));
  }
  return outcome;
}
