/**
 * Every cron the pipeline Worker runs, and what each runs. `wrangler.jsonc` lists the same cron
 * strings under `triggers.crons`; `schedule.spec.ts` fails when the two lists differ.
 *
 * appMinute calls the Tallyo app (`POST /_parlor/tallyo/jobs/minute`), which owns Postgres and
 * billing policy: the usage cycle and edge publishing every minute (D37). The rest is data-plane work this Worker does against ClickHouse itself;
 * exclusions applies visitor exclusions within a minute, so reports return to rollups soon after one.
 */
export type JobName = "appMinute" | "exclusions" | "squash" | "demoTraffic" | "fxRates" | "retention" | "rollupBuilds";

export const SCHEDULE = {
  "* * * * *": ["appMinute", "exclusions"],
  "17 * * * *": ["squash", "demoTraffic"],
  "*/5 * * * *": ["rollupBuilds"],
  "5 1 * * *": ["fxRates", "retention"],
} as const satisfies Readonly<Record<string, readonly JobName[]>>;

export type Cron = keyof typeof SCHEDULE;

export function jobsFor(cron: string): readonly JobName[] {
  return (SCHEDULE as Readonly<Record<string, readonly JobName[]>>)[cron] ?? [];
}
