import { createClickHouseHttp } from "../../clickhouse/http.js";
import { type ConsumerDeps, consume, LIVE_RETRY, PARKED_RETRY } from "./consumer.js";
import { enforceRetention, type FxSource, refreshFxRates } from "./maintenance.js";
import { type JobName, jobsFor } from "./schedule.js";
import { squash } from "./squash.js";

/**
 * The pipeline Worker (D36): the queue consumer and the cron, a separate deployable from the
 * collect Worker and from the Parlor app. It is the only writer of ClickHouse event data
 * (events, person_overrides, fx_rates, mutations), as the `tallyo_pipeline` user.
 */
export interface PipelineEnv {
  readonly CLICKHOUSE_URL: string;
  readonly CLICKHOUSE_PIPELINE_PASSWORD: string;
  readonly APP_ORIGIN: string;
  readonly JOBS_SECRET: string;
  readonly FX_API_KEY: string;
}

export const LIVE_QUEUE = "tallyo-events";
export const PARKED_QUEUE = "tallyo-events-parked";

export default {
  async queue(batch: MessageBatch<unknown>, env: PipelineEnv): Promise<void> {
    const deps = consumerDeps(env);
    await consume(batch, deps, batch.queue === PARKED_QUEUE ? PARKED_RETRY : LIVE_RETRY);
  },

  async scheduled(controller: ScheduledController, env: PipelineEnv, ctx: ExecutionContext): Promise<void> {
    // Jobs of one cron run independently: one failing does not skip the others.
    const results = await Promise.allSettled(jobsFor(controller.cron).map((job) => run(job, env)));
    void ctx;
    void results;
    // TODO: log each rejection with the job name; rethrow if any failed so Cron Triggers shows it.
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
  };
}

async function run(job: JobName, env: PipelineEnv): Promise<void> {
  const { ch } = consumerDeps(env);
  switch (job) {
    case "appMinute":
      return callApp(env, "minute");
    case "squash":
      await squash(ch, new Date());
      return;
    case "fxRates":
      return refreshFxRates(ch, fxSource(env));
    case "retention":
      return enforceRetention(ch, new Date());
  }
}

/** The app's job endpoint; 2xx or throw. One call per minute crosses into the Parlor DO. */
async function callApp(env: PipelineEnv, job: "minute"): Promise<void> {
  // TODO: fetch(`${env.APP_ORIGIN}/_parlor/tallyo/jobs/${job}`, { method: "POST",
  //   headers: { authorization: `Bearer ${env.JOBS_SECRET}` }, signal: AbortSignal.timeout(50_000) })
  void env;
  void job;
  throw new Error("not implemented");
}

function fxSource(env: PipelineEnv): FxSource {
  // TODO: the provider's daily endpoint (open question: ECB-based free source vs a paid one
  // covering TWD reliably), keyed by FX_API_KEY.
  void env;
  throw new Error("not implemented");
}
