import type { Tag } from "@parlor/core";
import type { Database } from "@parlor/data";
import type { PluginHost } from "@parlor/server";

import { type AnalyticsClickHouse, analyticsClickHouse } from "../analytics/index.js";
import { type PolarApi, polarApi, polarUnconfigured } from "../billing/index.js";
import { type ClickHouseHttp, createClickHouseHttp } from "../clickhouse/http.js";
import { cloudflareHostnames, type CustomHostnames, type LinkSafety, simulatedHostnames, unavailableHostnames, unconfiguredSafety, webRiskSafety } from "../links/index.js";
import { polarClient, type RevenueKit, teachableClient } from "../revenue/index.js";
import { CALLBACK_PATH, type SearchConsoleKit, searchConsoleApi, sealer, stateSigner } from "../search-console/index.js";
import { createTallyo, type Tallyo } from "../sdk/server.js";
import { cloudflareMailer, consoleMailer, type Mailer } from "./mailer.js";
import { sealer as sealerFor } from "./sealer.js";

/**
 * The app's outside world, built once on first use (workerd allows no I/O while `server.ts`
 * loads). Each ClickHouse client carries its own database user, so the analytics engine cannot
 * read usage and the control plane cannot read events.
 */
export interface Platform {
  readonly analytics: AnalyticsClickHouse;
  readonly control: ClickHouseHttp;
  readonly edge: EdgeStore;
  readonly polar: PolarApi;
  readonly mailer: Mailer;
  /** Checks a tracking link's destination against known malware and phishing (links/safety.ts). */
  readonly linkSafety: LinkSafety;
  /** Sites' own short-link domains, as Cloudflare for SaaS custom hostnames on the short domain's zone (links/hostnames.ts). */
  readonly linkHostnames: CustomHostnames;
  /** Google Search Console, through the sign-in Google client; undefined while Google sign-in is not configured. */
  readonly searchConsole: SearchConsoleKit | undefined;
  /** Polar and Teachable orders as sites' revenue (revenue/); undefined without the app secret. */
  readonly revenue: RevenueKit | undefined;
  /** The collector's public origin: the snippet's script, the server API, and where the app sends platform orders. */
  readonly collectOrigin: string;
  /** Tallyo's own product analytics, on the website's site; does nothing without SELF_TRACKING_KEY. */
  readonly selfTracking: Tallyo;
  readonly now: () => Date;
  /** Public origin of the app, for links in emails and Polar return URLs. */
  readonly origin: string;
  /**
   * Keeps `work` running after the response is sent: `waitUntil` on Cloudflare holds the Durable
   * Object until it settles (up to 15 minutes). `work` must handle its own failures.
   */
  readonly background: (work: Promise<unknown>) => void;
  /** Tells every open page of `scope` that rows under `tags` changed outside an action, so its queries refetch. */
  readonly announce: (scope: string, tags: readonly Tag[]) => Promise<void>;
}

