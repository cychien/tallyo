import { ActionError } from "@parlor/core";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";

import { type Matcher, matcherSchema } from "../analytics/index.js";
import { platform } from "../platform/index.js";
import { requireGoalRoom } from "../billing/index.js";
import { goals, sites } from "../schema/index.js";
import { formatScope, type GoalId, goalIdSchema, newId, siteIdSchema } from "../tenancy/index.js";
import { siteAction } from "./define.js";

export interface GoalSummary {
  readonly id: GoalId;
  readonly name: string;
  readonly match: Matcher;
  readonly createdAt: string;
  /** Set while the goal is archived: it is not counted against the plan, offered or computed until restored. */
  readonly archivedAt: string | null;
}

function summaryOf(row: typeof goals.$inferSelect): GoalSummary {
  return { id: row.id as GoalId, name: row.name, match: row.matcher, createdAt: row.createdAt.toISOString(), archivedAt: row.archivedAt?.toISOString() ?? null };
}

export const goalActions = {
  listGoals: siteAction({
    description:
      "List a site's goals. Use a goal's id in query metrics and funnel steps. `archived: true` lists the archived ones instead: " +
      "they are kept as they were, not counted against the plan's goals and not computed, until restoreGoal brings them back.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, archived: z.boolean().default(false) }),
    reads: [goals],
    run: async ({ siteId, archived }, { db, org }): Promise<readonly GoalSummary[]> => {
      const rows = await db
        .select()
        .from(goals)
        .where(and(eq(goals.scope, formatScope(org)), eq(goals.siteId, siteId), isNull(goals.deletedAt), archived ? isNotNull(goals.archivedAt) : isNull(goals.archivedAt)))
        .orderBy(goals.createdAt);
      return rows.map(summaryOf);
    },
  }),

  createGoal: siteAction({
    description:
      "Create a goal: an event name, or a pageview path pattern (* matches anything), optionally " +
      "with property conditions. Reports compute goals from raw events, so a new goal applies to past data too.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      name: z.string().trim().min(1).max(80),
      match: matcherSchema,
    }),
    writes: [goals],
    run: async ({ siteId, name, match }, { db, org, access }): Promise<GoalSummary> => {
      await requireGoalRoom(db, formatScope(org), siteId);
      const [row] = await db
        .insert(goals)
        .values({
          id: newId("goal"),
          scope: formatScope(org),
          siteId,
          name,
          matcher: match,
          createdBy: access.caller.kind === "member" ? access.caller.userId : `key:${access.caller.keyId}`,
        })
        .returning();
      return summaryOf(row!);
    },
  }),

  updateGoal: siteAction({
    description:
      "Rename a goal or change what completes it. Reports compute goals from raw events, so the new definition applies to past data too; " +
      "saved reports, funnels and pins that use the goal follow it.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      goalId: goalIdSchema,
      name: z.string().trim().min(1).max(80),
      match: matcherSchema,
    }),
    writes: [goals],
    run: async ({ siteId, goalId, name, match }, { db, org }): Promise<GoalSummary> => {
      const [row] = await db
        .update(goals)
        .set({ name, matcher: match })
        .where(and(eq(goals.id, goalId), eq(goals.scope, formatScope(org)), eq(goals.siteId, siteId), isNull(goals.deletedAt), isNull(goals.archivedAt)))
        .returning();
      if (!row) throw new ActionError("not_found", `No goal ${goalId} on this site.`);
      return summaryOf(row);
    },
  }),

  archiveGoal: siteAction({
    description:
      "Archive a goal: it leaves the goals list and the overview, stops counting against the plan's goals, and saved reports and funnels that use it " +
      "say so instead of computing it. Nothing is lost: restoreGoal brings it back as it was.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, goalId: goalIdSchema }),
    writes: [goals, sites],
    run: async ({ siteId, goalId }, { db, org }): Promise<GoalSummary> => {
      const [row] = await db
        .update(goals)
        .set({ archivedAt: platform().now() })
        .where(and(eq(goals.id, goalId), eq(goals.scope, formatScope(org)), eq(goals.siteId, siteId), isNull(goals.deletedAt), isNull(goals.archivedAt)))
        .returning();
      if (!row) throw new ActionError("not_found", `No goal ${goalId} in this site's list; call listGoals.`);
      return summaryOf(row);
    },
  }),

  restoreGoal: siteAction({
    description: "Bring an archived goal back to the site's goals. Refused while the site has as many goals as the plan allows.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, goalId: goalIdSchema }),
    writes: [goals, sites],
    run: async ({ siteId, goalId }, { db, org }): Promise<GoalSummary> => {
      const scope = formatScope(org);
      await requireGoalRoom(db, scope, siteId);
      const [row] = await db
        .update(goals)
        .set({ archivedAt: null })
        .where(and(eq(goals.id, goalId), eq(goals.scope, scope), eq(goals.siteId, siteId), isNull(goals.deletedAt), isNotNull(goals.archivedAt)))
        .returning();
      if (!row) throw new ActionError("not_found", `No archived goal ${goalId} on this site; call listGoals with archived: true.`);
      return summaryOf(row);
    },
  }),

  deleteGoal: siteAction({
    description:
      "Delete a goal. It disappears from reports; saved reports that used it say so instead of breaking.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, goalId: goalIdSchema }),
    writes: [goals],
    confirm: true,
    run: async ({ siteId, goalId }, { db, org }): Promise<{ readonly deleted: GoalId }> => {
      const updated = await db
        .update(goals)
        .set({ deletedAt: platform().now() })
        .where(and(eq(goals.id, goalId), eq(goals.scope, formatScope(org)), eq(goals.siteId, siteId), isNull(goals.deletedAt)))
        .returning({ id: goals.id });
      if (updated.length === 0) throw new ActionError("not_found", `No goal ${goalId} on this site.`);
      return { deleted: goalId };
    },
  }),
};
