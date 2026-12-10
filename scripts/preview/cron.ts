import { readFileSync } from "node:fs";

import { parseRollupGate } from "../../edge/data-plane.js";
import { readEnvironment } from "../../platform/environment.js";
import { firstRound, offInPreview, tick } from "../../preview/cron.js";
import { writeJobsMarker } from "../../preview/marker.js";
import { HEALTH_PATH, JOBS_PENDING } from "../../preview/routes.js";
import type { EventsTarget } from "../../workers/pipeline/consumer.js";
import { type JobEnv, runJob } from "../../workers/pipeline/jobs.js";
import type { JobName } from "../../workers/pipeline/schedule.js";

/**
 * The preview's stand-in for the pipeline Worker's cron triggers (scripts/preview/serve.sh starts it
 * beside the server): the same jobs, with production's vars, against this machine's ClickHouse and app.
 * Once the server answers, it runs the every-minute jobs once and writes the marker the health route waits for,
 * then fires each cron in its minute for as long as the machine runs. A failed first round exits non-zero,
 * which ends the serve stage (scripts/preview/serve.sh) and so fails the boot naming it.
 */
const environment = readEnvironment(process.env);
const preview = environment.preview;
if (!preview) throw new Error("The preview cron runs only with PREVIEW=1");

const production = JSON.parse(readFileSync(new URL("../../workers/pipeline/wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "")) as {
  readonly vars: { readonly MAX_RETENTION_DAYS: string; readonly EVENTS_TABLE: EventsTarget };
};
const appOrigin = `http://127.0.0.1:${process.env.PORT ?? "8080"}`;
const env: JobEnv = {
  CLICKHOUSE_URL: environment.clickhouse.url,
  CLICKHOUSE_PIPELINE_PASSWORD: preview.pipelinePassword,
  APP_ORIGIN: appOrigin,
  JOBS_SECRET: preview.jobsSecret,
  MAX_RETENTION_DAYS: production.vars.MAX_RETENTION_DAYS,
  EVENTS_TABLE: production.vars.EVENTS_TABLE,
};
const deps = {
  run: (job: JobName) => runJob(job, env),
  off: offInPreview(parseRollupGate(process.env.ALL_TIME_ROLLUPS)),
  now: () => new Date(),
  log: (line: string) => console.error(line),
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

while (!(await serverAwaitsJobs())) await sleep(500);
const started = Date.now();
const failed = await firstRound(deps);
await writeJobsMarker(preview.jobsMarker, { revision: preview.revision, ranAt: new Date().toISOString(), failed });
if (failed.length > 0) {
  console.error(JSON.stringify({ event: "preview_jobs_failed", failed }));
  process.exit(1);
}
console.log(JSON.stringify({ event: "preview_jobs_ready", ms: Date.now() - started }));

const running = new Set<JobName>();
for (;;) {
  await sleep(60_000 - (Date.now() % 60_000) + 1_000);
  void tick(deps, running);
}

/** True once the health route waits at most for these jobs: the seed finished, PGlite and ClickHouse answer. */
async function serverAwaitsJobs(): Promise<boolean> {
  try {
    const response = await fetch(`${appOrigin}${HEALTH_PATH}`, { signal: AbortSignal.timeout(5_000) });
    return response.ok || (await response.text()).startsWith(`starting: ${JOBS_PENDING}`);
  } catch {
    return false;
  }
}
