import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import { SCHEDULE } from "./schedule.js";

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
