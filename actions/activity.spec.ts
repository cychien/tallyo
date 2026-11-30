import { getTableName } from "drizzle-orm";
import { describe, expect, test } from "vitest";

import { LIVE_TAG } from "../platform/live.js";
import { visitorExclusions } from "../schema/index.js";
import { activityActions } from "./activity.js";

type Reads = (input: Record<string, unknown>) => readonly unknown[];

describe("what the live views read", () => {
  const reads = (name: keyof typeof activityActions) => (activityActions[name] as unknown as { readonly reads: Reads }).reads;

  const exclusions = [getTableName(visitorExclusions)];

  test("the newest page of live events and who is online are asked again when the site receives events", () => {
    expect(reads("getLiveEvents")({ siteId: "site_a" })).toEqual([[LIVE_TAG, "site_a"], exclusions]);
    expect(reads("getLiveVisitors")({ siteId: "site_a" })).toEqual([[LIVE_TAG, "site_a"], exclusions]);
  });

  test("a page further back, or what came since a cursor, is not, but every live view is asked again when a visitor is excluded or restored", () => {
    expect(reads("getLiveEvents")({ siteId: "site_a", before: "cursor" })).toEqual([exclusions]);
    expect(reads("getLiveEvents")({ siteId: "site_a", since: "2026-11-21T00:00:00.000Z" })).toEqual([exclusions]);
  });
});
