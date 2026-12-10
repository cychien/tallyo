import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import { cronsDue, SCHEDULE } from "./schedule.js";

test("wrangler's cron triggers are exactly the schedule's crons", () => {
  const jsonc = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  const config = JSON.parse(jsonc.replace(/^\s*\/\/.*$/gm, "")) as {
    readonly triggers: { readonly crons: readonly string[] };
  };
  expect([...config.triggers.crons].sort()).toEqual(Object.keys(SCHEDULE).sort());
});

test("MAX_RETENTION_DAYS is the longest plan's retention, so retention never drops a partition a plan still keeps", async () => {
  const { PLANS } = await import("../../billing/index.js");
  const jsonc = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
  const config = JSON.parse(jsonc.replace(/^\s*\/\/.*$/gm, "")) as { readonly vars: Readonly<Record<string, string>> };
  expect(Number(config.vars.MAX_RETENTION_DAYS)).toBe(Math.max(...Object.values(PLANS).map((plan) => plan.retentionDays)));
});

test("cronsDue fires each cron in the UTC minutes Cloudflare would", () => {
  expect(cronsDue(new Date("2026-12-09T03:01:00Z"))).toEqual(["* * * * *"]);
  expect(cronsDue(new Date("2026-12-09T03:05:00Z"))).toEqual(["* * * * *", "*/5 * * * *"]);
  expect(cronsDue(new Date("2026-12-09T03:17:30Z"))).toEqual(["* * * * *", "17 * * * *"]);
  expect(cronsDue(new Date("2026-12-09T01:05:00Z"))).toEqual(["* * * * *", "*/5 * * * *", "5 1 * * *"]);
});
