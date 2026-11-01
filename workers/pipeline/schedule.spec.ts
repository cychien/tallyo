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
