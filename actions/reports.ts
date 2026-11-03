import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, getTableName, inArray } from "drizzle-orm";
import { z } from "zod";

import {
  type Range,
  type ReportDefinition,
  type ReportDefinitionInput,
  rangeSchema,
  reportDefinitionSchema,
} from "../analytics/index.js";
import { platform } from "../platform/index.js";
import { dashboards, goals, reports, sites } from "../schema/index.js";
import {
  type DashboardId,
  dashboardIdSchema,
  formatScope,
  newId,
  type ReportId,
  reportIdSchema,
  type SiteId,
  siteIdSchema,
} from "../tenancy/index.js";
import { siteAction } from "./define.js";
import { FRESHNESS_NOTE } from "./query.js";
import { type SnapshotResult, snapshotQuery, snapshotTags } from "./snapshots.js";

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

type ReportRow = typeof reports.$inferSelect;

function savedOf(row: ReportRow): SavedReport {
  return { id: row.id as ReportId, siteId: row.siteId as SiteId, name: row.name, definition: row.definition, updatedAt: row.updatedAt.toISOString() };
}

async function reportRow(db: Database, scope: string, siteId: SiteId, reportId: ReportId): Promise<ReportRow> {
  const [row] = await db.select().from(reports).where(and(eq(reports.id, reportId), eq(reports.scope, scope), eq(reports.siteId, siteId))).limit(1);
  if (!row) throw new ActionError("not_found", `No saved report ${reportId} on this site.`);
  return row;
}

async function dashboardOf(db: Database, scope: string, siteId: SiteId, dashboardId: DashboardId): Promise<DashboardDetail> {
  const [row] = await db
    .select()
    .from(dashboards)
    .where(and(eq(dashboards.id, dashboardId), eq(dashboards.scope, scope), eq(dashboards.siteId, siteId)))
    .limit(1);
  if (!row) throw new ActionError("not_found", `No dashboard ${dashboardId} on this site.`);
  const ids = row.widgets.map((widget) => widget.reportId);
  const saved = ids.length
    ? await db.select().from(reports).where(and(eq(reports.scope, scope), eq(reports.siteId, siteId), inArray(reports.id, ids)))
    : [];
  const byId = new Map(saved.map((report) => [report.id, savedOf(report)]));
  return {
    id: row.id as DashboardId,
    siteId: row.siteId as SiteId,
    name: row.name,
    range: row.range,
    widgets: row.widgets.map((widget) => ({ reportId: widget.reportId as ReportId, size: widget.size, report: byId.get(widget.reportId) ?? null })),
  };
}

/** What `reportDefinitionSchema` accepted, stored as written: relative ranges stay relative. */
function storable(definition: ReportDefinition): ReportDefinitionInput {
  return JSON.parse(JSON.stringify(definition)) as ReportDefinitionInput;
}

