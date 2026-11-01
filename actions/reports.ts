import { z } from "zod";

import {
  type QueryResult,
  type Range,
  type ReportDefinitionInput,
  rangeSchema,
  reportDefinitionSchema,
  runQuery,
} from "../analytics/index.js";
import { dashboards, goals, reports } from "../schema/index.js";
import {
  type DashboardId,
  dashboardIdSchema,
  type ReportId,
  reportIdSchema,
  type SiteId,
  siteIdSchema,
} from "../tenancy/index.js";
import { siteAction } from "./define.js";
import { analyticsDeps } from "./query.js";

export interface SavedReport {
  readonly id: ReportId;
  readonly siteId: SiteId;
  readonly name: string;
  readonly definition: ReportDefinitionInput;
  readonly updatedAt: string;
}

export interface DashboardSummary {
  readonly id: DashboardId;
  readonly siteId: SiteId;
  readonly name: string;
}

export interface DashboardDetail extends DashboardSummary {
  readonly range: Range;
  /** In order; a widget whose report was deleted has `report: null`. */
  readonly widgets: readonly {
    readonly reportId: ReportId;
    readonly size: "s" | "m" | "l";
    readonly report: SavedReport | null;
  }[];
}

const name = z.string().trim().min(1).max(80);

export const reportActions = {
  listReports: siteAction({
    description: "List a site's saved reports.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [reports],
    run: async (_input, ctx): Promise<readonly SavedReport[]> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  saveReport: siteAction({
    description:
      "Save a report definition (the `query` tool's arguments without siteId) under a name. " +
      "Relative ranges such as last 30d stay relative.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, name, definition: reportDefinitionSchema }),
    writes: [reports],
    run: async (_input, ctx): Promise<SavedReport> => {
      // TODO: store the parsed definition: defaults filled, ranges still relative; runReport re-parses it.
      void ctx;
      throw new Error("not implemented");
    },
  }),

  updateReport: siteAction({
    description: "Rename a saved report or replace its definition.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      reportId: reportIdSchema,
      name: name.optional(),
      definition: reportDefinitionSchema.optional(),
    }),
    writes: [reports],
    run: async (_input, ctx): Promise<SavedReport> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  deleteReport: siteAction({
    description: "Delete a saved report. Dashboards that showed it show an empty slot.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, reportId: reportIdSchema }),
    writes: [reports],
    run: async (_input, ctx): Promise<{ readonly deleted: ReportId }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  runReport: siteAction({
    description:
      "Run a saved report, optionally over another range. A report that uses a deleted goal " +
      "still runs and lists the goal under `issues`.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      reportId: reportIdSchema,
      range: rangeSchema.optional(),
    }),
    reads: [reports, goals],
    run: async ({ reportId, range }, { db, site, signal }): Promise<QueryResult> => {
      // TODO: load the row (scope + site); definition = reportDefinitionSchema.safeParse({ ...row,
      // ...(range && { range }) }); failure -> ActionError("invalid_input", "This saved report no
      // longer fits the query model: <issue>; open it and save it again").
      void reportId;
      void range;
      void runQuery;
      void analyticsDeps(db);
      void site;
      void signal;
      throw new Error("not implemented");
    },
  }),

  listDashboards: siteAction({
    description: "List a site's dashboards.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [dashboards],
    run: async (_input, ctx): Promise<readonly DashboardSummary[]> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  getDashboard: siteAction({
    description:
      "A dashboard's saved reports in order. Run each with runReport and the dashboard's range.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, dashboardId: dashboardIdSchema }),
    reads: [dashboards, reports],
    run: async (_input, ctx): Promise<DashboardDetail> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  saveDashboard: siteAction({
    description: "Create or replace a dashboard: a name, a range, and saved reports in order.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      dashboardId: dashboardIdSchema.optional().describe("Omit to create"),
      name,
      range: rangeSchema,
      widgets: z
        .array(z.object({ reportId: reportIdSchema, size: z.enum(["s", "m", "l"]).default("m") }))
        .max(24),
    }),
    writes: [dashboards],
    run: async (_input, ctx): Promise<DashboardDetail> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  deleteDashboard: siteAction({
    description: "Delete a dashboard. Its saved reports stay.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, dashboardId: dashboardIdSchema }),
    writes: [dashboards],
    run: async (_input, ctx): Promise<{ readonly deleted: DashboardId }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),
};
