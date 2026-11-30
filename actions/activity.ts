import { getTableName } from "drizzle-orm";
import { z } from "zod";

import { decodeLiveCursor, type LiveEvents, liveEvents, type LiveVisitors, liveVisitors, type SiteActivity, siteActivity } from "../analytics/index.js";
import { LIVE_TAG } from "../platform/live.js";
import { visitorExclusions } from "../schema/index.js";
import { siteIdSchema } from "../tenancy/index.js";
import { siteAction } from "./define.js";
import { analyticsDeps } from "./snapshots.js";

export const activityActions = {
  getSiteActivity: siteAction({
    description:
      "Whether a site's tracking works: when it last received an event (null when none in the last 30 days) and " +
      "its first visit (city, country, landing page, time). Cheap enough to poll every few seconds while waiting for a first visitor.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: ({ siteId }) => [[LIVE_TAG, siteId], [getTableName(visitorExclusions)]],
    run: (_, { db, site }): Promise<SiteActivity> => siteActivity(analyticsDeps(db), site),
  }),

  getLiveVisitors: siteAction({
    description:
      "Who is on a site right now: unique visitors (people merged across devices) with a browser event in the last " +
      "`windowMinutes` minutes, plus unique visitors for each of the last 30 minutes. Read straight from recent events, " +
      "never cached; cheap enough to poll every few seconds.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: ({ siteId }) => [[LIVE_TAG, siteId], [getTableName(visitorExclusions)]],
    run: (_, { db, site }): Promise<LiveVisitors> => liveVisitors(analyticsDeps(db), site),
  }),

  getLiveEvents: siteAction({
    description:
      "The events a site recorded in the last 15 minutes, newest first by when they were received, 50 at a time, to check that " +
      "tracking and identify work: each event's name, distinct id (anonymous for a browser that has not called identify), the " +
      "person it belongs to (personId, the visitor page's id), page, properties and revenue. Pass the answer's `older` as `before` " +
      "for the next 50 further back (null once the window is exhausted), or its `next` as `since` to get only events written " +
      "after it. Never cached; cheap enough to poll every few seconds. An event stamped more than 30 minutes before it was " +
      "received is not listed.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      since: z.iso.datetime().optional().describe("The `next` of the previous answer; only events written after it"),
      before: z
        .string()
        .max(200)
        .refine((value) => decodeLiveCursor(value) !== null, "Not a cursor this tool returned")
        .optional()
        .describe("The `older` of the previous page; the 50 events before it"),
    }),
    // Only the newest page changes when events arrive; a page further back, or what came since a cursor, does not.
    reads: ({ siteId, since, before }) => (since || before ? [[getTableName(visitorExclusions)]] : [[LIVE_TAG, siteId], [getTableName(visitorExclusions)]]),
    run: ({ since, before }, { db, site }): Promise<LiveEvents> => liveEvents(analyticsDeps(db), site, { since: since ? new Date(since) : undefined, before }),
  }),
};