export const reportActions = {
  listReports: siteAction({
    description: "List a site's saved reports.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [reports],
    run: async ({ siteId }, { db, org }): Promise<readonly SavedReport[]> => {
      const rows = await db
        .select()
        .from(reports)
        .where(and(eq(reports.scope, formatScope(org)), eq(reports.siteId, siteId)))
        .orderBy(reports.name);
      return rows.map(savedOf);
    },
  }),

  saveReport: siteAction({
    description:
      "Save a report definition (the `query` tool's arguments without siteId) under a name. " +
      "Relative ranges such as last 30d stay relative.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, name, definition: reportDefinitionSchema }),
    writes: [reports],
    run: async ({ siteId, name: reportName, definition }, { db, org, access }): Promise<SavedReport> => {
      const [row] = await db
        .insert(reports)
        .values({
          id: newId("report"),
          scope: formatScope(org),
          siteId,
          name: reportName,
          definition: storable(definition),
          createdBy: access.caller.kind === "member" ? access.caller.userId : `key:${access.caller.keyId}`,
        })
        .returning();
      return savedOf(row!);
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
    run: async ({ siteId, reportId, name: reportName, definition }, { db, org }): Promise<SavedReport> => {
      const scope = formatScope(org);
      await reportRow(db, scope, siteId, reportId);
      const [row] = await db
        .update(reports)
        .set({
          ...(reportName !== undefined ? { name: reportName } : {}),
          ...(definition !== undefined ? { definition: storable(definition) } : {}),
          updatedAt: platform().now(),
        })
        .where(and(eq(reports.id, reportId), eq(reports.scope, scope)))
        .returning();
      return savedOf(row!);
    },
  }),

  deleteReport: siteAction({
    description: "Delete a saved report. Dashboards that showed it show an empty slot.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, reportId: reportIdSchema }),
    writes: [reports],
    run: async ({ siteId, reportId }, { db, org }): Promise<{ readonly deleted: ReportId }> => {
      const deleted = await db
        .delete(reports)
        .where(and(eq(reports.id, reportId), eq(reports.scope, formatScope(org)), eq(reports.siteId, siteId)))
        .returning({ id: reports.id });
      if (deleted.length === 0) throw new ActionError("not_found", `No saved report ${reportId} on this site.`);
      return { deleted: reportId };
    },
  }),

  runReport: siteAction({
    description:
      "Run a saved report, optionally over another range. A report that uses a deleted goal " +
      "still runs and lists the goal under `issues`. " +
      FRESHNESS_NOTE,
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      reportId: reportIdSchema,
      range: rangeSchema.optional(),
    }),
    reads: ({ siteId }) => [[getTableName(reports)], [getTableName(goals)], [getTableName(sites)], ...snapshotTags(siteId)],
    run: async ({ siteId, reportId, range }, { db, org, site }): Promise<SnapshotResult> => {
      const row = await reportRow(db, formatScope(org), siteId, reportId);
      const parsed = reportDefinitionSchema.safeParse({ ...row.definition, ...(range ? { range } : {}) });
      if (!parsed.success) {
        throw new ActionError(
          "invalid_input",
          `This saved report no longer fits the query model: ${parsed.error.issues[0]?.message ?? "invalid"}; open it and save it again.`,
        );
      }
      return snapshotQuery(db, site, parsed.data);
    },
  }),

  listDashboards: siteAction({
    description: "List a site's dashboards.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [dashboards],
    run: async ({ siteId }, { db, org }): Promise<readonly DashboardSummary[]> => {
      const rows = await db
        .select({ id: dashboards.id, siteId: dashboards.siteId, name: dashboards.name })
        .from(dashboards)
        .where(and(eq(dashboards.scope, formatScope(org)), eq(dashboards.siteId, siteId)))
        .orderBy(dashboards.name);
      return rows.map((row) => ({ id: row.id as DashboardId, siteId: row.siteId as SiteId, name: row.name }));
    },
  }),

  getDashboard: siteAction({
    description:
      "A dashboard's saved reports in order. Run each with runReport and the dashboard's range.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, dashboardId: dashboardIdSchema }),
    reads: [dashboards, reports],
    run: ({ siteId, dashboardId }, { db, org }): Promise<DashboardDetail> => dashboardOf(db, formatScope(org), siteId, dashboardId),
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
    run: async ({ siteId, dashboardId, name: dashboardName, range, widgets }, { db, org, access }): Promise<DashboardDetail> => {
      const scope = formatScope(org);
      const ids = [...new Set(widgets.map((widget) => widget.reportId))];
      const known = ids.length
        ? await db.select({ id: reports.id }).from(reports).where(and(eq(reports.scope, scope), eq(reports.siteId, siteId), inArray(reports.id, ids)))
        : [];
      const missing = ids.filter((id) => !known.some((report) => report.id === id));
      if (missing.length > 0) throw new ActionError("invalid_input", `No saved report ${missing.join(", ")} on this site; call listReports.`);
      const id = dashboardId ?? newId("dashboard");
      if (dashboardId) {
        const updated = await db
          .update(dashboards)
          .set({ name: dashboardName, range, widgets, updatedAt: platform().now() })
          .where(and(eq(dashboards.id, dashboardId), eq(dashboards.scope, scope), eq(dashboards.siteId, siteId)))
          .returning({ id: dashboards.id });
        if (updated.length === 0) throw new ActionError("not_found", `No dashboard ${dashboardId} on this site.`);
      } else {
        await db.insert(dashboards).values({
          id,
          scope,
          siteId,
          name: dashboardName,
          range,
          widgets,
          createdBy: access.caller.kind === "member" ? access.caller.userId : `key:${access.caller.keyId}`,
        });
      }
      return dashboardOf(db, scope, siteId, id as DashboardId);
    },
  }),

  deleteDashboard: siteAction({
    description: "Delete a dashboard. Its saved reports stay.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, dashboardId: dashboardIdSchema }),
    writes: [dashboards],
    run: async ({ siteId, dashboardId }, { db, org }): Promise<{ readonly deleted: DashboardId }> => {
      const deleted = await db
        .delete(dashboards)
        .where(and(eq(dashboards.id, dashboardId), eq(dashboards.scope, formatScope(org)), eq(dashboards.siteId, siteId)))
        .returning({ id: dashboards.id });
      if (deleted.length === 0) throw new ActionError("not_found", `No dashboard ${dashboardId} on this site.`);
      return { deleted: dashboardId };
    },
  }),
};
