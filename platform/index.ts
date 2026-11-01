import { type AnalyticsClickHouse, analyticsClickHouse } from "../analytics/index.js";
import { type PolarApi, polarApi } from "../billing/index.js";
import { type ClickHouseHttp, createClickHouseHttp } from "../clickhouse/http.js";
import { consoleMailer, type Mailer, resendMailer } from "./mailer.js";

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
  let polar: PolarApi | undefined;
  return {
    analytics: analyticsClickHouse({ url: clickhouseUrl, user: "tallyo_analytics", password: env("CLICKHOUSE_ANALYTICS_PASSWORD", "") }),
    control: createClickHouseHttp({ url: clickhouseUrl, user: "tallyo_control", password: env("CLICKHOUSE_CONTROL_PASSWORD", "") }),
    edge: kvEdgeStore(),
    get polar() {
      polar ??= polarApi({
        accessToken: env("POLAR_ACCESS_TOKEN"),
        server: process.env.POLAR_SERVER === "production" ? "production" : "sandbox",
      });
      return polar;
    },
    mailer: process.env.RESEND_API_KEY
      ? resendMailer({ apiKey: process.env.RESEND_API_KEY, from: env("MAIL_FROM", "Tallyo <noreply@tallyo.app>") })
      : consoleMailer(),
    now: () => new Date(),
    origin: env("PARLOR_ORIGIN", "http://localhost:5173").replace(/\/+$/, ""),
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