/** Workers KV as the app uses it: the collect Worker's site configs. */
export interface EdgeStore {
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

let current: Platform | undefined;
let override: Partial<Platform> | undefined;

export function platform(): Platform {
  current ??= build();
  if (!override) return current;
  const swapped = override;
  return new Proxy(current, {
    get: (target, key) => (key in swapped ? swapped[key as keyof Platform] : target[key as keyof Platform]),
  });
}

let host: Pick<PluginHost, "announce" | "database"> | undefined;

const pending = new Set<Promise<unknown>>();

/**
 * Resolves once the work handed to `background` has ended, including work it started. A
 * stateless Worker ends a request's work with its response unless it waits for this, which
 * the app's plugin hands Parlor as its `settle`.
 */
export async function settleBackground(): Promise<void> {
  while (pending.size > 0) await Promise.allSettled([...pending]);
}

/** The server's plugin host, which owns sync; the app's plugin attaches it at setup. */
export function attachHost(attached: Pick<PluginHost, "announce" | "database">): void {
  host = attached;
}

/**
 * The database outside any action: a write action's `ctx.db` is its transaction, closed once it
 * answers, so work it hands to `background` reads and writes through this instead.
 */
export function rootDatabase(): Database {
  if (!host?.database) throw new Error("No server host with a database is attached; install tallyoRoutes()");
  return host.database.read() as Database;
}

/** Specs swap adapters; returns the undo. */
export function overridePlatform(partial: Partial<Platform>): () => void {
  override = partial;
  return () => {
    override = undefined;
  };
}

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Set ${name}`);
  return value;
}

function build(): Platform {
  const clickhouseUrl = env("CLICKHOUSE_URL", "http://127.0.0.1:18123");
  const control = createClickHouseHttp({ url: clickhouseUrl, user: "tallyo_control", password: env("CLICKHOUSE_CONTROL_PASSWORD", "") });
  let polar: PolarApi | undefined;
  const origin = env("PARLOR_ORIGIN", "http://localhost:5173").replace(/\/+$/, "");
  const collectOrigin = env("COLLECT_ORIGIN", "https://t.gettallyo.com").replace(/\/+$/, "");
  return {
    analytics: analyticsClickHouse({ url: clickhouseUrl, user: "tallyo_analytics", password: env("CLICKHOUSE_ANALYTICS_PASSWORD", "") }),
    control,
    edge: kvEdgeStore(),
    get polar() {
      polar ??= process.env.POLAR_ACCESS_TOKEN
        ? polarApi({ accessToken: process.env.POLAR_ACCESS_TOKEN, server: process.env.POLAR_SERVER === "production" ? "production" : "sandbox" })
        : polarUnconfigured();
      return polar;
    },
    mailer: process.env.MAIL_FROM ? cloudflareMailer({ from: process.env.MAIL_FROM }) : consoleMailer(),
    linkSafety: process.env.WEB_RISK_API_KEY ? webRiskSafety(process.env.WEB_RISK_API_KEY) : unconfiguredSafety,
    linkHostnames: linkHostnames(origin),
    searchConsole: searchConsoleKit(origin),
    revenue: revenueKit(origin, collectOrigin),
    collectOrigin,
    selfTracking: createTallyo({
      key: process.env.SELF_TRACKING_KEY,
      ...(process.env.SELF_TRACKING_ENDPOINT ? { endpoint: process.env.SELF_TRACKING_ENDPOINT } : {}),
      onError: (error) => console.error(JSON.stringify({ event: "self_tracking_failed", error: error.message, status: error.status, detail: error.detail })),
    }),
    now: () => new Date(),
    origin,
    background: (work) => {
      const tracked = work.then(
        () => undefined,
        () => undefined,
      );
      pending.add(tracked);
      void tracked.then(() => pending.delete(tracked));
      void import("cloudflare:workers").then(
        ({ waitUntil }) => waitUntil(work),
        (error: unknown) => console.error(JSON.stringify({ event: "background_unavailable", error: String(error) })),
      );
    },
    announce: async (scope, tags) => {
      if (!host) throw new Error("No server host is attached; install tallyoRoutes()");
      await host.announce(scope, tags);
    },
  };
}

function linkHostnames(origin: string): CustomHostnames {
  const { LINK_DOMAINS_TOKEN: token, LINK_ZONE_ID: zoneId } = process.env;
  if (token && zoneId) return cloudflareHostnames({ token, zoneId });
  return /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin) ? simulatedHostnames() : unavailableHostnames;
}

function searchConsoleKit(origin: string): SearchConsoleKit | undefined {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, BETTER_AUTH_SECRET: secret } = process.env;
  if (!clientId || !clientSecret || !secret) return undefined;
  return {
    google: searchConsoleApi({ clientId, clientSecret, redirectUri: `${origin}${CALLBACK_PATH}` }),
    sealer: sealer(secret),
    signer: stateSigner(secret),
  };
}

function revenueKit(origin: string, collectOrigin: string): RevenueKit | undefined {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) return undefined;
  return { appSecret: secret, sealer: sealerFor(secret, "tallyo/revenue/credential"), polar: polarClient(), teachable: teachableClient(), origin, collectOrigin };
}

interface KvBinding {
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** `EDGE_CONFIG` from `cloudflare:workers`, resolved on first use (Wrangler emulates it in dev). */
function kvEdgeStore(): EdgeStore {
  let binding: Promise<KvBinding> | undefined;
  const kv = () =>
    (binding ??= import("cloudflare:workers").then(({ env: bindings }) => {
      const found = (bindings as { EDGE_CONFIG?: KvBinding }).EDGE_CONFIG;
      if (!found) throw new Error("The EDGE_CONFIG KV binding is missing");
      return found;
    }));
  return {
    put: async (key, value) => (await kv()).put(key, value),
    delete: async (key) => (await kv()).delete(key),
  };
}
