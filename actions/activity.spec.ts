import { describe, expect, test } from "vitest";

import { LIVE_TAG } from "../platform/live.js";
import { activityActions } from "./activity.js";

type Reads = (input: Record<string, unknown>) => readonly unknown[];

describe("what the live views read", () => {
  const reads = (name: keyof typeof activityActions) => (activityActions[name] as unknown as { readonly reads: Reads }).reads;

  test("the newest page of live events and who is online are asked again when the site receives events", () => {
    expect(reads("getLiveEvents")({ siteId: "site_a" })).toEqual([[LIVE_TAG, "site_a"]]);
    expect(reads("getLiveVisitors")({ siteId: "site_a" })).toEqual([[LIVE_TAG, "site_a"]]);
  });

  test("a page further back, or what came since a cursor, is not", () => {
    expect(reads("getLiveEvents")({ siteId: "site_a", before: "cursor" })).toEqual([]);
    expect(reads("getLiveEvents")({ siteId: "site_a", since: "2026-11-21T00:00:00.000Z" })).toEqual([]);
  });
});
