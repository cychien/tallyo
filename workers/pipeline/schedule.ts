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

/** The crons due in the UTC minute of `at`, as Cloudflare fires them; for a host with no cron of its own. */
export function cronsDue(at: Date): readonly Cron[] {
  const now = [at.getUTCMinutes(), at.getUTCHours(), at.getUTCDate(), at.getUTCMonth() + 1, at.getUTCDay()];
  return (Object.keys(SCHEDULE) as Cron[]).filter((cron) => cron.split(" ").every((field, index) => fieldMatches(field, now[index]!)));
}

function fieldMatches(field: string, value: number): boolean {
  if (field === "*") return true;
  const step = /^\*\/(\d+)$/.exec(field);
  if (step) return value % Number(step[1]) === 0;
  if (/^\d+$/.test(field)) return value === Number(field);
  throw new Error(`Cron field ${JSON.stringify(field)} is not *, */n or a number`);
}
