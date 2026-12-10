import { CLICKS_QUEUE, type ConsumerDeps, consume, consumeClicks, forwardParked, LIVE_RETRY, type LiveQueue, PARKED_QUEUE } from "./consumer.js";
import { type JobEnv, pipelineClickHouse, runJob } from "./jobs.js";
import { jobsFor } from "./schedule.js";

/**
 * The pipeline Worker (D36): the queue consumer and the cron, a separate deployable from the
 * collect Worker and from the Parlor app. It is the only writer of ClickHouse event data
 * (events, person_overrides, fx_rates, mutations), as the `tallyo_pipeline` user.
 */
interface PipelineEnv extends JobEnv {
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
    const results = await Promise.allSettled(jobs.map((job) => runJob(job, env)));
    const failed = results.flatMap((result, index) =>
      result.status === "rejected" ? [{ job: jobs[index]!, error: String(result.reason) }] : [],
    );
    for (const failure of failed) console.error(JSON.stringify({ event: "job_failed", ...failure }));
    if (failed.length > 0) throw new Error(`Jobs failed: ${failed.map((failure) => failure.job).join(", ")}`);
  },
};

function consumerDeps(env: PipelineEnv): ConsumerDeps {
  return {
    ch: pipelineClickHouse(env),
    now: () => new Date(),
    log: (event, detail) => console.log(JSON.stringify({ event, ...detail })),
    target: env.EVENTS_TABLE === "events_v2" ? "events_v2" : "events",
  };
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
