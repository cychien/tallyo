import { describe, expect, test } from "vitest";

import { type JobName, SCHEDULE } from "../workers/pipeline/schedule.js";
import { type CronDeps, FIRST_ROUND, firstRound, offInPreview, tick } from "./cron.js";

const CLOSED = offInPreview({ kind: "closed" });

function recorder(at: string, failing: ReadonlySet<JobName> = new Set()): CronDeps & { readonly ran: JobName[]; readonly logged: string[] } {
  const ran: JobName[] = [];
  const logged: string[] = [];
  return {
    ran,
    logged,
    off: CLOSED,
    run: async (job) => {
      ran.push(job);
      if (failing.has(job)) throw new Error(`${job} broke`);
    },
    now: () => new Date(at),
    log: (line) => logged.push(line),
  };
}

describe("the preview's cron", () => {
  test("its first round runs the every-minute jobs, the app's minute last, and none that is off", () => {
    expect(new Set(FIRST_ROUND)).toEqual(new Set(SCHEDULE["* * * * *"]));
    expect(FIRST_ROUND.at(-1)).toBe("appMinute");
    expect(FIRST_ROUND.filter((job) => CLOSED.has(job))).toEqual([]);
  });

  test("the first round runs on past a failing job and reports it", async () => {
    const deps = recorder("2026-12-09T03:01:00Z", new Set(["exclusions"]));
    expect(await firstRound(deps)).toEqual([{ job: "exclusions", error: "Error: exclusions broke" }]);
    expect(deps.ran).toEqual(FIRST_ROUND);
  });

  test("a tick fires the minute's crons and never a job that is off in a preview", async () => {
    const deps = recorder("2026-12-09T01:05:00Z");
    await tick(deps, new Set());
    expect(deps.ran.sort()).toEqual(["appMinute", "exclusions", "retention"]);
  });

  test("the rollups build only while ALL_TIME_ROLLUPS admits a site, as only then a report reads them", async () => {
    const deps = { ...recorder("2026-12-09T03:05:00Z"), off: offInPreview({ kind: "sites", siteIds: new Set(["site_preview"]) }) };
    await tick(deps, new Set());
    expect(deps.ran.sort()).toEqual(["appMinute", "exclusions", "rollupBuilds"]);
  });

  test("a tick leaves a job whose last run is still going", async () => {
    const deps = { ...recorder("2026-12-09T03:05:00Z"), off: offInPreview({ kind: "open" }) };
    await tick(deps, new Set(["rollupBuilds"]));
    expect(deps.ran.sort()).toEqual(["appMinute", "exclusions"]);
  });
});
