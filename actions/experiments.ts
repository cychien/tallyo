import { ActionError } from "@parlor/core";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import {
  type ExperimentResult,
  type ExperimentSpecInput,
  experimentSpecSchema,
  experimentWindow,
  rangeSchema,
  type ResolvedRange,
  runExperiment,
} from "../analytics/index.js";
import { localDate } from "../ingest/index.js";
import { platform } from "../platform/index.js";
import { experiments, goals, linkOwners, links } from "../schema/index.js";
import { type ExperimentId, experimentIdSchema, formatScope, newId, siteIdSchema } from "../tenancy/index.js";
import { type SiteContext, siteAction } from "./define.js";
import { analyticsDeps } from "./snapshots.js";

/** An experiment's numbers inside a report range, with the range's local dates. */
export interface ExperimentNumbers {
  readonly range: ResolvedRange;
  /** Null for a planned experiment, or one that did not run in the range. */
  readonly result: ExperimentResult | null;
}

export type ExperimentStatus = "planned" | "running" | "ended";

export interface ExperimentSummary {
  readonly id: ExperimentId;
  /** The sentence the experiment pushes, e.g. 提高電子報讀者進入產品示範頁的比例. */
  readonly goal: string;
  readonly hypothesis: string | null;
  readonly spec: ExperimentSpecInput;
  readonly status: ExperimentStatus;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly endedAt: string | null;
  /** The site-local dates it ran, to its end or today; null while planned. */
  readonly period: { readonly from: string; readonly to: string } | null;
}

type ExperimentRow = typeof experiments.$inferSelect;

/** The site-local dates an experiment ran, from its start to its end (or today). */
function periodOf(row: ExperimentRow, timezone: string): ExperimentSummary["period"] {
  if (!row.startedAt) return null;
  const end = row.endedAt ? new Date(Math.max(row.startedAt.getTime(), row.endedAt.getTime() - 1)) : platform().now();
  return { from: localDate(row.startedAt, timezone), to: localDate(end, timezone) };
}

function summaryOf(ctx: SiteContext, row: ExperimentRow): ExperimentSummary {
  return {
    id: row.id as ExperimentId,
    goal: row.goal,
    hypothesis: row.hypothesis,
    spec: row.spec,
    status: row.endedAt ? "ended" : row.startedAt ? "running" : "planned",
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    period: periodOf(row, ctx.site.timezone),
  };
}

function ownedBy(ctx: SiteContext, experimentId: ExperimentId) {
  return and(eq(experiments.id, experimentId), eq(experiments.scope, formatScope(ctx.org)), eq(experiments.siteId, ctx.site.id));
}

async function experimentRow(ctx: SiteContext, experimentId: ExperimentId): Promise<ExperimentRow> {
  const [row] = await ctx.db.select().from(experiments).where(ownedBy(ctx, experimentId)).limit(1);
  if (!row) throw new ActionError("not_found", `No experiment ${experimentId} on this site.`);
  return row;
}

function callerOf(ctx: SiteContext): string {
  return ctx.access.caller.kind === "member" ? ctx.access.caller.userId : `key:${ctx.access.caller.keyId}`;
}

const GOAL = z.string().trim().min(1).max(120).describe("What the experiment pushes, in a sentence");

const SPEC_NOTE =
  "An experiment compares two or more arms on one metric. A person joins the arm of their first event, after the experiment starts, " +
  "that matches every condition of the arm and every shared condition (conditions use the query filters' dimensions and operators, " +
  "evaluated on that one event); an event matching several arms joins the first. `count` counts the metric's events at or after exposure, " +
  "`rate` is the share of exposed persons with at least one. With `baseline`, the site average is measured too: everyone, in an arm or not, " +
  "exposed on their first event matching the shared conditions; one arm may then be compared against it alone.";

