import { type ClickHouseHttp, createClickHouseHttp } from "../../clickhouse/http.js";
import type { EventsTarget } from "./consumer.js";
import { pruneGenerations, rebuildRollups } from "./calendar.js";
import { BUILD_BUDGET_MS, buildConversionRollups } from "./conversions.js";
import { runDemoTraffic } from "./demo.js";
import { applyExclusions } from "./exclusions.js";
import { enforceRetention, exchangeRateApi, refreshFxRates } from "./maintenance.js";
import type { JobName } from "./schedule.js";
import { squash } from "./squash.js";

/**
 * What the pipeline's cron jobs read: the Worker's vars and secrets in production, and the preview
 * machine's own services in a preview (scripts/preview/cron.ts).
 */
export interface JobEnv {
  readonly CLICKHOUSE_URL: string;
  readonly CLICKHOUSE_PIPELINE_PASSWORD: string;
  readonly APP_ORIGIN: string;
  readonly JOBS_SECRET: string;
  readonly FX_API_KEY?: string;
  readonly MAX_RETENTION_DAYS: string;
  readonly EVENTS_TABLE: EventsTarget;
}

export function pipelineClickHouse(env: Pick<JobEnv, "CLICKHOUSE_URL" | "CLICKHOUSE_PIPELINE_PASSWORD">): ClickHouseHttp {
  return createClickHouseHttp({ url: env.CLICKHOUSE_URL, user: "tallyo_pipeline", password: env.CLICKHOUSE_PIPELINE_PASSWORD });
}

export async function runJob(job: JobName, env: JobEnv): Promise<void> {
  const ch = pipelineClickHouse(env);
  switch (job) {
    case "appMinute":
      return callApp(env, "minute");
    case "exclusions": {
      const { applied, merging } = await applyExclusions(ch, new Date());
      if (applied + merging > 0) console.log(JSON.stringify({ event: "exclusions_applied", applied, merging }));
      return;
    }
    case "squash":
      await squash(ch, new Date());
      return;
    case "demoTraffic": {
      if (env.EVENTS_TABLE !== "events_v2") return;
      const { written } = await runDemoTraffic(ch, new Date());
      console.log(JSON.stringify({ event: "demo_traffic", written }));
      return;
    }
    case "fxRates":
      return refreshFxRates(ch, exchangeRateApi(env.FX_API_KEY ?? ""));
    case "rollupBuilds": {
      // One budget for both builders, under the five-minute cron interval, so runs never overlap.
      const deadline = new Date(Date.now() + BUILD_BUDGET_MS);
      await rebuildRollups(ch, new Date(), deadline);
      await buildConversionRollups(ch, new Date(), deadline);
      await pruneGenerations(ch, new Date());
      return;
    }
    case "retention":
      await enforceRetention(ch, new Date(), Number(env.MAX_RETENTION_DAYS));
      return;
  }
}

/** The app's job endpoint; 2xx or throw. One call per minute crosses into the Parlor DO. */
async function callApp(env: JobEnv, job: "minute"): Promise<void> {
  const response = await fetch(`${env.APP_ORIGIN}/_parlor/tallyo/jobs/${job}`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.JOBS_SECRET}` },
    signal: AbortSignal.timeout(50_000),
  });
  if (!response.ok) throw new Error(`App job ${job} answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}
