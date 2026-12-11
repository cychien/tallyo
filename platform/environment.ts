/**
 * The server's environment, read and checked as a whole when the server starts (server.ts), so a
 * missing or malformed variable stops the boot with every problem listed instead of failing the
 * first request that touches it. Outside preview the local defaults of `pnpm dev:local` apply.
 */
export interface Environment {
  readonly clickhouse: {
    readonly url: string;
    readonly analyticsPassword: string;
    readonly controlPassword: string;
  };
  readonly origin: string;
  readonly collectOrigin: string;
  readonly preview: Preview | undefined;
}

/** `PREVIEW=1`: a pull request's preview, on the node-server build with PGlite and seed data only (.preview/). */
export interface Preview {
  /** `PREVIEW_REVISION`, which the health route echoes so the workflow knows which release answered. */
  readonly revision: string;
  /** The seed's write user, for the seed stage (scripts/preview/seed.ts). */
  readonly pipelinePassword: string;
  /** Written by the seed once the base seed and every scenario succeeded; the health route waits for it. */
  readonly seedMarker: string;
  /** `JOBS_SECRET`, which the preview's cron (scripts/preview/cron.ts) presents to the app's job routes. */
  readonly jobsSecret: string;
  /** Written by the preview's cron after its first round of the pipeline's every-minute jobs; the health route waits for it. */
  readonly jobsMarker: string;
}

export type Variables = Readonly<Record<string, string | undefined>>;

export class EnvironmentError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`The server's environment is invalid:\n- ${problems.join("\n- ")}`);
    this.name = "EnvironmentError";
  }
}

const LOCAL_DEFAULTS: Readonly<Record<string, string>> = {
  CLICKHOUSE_URL: "http://127.0.0.1:18123",
  CLICKHOUSE_ANALYTICS_PASSWORD: "",
  CLICKHOUSE_CONTROL_PASSWORD: "",
  PARLOR_ORIGIN: "http://localhost:5173",
  COLLECT_ORIGIN: "https://t.gettallyo.com",
};

/** Where a preview's share links and demo would point: no live website (parlor.config.ts, .preview/app.json). */
export const PREVIEW_WEBSITE_ORIGIN = "https://website.preview.invalid";

/** A preview never holds production data or reaches a live service that has no test mode (D5, D6). */
const REFUSED_IN_PREVIEW: Readonly<Record<string, string>> = {
  DATABASE_URL: "a preview keeps its seed data in PGlite, never in a Postgres database",
  DATABASE_DIRECT_URL: "a preview keeps its seed data in PGlite, never in a Postgres database",
  MAIL_FROM: "a preview sends no email",
  SELF_TRACKING_KEY: "a preview sends nothing to Tallyo's own analytics",
  SELF_TRACKING_ENDPOINT: "a preview sends nothing to Tallyo's own analytics",
  LINK_DOMAINS_TOKEN: "a preview creates no custom hostnames",
  WEB_RISK_API_KEY: "a preview calls no Web Risk API",
  LINK_ZONE_ID: "a preview creates no custom hostnames",
  GOOGLE_CLIENT_ID: "a preview signs nobody in with Google",
  GOOGLE_CLIENT_SECRET: "a preview signs nobody in with Google",
  VAPID_PUBLIC_KEY: "a preview sends no push notifications",
  VAPID_PRIVATE_KEY: "a preview sends no push notifications",
  DEMO_TOKEN: "a preview serves no public demo to the website",
  EMBED_TOKEN: "a preview serves no shares or embeds to the website",
};

/** Polar has a sandbox, so a preview may hold its sandbox settings; POLAR_SERVER=production is refused instead. */
export const POLAR_SANDBOX_VARIABLES: readonly string[] = [
  "POLAR_ACCESS_TOKEN",
  "POLAR_WEBHOOK_SECRET",
  "POLAR_SERVER",
  "POLAR_PRODUCT_STARTER",
  "POLAR_PRODUCT_GROWTH",
  "POLAR_PRODUCT_SCALE",
];

export const REFUSED_IN_PREVIEW_NAMES: readonly string[] = Object.keys(REFUSED_IN_PREVIEW);

export function readEnvironment(env: Variables, runtime: { readonly onWorkers: boolean } = { onWorkers: onCloudflareWorkers() }): Environment {
  const problems: string[] = [];
  const preview = previewRequested(env, problems);
  const read = (name: string): string => {
    const value = env[name];
    if (value !== undefined && (value !== "" || !preview)) return value;
    if (!preview) return LOCAL_DEFAULTS[name]!;
    problems.push(`Set ${name}: PREVIEW=1 takes no local default`);
    return "";
  };
  const url = (name: string): string => {
    const value = read(name).replace(/\/+$/, "");
    if (value !== "" && !/^https?:\/\/[^/]+/.test(value)) problems.push(`${name} must be an http(s) URL, not ${JSON.stringify(value)}`);
    return value;
  };

  const environment = {
    clickhouse: {
      url: url("CLICKHOUSE_URL"),
      analyticsPassword: read("CLICKHOUSE_ANALYTICS_PASSWORD"),
      controlPassword: read("CLICKHOUSE_CONTROL_PASSWORD"),
    },
    origin: url("PARLOR_ORIGIN"),
    collectOrigin: url("COLLECT_ORIGIN"),
  };

  let previewSettings: Preview | undefined;
  if (preview) {
    if (runtime.onWorkers) problems.push("PREVIEW=1 runs only on the node-server build, never on Cloudflare Workers, where production runs");
    for (const [name, reason] of Object.entries(REFUSED_IN_PREVIEW)) {
      if (env[name]) problems.push(`PREVIEW=1 refuses ${name}: ${reason}`);
    }
    if (environment.clickhouse.url && !LOOPBACK.has(hostOf(environment.clickhouse.url))) {
      problems.push("PREVIEW=1 refuses a CLICKHOUSE_URL off this machine: a preview runs its own ClickHouse");
    }
    if (env.POLAR_SERVER === "production") problems.push("PREVIEW=1 refuses POLAR_SERVER=production: Polar runs in its sandbox or not at all");
    const required = (name: string): string => {
      const value = env[name];
      if (!value) problems.push(`Set ${name}: PREVIEW=1 needs it`);
      return value ?? "";
    };
    required("BETTER_AUTH_SECRET");
    if (env.WEBSITE_ORIGIN !== PREVIEW_WEBSITE_ORIGIN) {
      problems.push(`Set WEBSITE_ORIGIN=${PREVIEW_WEBSITE_ORIGIN}: share links would otherwise point at the live website`);
    }
    const dataDir = env.PARLOR_GENERATED_DIR?.replace(/\/+$/, "") || ".parlor";
    previewSettings = {
      revision: required("PREVIEW_REVISION"),
      pipelinePassword: required("CLICKHOUSE_PIPELINE_PASSWORD"),
      seedMarker: `${dataDir}/preview-seed.json`,
      jobsSecret: required("JOBS_SECRET"),
      jobsMarker: `${dataDir}/preview-jobs.json`,
    };
  }

  if (problems.length > 0) throw new EnvironmentError(problems);
  return { ...environment, preview: previewSettings };
}

const LOOPBACK: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function previewRequested(env: Variables, problems: string[]): boolean {
  const flag = env.PREVIEW;
  if (flag === undefined || flag === "") return false;
  if (flag === "1") return true;
  problems.push(`PREVIEW is 1 or unset, not ${JSON.stringify(flag)}`);
  return false;
}

function onCloudflareWorkers(): boolean {
  return globalThis.navigator?.userAgent === "Cloudflare-Workers";
}
