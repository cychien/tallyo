import { describe, expect, test } from "vitest";

import { EnvironmentError, PREVIEW_WEBSITE_ORIGIN, readEnvironment } from "./environment.js";

const OFF_WORKERS = { onWorkers: false } as const;

const PREVIEW_ENV = {
  PREVIEW: "1",
  PREVIEW_REVISION: "3f2c9e1/41-1",
  PARLOR_GENERATED_DIR: "/data/",
  PARLOR_ORIGIN: "https://tallyo-pr-12.fly.dev/",
  COLLECT_ORIGIN: "https://collect.invalid",
  CLICKHOUSE_URL: "http://127.0.0.1:8123",
  CLICKHOUSE_ANALYTICS_PASSWORD: "preview-analytics",
  CLICKHOUSE_CONTROL_PASSWORD: "preview-control",
  CLICKHOUSE_PIPELINE_PASSWORD: "preview-pipeline",
  BETTER_AUTH_SECRET: "preview-secret-that-is-long-enough-for-better-auth",
  JOBS_SECRET: "preview-jobs",
  WEBSITE_ORIGIN: PREVIEW_WEBSITE_ORIGIN,
};

function problemsOf(env: Record<string, string | undefined>, runtime: { readonly onWorkers: boolean } = OFF_WORKERS): readonly string[] {
  try {
    readEnvironment(env, runtime);
  } catch (error) {
    if (error instanceof EnvironmentError) return error.problems;
    throw error;
  }
  return [];
}

describe("outside preview", () => {
  test("an empty environment takes the local defaults of pnpm dev:local", () => {
    expect(readEnvironment({}, OFF_WORKERS)).toEqual({
      clickhouse: { url: "http://127.0.0.1:18123", analyticsPassword: "", controlPassword: "" },
      origin: "http://localhost:5173",
      collectOrigin: "https://t.gettallyo.com",
      preview: undefined,
    });
  });

  test("set values win, without trailing slashes", () => {
    expect(readEnvironment({ PARLOR_ORIGIN: "https://app.gettallyo.com/", CLICKHOUSE_CONTROL_PASSWORD: "c" }, { onWorkers: true })).toEqual({
      clickhouse: { url: "http://127.0.0.1:18123", analyticsPassword: "", controlPassword: "c" },
      origin: "https://app.gettallyo.com",
      collectOrigin: "https://t.gettallyo.com",
      preview: undefined,
    });
  });

  test("a malformed URL stops the boot", () => {
    expect(problemsOf({ CLICKHOUSE_URL: "127.0.0.1:8123" })).toEqual(['CLICKHOUSE_URL must be an http(s) URL, not "127.0.0.1:8123"']);
  });
});

describe("PREVIEW=1", () => {
  test("a complete environment reads as a preview", () => {
    expect(readEnvironment(PREVIEW_ENV, OFF_WORKERS)).toEqual({
      clickhouse: { url: "http://127.0.0.1:8123", analyticsPassword: "preview-analytics", controlPassword: "preview-control" },
      origin: "https://tallyo-pr-12.fly.dev",
      collectOrigin: "https://collect.invalid",
      preview: {
        revision: "3f2c9e1/41-1",
        pipelinePassword: "preview-pipeline",
        seedMarker: "/data/preview-seed.json",
        jobsSecret: "preview-jobs",
        jobsMarker: "/data/preview-jobs.json",
      },
    });
  });

  test("refuses a ClickHouse off the preview's own machine", () => {
    expect(problemsOf({ ...PREVIEW_ENV, CLICKHOUSE_URL: "https://ch.gettallyo.com:8443" })).toEqual([
      "PREVIEW=1 refuses a CLICKHOUSE_URL off this machine: a preview runs its own ClickHouse",
    ]);
    expect(problemsOf({ ...PREVIEW_ENV, CLICKHOUSE_URL: "http://localhost:8123" })).toEqual([]);
  });

  test("takes no local default: every missing variable is listed at once", () => {
    expect(problemsOf({ PREVIEW: "1" })).toEqual([
      "Set CLICKHOUSE_URL: PREVIEW=1 takes no local default",
      "Set CLICKHOUSE_ANALYTICS_PASSWORD: PREVIEW=1 takes no local default",
      "Set CLICKHOUSE_CONTROL_PASSWORD: PREVIEW=1 takes no local default",
      "Set PARLOR_ORIGIN: PREVIEW=1 takes no local default",
      "Set COLLECT_ORIGIN: PREVIEW=1 takes no local default",
      "Set BETTER_AUTH_SECRET: PREVIEW=1 needs it",
      "Set WEBSITE_ORIGIN=https://website.preview.invalid: share links would otherwise point at the live website",
      "Set PREVIEW_REVISION: PREVIEW=1 needs it",
      "Set CLICKHOUSE_PIPELINE_PASSWORD: PREVIEW=1 needs it",
      "Set JOBS_SECRET: PREVIEW=1 needs it",
    ]);
  });

  test("one missing variable fails the boot with its name", () => {
    const { PREVIEW_REVISION: _, ...rest } = PREVIEW_ENV;
    expect(() => readEnvironment(rest, OFF_WORKERS)).toThrow("The server's environment is invalid:\n- Set PREVIEW_REVISION: PREVIEW=1 needs it");
  });

  test("refuses to boot in production: on Workers, against a real database, or with live services", () => {
    expect(problemsOf({ ...PREVIEW_ENV, DATABASE_URL: "postgres://neon", MAIL_FROM: "noreply@gettallyo.com", POLAR_SERVER: "production" }, { onWorkers: true })).toEqual([
      "PREVIEW=1 runs only on the node-server build, never on Cloudflare Workers, where production runs",
      "PREVIEW=1 refuses DATABASE_URL: a preview keeps its seed data in PGlite, never in a Postgres database",
      "PREVIEW=1 refuses MAIL_FROM: a preview sends no email",
      "PREVIEW=1 refuses POLAR_SERVER=production: Polar runs in its sandbox or not at all",
    ]);
  });

  test("share links point at the preview's own website, never the live one", () => {
    expect(problemsOf({ ...PREVIEW_ENV, WEBSITE_ORIGIN: "https://gettallyo.com" })).toEqual([
      "Set WEBSITE_ORIGIN=https://website.preview.invalid: share links would otherwise point at the live website",
    ]);
  });

  test("the flag is exactly 1", () => {
    expect(problemsOf({ PREVIEW: "true" })).toEqual(['PREVIEW is 1 or unset, not "true"']);
    expect(readEnvironment({ PREVIEW: "" }, OFF_WORKERS).preview).toBeUndefined();
  });
});
