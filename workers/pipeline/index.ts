import { createClickHouseHttp } from "../../clickhouse/http.js";
import { CLICKS_QUEUE, type ConsumerDeps, consume, consumeClicks, type EventsTarget, forwardParked, LIVE_RETRY, type LiveQueue, PARKED_QUEUE } from "./consumer.js";
import { enforceRetention, exchangeRateApi, type FxSource, refreshFxRates } from "./maintenance.js";
import { type JobName, jobsFor } from "./schedule.js";
import { pruneGenerations, rebuildRollups } from "./calendar.js";
import { BUILD_BUDGET_MS, buildConversionRollups } from "./conversions.js";
import { runDemoTraffic } from "./demo.js";
import { applyExclusions } from "./exclusions.js";
import { squash } from "./squash.js";

/**
 * The pipeline Worker (D36): the queue consumer and the cron, a separate deployable from the
 * collect Worker and from the Parlor app. It is the only writer of ClickHouse event data
 * (events, person_overrides, fx_rates, mutations), as the `tallyo_pipeline` user.
 */
interface PipelineEnv {
  readonly CLICKHOUSE_URL: string;
  readonly CLICKHOUSE_PIPELINE_PASSWORD: string;
  readonly APP_ORIGIN: string;
  readonly JOBS_SECRET: string;
  readonly FX_API_KEY?: string;
  readonly MAX_RETENTION_DAYS: string;
  readonly EVENTS_TABLE: EventsTarget;
  readonly LIVE: LiveQueue;
}

export default {
  async queue(batch: MessageBatch<unknown>, env: PipelineEnv, ctx: ExecutionContext): Promise<void> {
    const deps = consumerDeps(env);
    if (batch.queue === PARKED_QUEUE) await forwardParked(batch, env.LIVE, deps);
    else if (batch.queue === CLICKS_QUEUE) await consumeClicks(batch, deps, LIVE_RETRY);
    else await consume(batch, { ...deps, written: (sites) => ctx.waitUntil(nudgeApp(env, sites)) }, LIVE_RETRY);
  },

  async scheduled(controller: ScheduledController, env: PipelineEnv, ctx: ExecutionContext): Promise<void> {
    // Jobs of one cron run independently: one failing does not skip the others.
    void ctx;
    const jobs = jobsFor(controller.cron);
    const results = await Promise.allSettled(jobs.map((job) => run(job, env)));
    const failed = results.flatMap((result, index) =>
      result.status === "rejected" ? [{ job: jobs[index]!, error: String(result.reason) }] : [],
    );
    for (const failure of failed) console.error(JSON.stringify({ event: "job_failed", ...failure }));
    if (failed.length > 0) throw new Error(`Jobs failed: ${failed.map((failure) => failure.job).join(", ")}`);
  },
};

function consumerDeps(env: PipelineEnv): ConsumerDeps {
  return {
    ch: createClickHouseHttp({
      url: env.CLICKHOUSE_URL,
      user: "tallyo_pipeline",
      password: env.CLICKHOUSE_PIPELINE_PASSWORD,
    }),
    now: () => new Date(),
    log: (event, detail) => console.log(JSON.stringify({ event, ...detail })),
    target: env.EVENTS_TABLE === "events_v2" ? "events_v2" : "events",
  };
}

async function run(job: JobName, env: PipelineEnv): Promise<void> {
  const { ch } = consumerDeps(env);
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
      return refreshFxRates(ch, fxSource(env));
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
async function callApp(env: PipelineEnv, job: "minute"): Promise<void> {
  const response = await fetch(`${env.APP_ORIGIN}/_parlor/tallyo/jobs/${job}`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.JOBS_SECRET}` },
    signal: AbortSignal.timeout(50_000),
  });
  if (!response.ok) throw new Error(`App job ${job} answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

/**
 * Tells the app which sites just got events, so their notifications go out within seconds
 * (docs/notifications.md). Best effort: the app's minute job re-reads active sites anyway.
 */
async function nudgeApp(env: PipelineEnv, sites: readonly number[]): Promise<void> {
  try {
    const response = await fetch(`${env.APP_ORIGIN}/_parlor/tallyo/jobs/fresh`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.JOBS_SECRET}`, "content-type": "application/json" },
      body: JSON.stringify({ sites }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error(JSON.stringify({ event: "nudge_failed", status: response.status }));
  } catch (error) {
    console.error(JSON.stringify({ event: "nudge_failed", error: String(error) }));
  }
}

function fxSource(env: PipelineEnv): FxSource {
  return exchangeRateApi(env.FX_API_KEY ?? "");
}
