import type { RollupGate } from "../edge/data-plane.js";
import { cronsDue, type JobName, jobsFor } from "../workers/pipeline/schedule.js";
import type { JobsMarker } from "./marker.js";

/**
 * Jobs a preview skips: those that reach a third party or the public demo (src/lib/preview.ts), and the
 * rollup builds while ALL_TIME_ROLLUPS admits no site, since no report reads them then and on the
 * preview's small machine they would slow every page for minutes at a time.
 */
export function offInPreview(rollups: RollupGate): ReadonlySet<JobName> {
  return new Set<JobName>(rollups.kind === "closed" ? ["fxRates", "demoTraffic", "rollupBuilds"] : ["fxRates", "demoTraffic"]);
}

/**
 * What the seeded pages need before the preview reports healthy: exclusions, then the app's minute, whose
 * data-plane sync gives each site its first event. The builds take minutes and follow their crons.
 */
export const FIRST_ROUND: readonly JobName[] = ["exclusions", "appMinute"];

export interface CronDeps {
  readonly run: (job: JobName) => Promise<void>;
  readonly off: ReadonlySet<JobName>;
  readonly now: () => Date;
  readonly log: (line: string) => void;
}

export type JobFailure = JobsMarker["failed"][number];

export async function firstRound(deps: CronDeps): Promise<readonly JobFailure[]> {
  const failed: JobFailure[] = [];
  for (const job of FIRST_ROUND) {
    try {
      await deps.run(job);
    } catch (error) {
      failed.push({ job, error: String(error) });
      deps.log(JSON.stringify({ event: "job_failed", job, error: String(error) }));
    }
  }
  return failed;
}

/**
 * The jobs the pipeline Worker's crons fire in this minute, each started unless its last run is still
 * going, as Cloudflare would not overlap them either. Resolves when the started jobs settle.
 */
export function tick(deps: CronDeps, running: Set<JobName>): Promise<void> {
  const due = new Set(cronsDue(deps.now()).flatMap((cron) => jobsFor(cron)));
  const started = [...due].filter((job) => !deps.off.has(job) && !running.has(job));
  return Promise.all(
    started.map(async (job) => {
      running.add(job);
      try {
        await deps.run(job);
      } catch (error) {
        deps.log(JSON.stringify({ event: "job_failed", job, error: String(error) }));
      } finally {
        running.delete(job);
      }
    }),
  ).then(() => undefined);
}
