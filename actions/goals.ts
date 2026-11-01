import { z } from "zod";

import { type Matcher, matcherSchema } from "../analytics/index.js";
import { goals } from "../schema/index.js";
import { type GoalId, goalIdSchema, siteIdSchema } from "../tenancy/index.js";
import { siteAction } from "./define.js";

export interface GoalSummary {
  readonly id: GoalId;
  readonly name: string;
  readonly match: Matcher;
  readonly createdAt: string;
}

export const goalActions = {
  listGoals: siteAction({
    description: "List a site's goals. Use a goal's id in query metrics and funnel steps.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [goals],
    run: async (_input, ctx): Promise<readonly GoalSummary[]> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  createGoal: siteAction({
    description:
      "Create a goal: an event name, or a pageview path pattern (* matches anything), optionally " +
      "with property conditions. Goals cannot be edited; delete and create again to change one. " +
      "Reports compute goals from raw events, so a new goal applies to past data too.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      name: z.string().trim().min(1).max(80),
      match: matcherSchema,
    }),
    writes: [goals],
    run: async (_input, ctx): Promise<GoalSummary> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  deleteGoal: siteAction({
    description:
      "Delete a goal. It disappears from reports; saved reports that used it say so instead of breaking.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, goalId: goalIdSchema }),
    writes: [goals],
    confirm: true,
    run: async (_input, ctx): Promise<{ readonly deleted: GoalId }> => {
      // TODO: set deleted_at (tombstone). sites.pinned_goal_ids is left alone: getSite and the
      // overview read pinned goals joined to live goals, so a deleted goal drops out by derivation.
      void ctx;
      throw new Error("not implemented");
    },
  }),
};
