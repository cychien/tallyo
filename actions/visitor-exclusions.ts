import { ActionError } from "@parlor/core";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { visitorProfile } from "../analytics/index.js";
import { defineMessages, requestLocale } from "../i18n/index.js";
import { user, visitorExclusions } from "../schema/index.js";
import { platform } from "../platform/index.js";
import { formatScope, siteIdSchema } from "../tenancy/index.js";
import { siteAction } from "./define.js";
import { analyticsDeps } from "./snapshots.js";

const errors = defineMessages({
  "zh-TW": { notFound: "找不到這位訪客。" },
  "zh-CN": { notFound: "找不到这位访客。" },
  en: { notFound: "This visitor wasn't found." },
});

const visitorIdSchema = z.string().regex(/^\d{1,20}$/).describe("A visitor's id, from listVisitors");

export interface ExcludedVisitor {
  /** The person's id, as listVisitors names the visitor. */
  readonly id: string;
  readonly userId: string | null;
  readonly anonymousId: string | null;
  readonly country: string;
  readonly city: string;
  readonly excludedAt: string;
  /** Who excluded them; null when that member's account is gone. */
  readonly excludedBy: string | null;
}

export const visitorExclusionActions = {
  listExcludedVisitors: siteAction({
    description: "The visitors taken out of a site's numbers with excludeVisitor, latest first, each with who excluded them and when.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    reads: [visitorExclusions],
    run: async (_, { db, org, site }): Promise<readonly ExcludedVisitor[]> => {
      const rows = await db
        .select({ exclusion: visitorExclusions, excludedBy: user.name })
        .from(visitorExclusions)
        .leftJoin(user, eq(user.id, visitorExclusions.excludedBy))
        .where(and(eq(visitorExclusions.scope, formatScope(org)), eq(visitorExclusions.siteId, site.id)))
        .orderBy(desc(visitorExclusions.excludedAt));
      return rows.map(({ exclusion, excludedBy }) => ({
        id: exclusion.personId,
        userId: exclusion.userId,
        anonymousId: exclusion.anonymousId,
        country: exclusion.country,
        city: exclusion.city,
        excludedAt: exclusion.excludedAt.toISOString(),
        excludedBy,
      }));
    },
  }),

  excludeVisitor: siteAction({
    description:
      "Take one visitor (a person, every device merged into them) out of the site's numbers: from then on every report, the visitor " +
      "lists, live views and widgets leave out all their visits, events and orders, past and future. Nothing is deleted; " +
      "restoreVisitor brings them back. For the site's own staff, testers or a bot that got through, not for a real customer.",
    role: "admin",
    confirm: true,
    input: z.object({ siteId: siteIdSchema, visitorId: visitorIdSchema }),
    writes: [visitorExclusions],
    run: async ({ visitorId }, ctx): Promise<void> => {
      const profile = await visitorProfile(analyticsDeps(ctx.db), ctx.site, visitorId);
      if (!profile) throw new ActionError("not_found", errors.in(requestLocale(ctx.request))("notFound"));
      const [added] = await ctx.db
        .insert(visitorExclusions)
        .values({
          scope: formatScope(ctx.org),
          siteId: ctx.site.id,
          personId: profile.id,
          userId: profile.userId,
          anonymousId: profile.anonymousId,
          country: profile.latest.country,
          city: profile.latest.city,
          excludedBy: ctx.access.caller.kind === "member" ? ctx.access.caller.userId : `key:${ctx.access.caller.keyId}`,
        })
        .onConflictDoNothing()
        .returning({ excludedAt: visitorExclusions.excludedAt });
      if (added) await writeExclusion(ctx.site.chId, profile.id, added.excludedAt.getTime(), true);
    },
  }),

  restoreVisitor: siteAction({
    description: "Bring an excluded visitor back into the site's numbers, with all their history, including what they did while excluded.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, visitorId: visitorIdSchema }),
    writes: [visitorExclusions],
    run: async ({ visitorId }, { db, org, site }): Promise<void> => {
      const [removed] = await db
        .delete(visitorExclusions)
        .where(and(eq(visitorExclusions.scope, formatScope(org)), eq(visitorExclusions.siteId, site.id), eq(visitorExclusions.personId, visitorId)))
        .returning({ personId: visitorExclusions.personId });
      if (removed) await writeExclusion(site.chId, removed.personId, platform().now().getTime(), false);
    },
  }),
};

/** ClickHouse's copy of one exclusion change; the minute sweep (`syncExclusions`) writes any this misses. */
async function writeExclusion(chId: number, personId: string, version: number, excluded: boolean): Promise<void> {
  await platform().control.insert("visitor_exclusions", [{ site_id: chId, person_id: personId, version, excluded: excluded ? 1 : 0 }]);
}
