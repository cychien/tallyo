import { ActionError } from "@parlor/core";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import {
  filterSchema,
  listVisitors,
  MAX_VISITORS,
  rangeSchema,
  VISITOR_KINDS,
  VISITOR_SEGMENTS,
  type VisitorGoal,
  type VisitorList,
  type VisitorProfile,
  visitorProfile,
  type VisitorSegment,
  type VisitorTimeline,
  visitorTimeline,
} from "../analytics/index.js";
import { defineMessages, requestLocale } from "../i18n/index.js";
import { goals, visitorExclusions } from "../schema/index.js";
import { formatScope, goalIdSchema, siteIdSchema } from "../tenancy/index.js";
import { type SiteContext, siteAction } from "./define.js";
import { analyticsDeps } from "./snapshots.js";

const errors = defineMessages({
  "zh-TW": { notFound: "找不到這位訪客。" },
  "zh-CN": { notFound: "找不到这位访客。" },
  en: { notFound: "This visitor wasn't found." },
});

const visitorIdSchema = z.string().regex(/^\d{1,20}$/).describe("A visitor's id, from listVisitors");

/** The site's goals in creation order, so the first a goal-completing event matches names it. */
async function siteGoals({ db, org, site }: Pick<SiteContext, "db" | "org" | "site">): Promise<readonly (VisitorGoal & { readonly id: string })[]> {
  const rows = await db
    .select({ id: goals.id, name: goals.name, matcher: goals.matcher })
    .from(goals)
    .where(and(eq(goals.scope, formatScope(org)), eq(goals.siteId, site.id), isNull(goals.deletedAt), isNull(goals.archivedAt)))
    .orderBy(goals.createdAt);
  return rows;
}

/** A goal id names the goal's completers; one no longer on the site keeps no one. */
function segmentOf(segment: string | undefined, goals: readonly (VisitorGoal & { readonly id: string })[]): VisitorSegment | undefined {
  if (segment === undefined) return undefined;
  return VISITOR_SEGMENTS.find((name) => name === segment) ?? { goal: goals.find((goal) => goal.id === segment)?.matcher ?? null };
}

export const visitorActions = {
  listVisitors: siteAction({
    description:
      "The people who visited a site in a range, latest first: each person's devices merged, with the user id the site identified " +
      "them with (null for an anonymous visitor), where and on what they were last seen, their latest page, event or completed goal, " +
      "their first source over all history, their visits and revenue over all history (the same numbers as getVisitor), and whether they are online now. The range, filters " +
      "and attribution are the site pages' own; a filter keeps the people with a matching visit. `kind` keeps everyone, anonymous " +
      "visitors or identified users; `search` keeps people with an event whose user id, page or event name contains it. `segment` keeps " +
      "the people an overview number counts: paying (an order in the range), bounced (a visit in the range with no event after its entry), " +
      "online (on the site now, whatever the range), or a goal id (completed that goal in the range). `counts` " +
      "counts all of them, before `kind` and the limit; `offset` skips people for a later page.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      range: rangeSchema.default({ last: "30d" }),
      filters: z.array(filterSchema).max(20).default([]),
      kind: z.enum(VISITOR_KINDS).default("all"),
      search: z.string().trim().max(200).default(""),
      segment: z.union([z.enum(VISITOR_SEGMENTS), goalIdSchema]).optional(),
      limit: z.number().int().min(1).max(MAX_VISITORS).default(50),
      offset: z.number().int().min(0).max(1_000_000).default(0).describe("People to skip, for a later page"),
    }),
    reads: [goals, visitorExclusions],
    run: async ({ range, filters, kind, search, segment, limit, offset }, ctx): Promise<VisitorList> => {
      const goals = await siteGoals(ctx);
      return listVisitors(analyticsDeps(ctx.db), ctx.site, { range, filters, kind, search, segment: segmentOf(segment, goals), limit, offset, goals });
    },
  }),

  getVisitor: siteAction({
    description:
      "One person over all their history: the user id they were identified with, the anonymous browsers merged into them, their visits " +
      "and revenue, where and on what they were last seen, and where they first came from. Their events come from visitorEvents.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, visitorId: visitorIdSchema }),
    reads: [visitorExclusions],
    run: async ({ visitorId }, ctx): Promise<VisitorProfile> => {
      const profile = await visitorProfile(analyticsDeps(ctx.db), ctx.site, visitorId);
      if (!profile) throw new ActionError("not_found", errors.in(requestLocale(ctx.request))("notFound"));
      return profile;
    },
  }),

  visitorEvents: siteAction({
    description:
      "A person's events across all their devices, newest first, 200 at a time: pageviews, events with their properties, identify, " +
      "orders and the goals they completed; each visit's entry also comes as an `entry` with its source. Pass `next` as `before` for older ones.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      visitorId: visitorIdSchema,
      before: z.iso.datetime().optional().describe("The `next` of the previous page; omit for the newest events"),
    }),
    reads: [goals, visitorExclusions],
    run: async ({ visitorId, before }, ctx): Promise<VisitorTimeline> =>
      visitorTimeline(analyticsDeps(ctx.db), ctx.site, visitorId, { before: before ? new Date(before) : undefined, goals: await siteGoals(ctx) }),
  }),
};