export const experimentActions = {
  listExperiments: siteAction({
    description: `A site's growth experiments: planned, running and ended, each with its goal and spec. Results come from experimentResult. ${SPEC_NOTE}`,
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [experiments],
    run: async (_, ctx): Promise<readonly ExperimentSummary[]> => {
      const rows = await ctx.db
        .select()
        .from(experiments)
        .where(and(eq(experiments.scope, formatScope(ctx.org)), eq(experiments.siteId, ctx.site.id)))
        .orderBy(experiments.createdAt);
      return rows.map((row) => summaryOf(ctx, row)).reverse();
    },
  }),

  experimentResult: siteAction({
    description:
      "An experiment's numbers over the part of its run (from its start to its end, or now while it runs) inside a report range: per arm the " +
      "persons exposed, those who converted, the conversions, its value (a count or a rate) and that value cumulated per bucket of the interval. " +
      "Also the range's local dates. The result is null for a planned experiment, or when it did not run in the range.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      experimentId: experimentIdSchema,
      range: rangeSchema,
      interval: z.enum(["hour", "day", "week", "month"]).default("day").describe("The series' bucket, on the site's local clock; pages pick it from the range"),
    }),
    reads: [experiments, goals, links, linkOwners],
    run: async ({ experimentId, range, interval }, ctx): Promise<ExperimentNumbers> => {
      const row = await experimentRow(ctx, experimentId);
      const now = platform().now();
      const { dates, window } = experimentWindow(ctx.site, { start: row.startedAt ?? now, end: row.endedAt ?? now }, range, now);
      if (!row.startedAt || !window) return { range: dates, result: null };
      return { range: dates, result: await runExperiment(analyticsDeps(ctx.db), ctx.site, experimentSpecSchema.parse(row.spec), window, interval) };
    },
  }),

  createExperiment: siteAction({
    description: `Create a growth experiment, started now or saved as a plan to start later. ${SPEC_NOTE}`,
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      goal: GOAL,
      hypothesis: z.string().trim().max(500).optional(),
      spec: experimentSpecSchema,
      start: z.enum(["now", "later"]).default("now"),
    }),
    writes: [experiments],
    run: async ({ goal, hypothesis, spec, start }, ctx): Promise<ExperimentSummary> => {
      const [row] = await ctx.db
        .insert(experiments)
        .values({
          id: newId("experiment"),
          scope: formatScope(ctx.org),
          siteId: ctx.site.id,
          goal,
          hypothesis: hypothesis || null,
          spec,
          createdBy: callerOf(ctx),
          startedAt: start === "now" ? platform().now() : null,
        })
        .returning();
      return summaryOf(ctx, row!);
    },
  }),

  updateExperiment: siteAction({
    description:
      "Reword an experiment's goal and change its shared conditions, its arms (rename, add, remove or redefine them) and whether it compares " +
      "against the site average. Its metric and measure stay, " +
      "and so does its start: the numbers are recounted from it under the new arms.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      experimentId: experimentIdSchema,
      goal: GOAL,
      shared: experimentSpecSchema.shape.shared,
      arms: experimentSpecSchema.shape.arms,
      baseline: experimentSpecSchema.shape.baseline,
    }),
    writes: [experiments],
    run: async ({ experimentId, goal, shared, arms, baseline }, ctx): Promise<ExperimentSummary> => {
      const row = await experimentRow(ctx, experimentId);
      const spec = experimentSpecSchema.parse({ ...row.spec, shared, arms, baseline });
      const [updated] = await ctx.db.update(experiments).set({ goal, spec }).where(ownedBy(ctx, experimentId)).returning();
      return summaryOf(ctx, updated!);
    },
  }),

  startExperiment: siteAction({
    description: "Start a planned experiment now.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, experimentId: experimentIdSchema }),
    writes: [experiments],
    run: async ({ experimentId }, ctx): Promise<ExperimentSummary> => {
      const row = await experimentRow(ctx, experimentId);
      if (row.startedAt) throw new ActionError("invalid_input", "This experiment has already started.");
      const [updated] = await ctx.db.update(experiments).set({ startedAt: platform().now() }).where(ownedBy(ctx, experimentId)).returning();
      return summaryOf(ctx, updated!);
    },
  }),

  endExperiment: siteAction({
    description: "End a running experiment now. Its numbers stay, counted up to this moment.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, experimentId: experimentIdSchema }),
    writes: [experiments],
    run: async ({ experimentId }, ctx): Promise<ExperimentSummary> => {
      const row = await experimentRow(ctx, experimentId);
      if (!row.startedAt || row.endedAt) throw new ActionError("invalid_input", "Only a running experiment can end.");
      const [updated] = await ctx.db.update(experiments).set({ endedAt: platform().now() }).where(ownedBy(ctx, experimentId)).returning();
      return summaryOf(ctx, updated!);
    },
  }),
};
