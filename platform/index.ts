import { ActionError, type Tag } from "@parlor/core";
import type { PluginHost } from "@parlor/server";

import { type AnalyticsClickHouse, analyticsClickHouse } from "../analytics/index.js";
import { type PolarApi, polarApi } from "../billing/index.js";
import { type ClickHouseHttp, createClickHouseHttp, readOnlyClickHouse } from "../clickhouse/http.js";
import { cloudflareMailer, consoleMailer, type Mailer } from "./mailer.js";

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

let host: Pick<PluginHost, "announce"> | undefined;

/** The server's plugin host, which owns sync; the app's plugin attaches it at setup. */
export function attachHost(attached: Pick<PluginHost, "announce">): void {
  host = attached;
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
  return {
    analytics: analyticsClickHouse({ url: clickhouseUrl, user: "tallyo_analytics", password: env("CLICKHOUSE_ANALYTICS_PASSWORD", "") }),
    // Site policies and calendars steer production's retention and rollups, so a dev server on production data only reads them.
    control:
      process.env.CLICKHOUSE_CONTROL_READ_ONLY === "1"
        ? readOnlyClickHouse(control, () => new ActionError("forbidden", "This dev server reads production ClickHouse, so it cannot save site settings."))
        : control,
    edge: kvEdgeStore(),
    get polar() {
      polar ??= polarApi({
        accessToken: env("POLAR_ACCESS_TOKEN"),
        server: process.env.POLAR_SERVER === "production" ? "production" : "sandbox",
      });
      return polar;
    },
    mailer: process.env.MAIL_FROM ? cloudflareMailer({ from: process.env.MAIL_FROM }) : consoleMailer(),
    now: () => new Date(),
    origin: env("PARLOR_ORIGIN", "http://localhost:5173").replace(/\/+$/, ""),
    background: (work) => {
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
