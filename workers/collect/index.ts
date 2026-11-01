import {
  type EdgeSiteConfig,
  type Geo,
  type IngestEnvelope,
  type ServerIngestReply,
  browserPayloadSchema,
  fromBrowser,
  fromServer,
  parseIngestKey,
  screen,
  serverPayloadSchema,
  siteConfigKey,
} from "../../ingest/index.js";

/**
 * The collect Worker (D36): runs at the visitor's nearest Cloudflare edge (TPE for Taiwan) and
 * never touches a database. Hot path per request: parse, one KV read (isolate-memory cached),
 * screen, normalize (hashing any raw email address, D53), one queue send, answer. No Durable Object, no origin round trip.
 *
 *   GET  /t.js        the browser script (static asset, Workers Assets, not this code)
 *   POST /e           browser events, text/plain JSON; 204 durable, 503 resend, 4xx dropped
 *   POST /v1/events   server events, Bearer sk_<public key>_<secret>, 202 with rejections
 *
 * A1 (100 ms p95 from Taiwan) and A15 (nothing accepted is lost) meet at the queue send, whose
 * latency from the edge is unmeasured (research 2.2). `enqueue` races the send against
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
export interface CollectEnv {
  /** The same KV namespace the app writes as EDGE_CONFIG. */
  readonly EDGE_CONFIG: KVNamespace;
  readonly EVENTS: Queue<IngestEnvelope>;
}

export const SEND_DEADLINE_MS = 40;
export const PENDING_STATUS: 204 | 503 = 503;
/** Retries of a failed or still-pending send inside waitUntil (whole-request limit is 30 s). */
export const SEND_RETRY_DELAYS_MS = [50, 200, 1000, 5000, 15000] as const;

export default {
  async fetch(request: Request, env: CollectEnv, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === "POST" && pathname === "/e") return collectBrowser(request, env, ctx);
    if (request.method === "POST" && pathname === "/v1/events") return collectServer(request, env);
    return new Response(null, { status: 404 });
  },
};

const browserAnswer = (status: 204 | 400 | 503): Response =>
  new Response(null, {
    status,
    headers: { "access-control-allow-origin": "*", ...(status === 503 ? { "retry-after": "5" } : {}) },
  });

async function collectBrowser(
  request: Request,
  env: CollectEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  // TODO:
  // body = await readCapped(request, 32 KiB); parsed = browserPayloadSchema.safeParse(JSON.parse(body))
  // invalid -> browserAnswer(400) (a counter; the script drops 4xx)
  // config = await siteConfig(env, parsed.site)
  // verdict = screen(config, { source: "browser", ip: request.headers.get("cf-connecting-ip"),
  //   userAgent, asn: request.cf?.asn, hostname: new URL(events[0].url).hostname })
  // !verdict.keep -> browserAnswer(204)                       -- dropped on purpose, nothing to resend
  // envelope = await fromBrowser(parsed, config, new Date(), geoOf(request.cf), userAgent)
  // switch (await enqueue(env, envelope, ctx)):
  //   confirmed -> 204; failed -> 503; pending -> PENDING_STATUS
  void request;
  void ctx;
  void browserPayloadSchema;
  void fromBrowser;
  void screen;
  void env;
  void enqueue;
  return browserAnswer(204);
}

async function collectServer(request: Request, env: CollectEnv): Promise<Response> {
  // TODO:
  // key = parseIngestKey(bearer) ?? 401; config = await siteConfig(env, key.publicKey) ?? 401
  // sha256hex(key.secret) in config.ingestSecretHashes ?? 401
  // parsed = serverPayloadSchema.safeParse(await request.json()) -> 400 with issues
  // !config.collecting -> 202 { accepted: 0, rejected: all "collection_stopped" }
  // { envelope, rejected } = await fromServer(parsed.data, config, new Date(), crypto.randomUUID)
  //   (an `email` property is hashed and dropped there, D53)
  // await sendWithRetries(env, envelope)       -- fully awaited: a 202 means durable; failure -> 503
  // 202 ServerIngestReply
  void request;
  void env;
  void parseIngestKey;
  void serverPayloadSchema;
  void fromServer;
  const reply: ServerIngestReply = { accepted: 0, rejected: [] };
  return Response.json(reply, { status: 202 });
}

/**
 * The site's config: isolate memory for 30 s, then KV with `cacheTtl: 60` (D37 accepts ~60 s of
 * staleness, so a stopped site may take a minute to stop). A missing key is cached as unknown too.
 */
const configs = new Map<string, { readonly config: EdgeSiteConfig | undefined; readonly until: number }>();

export async function siteConfig(
  env: CollectEnv,
  publicKey: string,
): Promise<EdgeSiteConfig | undefined> {
  // TODO: memo hit -> it; else env.EDGE_CONFIG.get(siteConfigKey(publicKey), { type: "json", cacheTtl: 60 })
  void env;
  void publicKey;
  void configs;
  void siteConfigKey;
  throw new Error("not implemented");
}

/** D32: country, ISO 3166-2 region and city from the edge; no IP leaves this function's caller. */
export function geoOf(cf: IncomingRequestCfProperties | undefined): Geo | null {
  // TODO: country ?? "" ; region = country && regionCode ? `${country}-${regionCode}` : "" ; city ?? ""
  void cf;
  throw new Error("not implemented");
}

export type SendOutcome = "confirmed" | "pending" | "failed";

/** `env.EVENTS.send` with SEND_RETRY_DELAYS_MS between attempts; resolves when written to disk. */
async function sendWithRetries(env: CollectEnv, envelope: IngestEnvelope): Promise<void> {
  // TODO: for each attempt: try await env.EVENTS.send(envelope, { contentType: "json" }); return
  // catch: wait the next delay; after the last: log { event: "queue_send_failed", site } and throw.
  void env;
  void envelope;
  void SEND_RETRY_DELAYS_MS;
  throw new Error("not implemented");
}

/**
 * Races `sendWithRetries` against SEND_DEADLINE_MS. "confirmed" and "failed" settled in time;
 * "pending" means the send continues in `ctx.waitUntil` and its eventual outcome is only counted.
 */
async function enqueue(
  env: CollectEnv,
  envelope: IngestEnvelope,
  ctx: ExecutionContext,
): Promise<SendOutcome> {
  // TODO: const sent = sendWithRetries(env, envelope).then(() => "confirmed", () => "failed")
  // const outcome = await Promise.race([sent, delay(SEND_DEADLINE_MS).then(() => "pending")])
  // if (outcome === "pending") ctx.waitUntil(sent.then(o => count(`pending_${o}`)))
  // return outcome
  void env;
  void envelope;
  void ctx;
  void sendWithRetries;
  void SEND_DEADLINE_MS;
  throw new Error("not implemented");
}
