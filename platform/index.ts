import { type AnalyticsClickHouse, analyticsClickHouse } from "../analytics/index.js";
import { type PolarApi, polarApi } from "../billing/index.js";
import { type ClickHouseHttp, createClickHouseHttp } from "../clickhouse/http.js";
import { type Mailer, resendMailer } from "./mailer.js";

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
  return override ? { ...current, ...override } : current;
}

/** Specs swap adapters; returns the undo. */
export function overridePlatform(partial: Partial<Platform>): () => void {
  override = partial;
  return () => {
    override = undefined;
  };
}

function build(): Platform {
  // TODO: read process.env (vars and secrets are in process.env on cloudflare-durable too):
  // CLICKHOUSE_URL, CLICKHOUSE_ANALYTICS_PASSWORD, CLICKHOUSE_CONTROL_PASSWORD, POLAR_ACCESS_TOKEN,
  // POLAR_SERVER, RESEND_API_KEY, PARLOR_ORIGIN; edge = (await import("cloudflare:workers")).env
  // .EDGE_CONFIG lazily on first put (dev: Wrangler's getPlatformProxy emulates KV).
  void analyticsClickHouse;
  void createClickHouseHttp;
  void polarApi;
  void resendMailer;
  throw new Error("not implemented");
}
