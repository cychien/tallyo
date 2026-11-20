import { z } from "zod";

import { type LiveEvents, liveEvents, type LiveVisitors, liveVisitors, type SiteActivity, siteActivity } from "../analytics/index.js";
import { LIVE_TAG } from "../platform/live.js";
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
    reads: ({ siteId }) => [[LIVE_TAG, siteId]],
    run: (_, { db, site }): Promise<SiteActivity> => siteActivity(analyticsDeps(db), site),
  }),

  getLiveVisitors: siteAction({
    description:
      "Who is on a site right now: unique visitors (people merged across devices) with a browser event in the last " +
      "`windowMinutes` minutes, plus unique visitors for each of the last 30 minutes. Read straight from recent events, " +
      "never cached; cheap enough to poll every few seconds.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: ({ siteId }) => [[LIVE_TAG, siteId]],
    run: (_, { db, site }): Promise<LiveVisitors> => liveVisitors(analyticsDeps(db), site),
  }),

  getLiveEvents: siteAction({
    description:
      "The events a site recorded in the last 5 minutes, newest first (at most 100), to check that tracking and identify " +
      "work: each event's name, distinct id (anonymous for a browser that has not called identify), page, properties and " +
      "revenue. Pass the previous answer's `next` as `since` to get only events written after it. Never cached; cheap enough " +
      "to poll every few seconds. An event stamped more than 30 minutes before it was written is not listed.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      since: z.iso.datetime().optional().describe("The `next` of the previous answer; omit for the last 5 minutes"),
    }),
    reads: ({ siteId }) => [[LIVE_TAG, siteId]],
    run: ({ since }, { db, site }): Promise<LiveEvents> => liveEvents(analyticsDeps(db), site, since ? new Date(since) : undefined),
  }),
};
