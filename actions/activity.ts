import { z } from "zod";

import { type LiveVisitors, liveVisitors, type SiteActivity, siteActivity } from "../analytics/index.js";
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
    run: (_, { db, site }): Promise<SiteActivity> => siteActivity(analyticsDeps(db), site),
  }),

  getLiveVisitors: siteAction({
    description:
      "Who is on a site right now: unique visitors (people merged across devices) with a browser event in the last " +
      "`windowMinutes` minutes, plus unique visitors for each of the last 30 minutes. Read straight from recent events, " +
      "never cached; cheap enough to poll every few seconds.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    run: (_, { db, site }): Promise<LiveVisitors> => liveVisitors(analyticsDeps(db), site),
  }),
};
