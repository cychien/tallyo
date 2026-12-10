import type { Database } from "@parlor/data";
import type { ServerPlugin } from "@parlor/server";
import { sql } from "drizzle-orm";

import type { Preview } from "../platform/environment.js";
import type { Platform } from "../platform/index.js";
import { readJobsMarker, readSeedMarker } from "./marker.js";
import { sameOriginPath } from "./next.js";
import { REVIEWER } from "./reviewer.js";

export const HEALTH_PATH = "/__preview/health";
export const SIGN_IN_PATH = "/__preview/sign-in";
export const REVISION_HEADER = "x-preview-revision";
/** What the health route says once only the cron's first round is missing, which the cron waits for. */
export const JOBS_PENDING = "jobs";

export interface PreviewDeps {
  readonly platform: () => Pick<Platform, "control">;
  /** Signs the review account in and returns the session cookies to set. */
  readonly signIn: (account: typeof REVIEWER) => Promise<readonly string[]>;
}

/**
 * The preview's own routes, installed by server.ts only under `PREVIEW=1`, so without it both
 * paths are unknown to the server:
 *
 * - `GET /__preview/health`: 200 once the seed of this revision finished, the preview's cron ran its
 *   first round of the pipeline's every-minute jobs without a failure, and PGlite and ClickHouse answer, 503 before;
 *   both carry `X-Preview-Revision`. Answers a browser's `Accept: text/html` too.
 * - `GET /__preview/sign-in?next=<path>`: signs in as the seeded review account and redirects to
 *   `next`, a same-origin path (preview/next.ts), or `/`.
 */
export function previewRoutes(preview: Preview, deps: PreviewDeps): ServerPlugin {
  return {
    name: "preview",
    setup: (host) => ({
      routes: [
        {
          method: "GET",
          path: HEALTH_PATH,
          absolute: true,
          access: "public",
          handle: async () => {
            const waiting = await notReady(preview, async () => {
              await host.ready?.();
              if (!host.database) throw new Error("no database");
              await (host.database.read() as Database).execute(sql`select 1`);
            }, deps);
            return plain(waiting === undefined ? 200 : 503, waiting === undefined ? "ready" : `starting: ${waiting}`, { [REVISION_HEADER]: preview.revision });
          },
        },
        {
          method: "GET",
          path: SIGN_IN_PATH,
          absolute: true,
          access: "public",
          handle: async (request) => {
            const next = sameOriginPath(new URL(request.url).searchParams.get("next"));
            if (next === undefined) return plain(400, "next must be a path on this origin, such as /sites");
            let cookies: readonly string[];
            try {
              cookies = await deps.signIn(REVIEWER);
            } catch (error) {
              console.error(JSON.stringify({ event: "preview_sign_in_failed", error: String(error) }));
              return plain(503, "The review account is not seeded yet");
            }
            const response = new Response(null, { status: 303, headers: { location: next, "cache-control": "no-store" } });
            for (const cookie of cookies) response.headers.append("set-cookie", cookie);
            return response;
          },
        },
      ],
    }),
  };
}

async function notReady(preview: Preview, database: () => Promise<void>, deps: PreviewDeps): Promise<string | undefined> {
  const marker = await readSeedMarker(preview.seedMarker).catch(() => undefined);
  if (marker?.revision !== preview.revision) return "seed";
  try {
    await database();
  } catch {
    return "database";
  }
  try {
    await deps.platform().control.select("SELECT 1 AS ready", new Map());
  } catch {
    return "clickhouse";
  }
  const jobs = await readJobsMarker(preview.jobsMarker).catch(() => undefined);
  if (jobs?.revision !== preview.revision) return JOBS_PENDING;
  if (jobs.failed.length > 0) return `jobs failed: ${jobs.failed.map(({ job, error }) => `${job}: ${error}`).join("; ")}`;
  return undefined;
}

function plain(status: number, text: string, headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(`${text}\n`, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...headers } });
}
