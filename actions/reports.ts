import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, asc, desc, eq, getTableName, inArray, type SQL } from "drizzle-orm";
import { z } from "zod";

import {
  type Range,
  type ReportDefinition,
  type ReportDefinitionInput,
  rangeSchema,
  reportDefinitionSchema,
} from "../analytics/index.js";
import { platform } from "../platform/index.js";
import { requireFunnels } from "../billing/index.js";
import { CHART_VIEWS, type ChartView, dashboards, goals, reports, sites, type StoredChart, user, visitorExclusions } from "../schema/index.js";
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

export type { ChartView };

export interface SavedReport {
  readonly id: ReportId;
  readonly siteId: SiteId;
  readonly name: string;
  readonly description: string | null;
  /** Pinned for everyone in the org. */
  readonly pinned: boolean;
  /** The first chart's definition. */
  readonly definition: ReportDefinitionInput;
  /** Every chart in order, at least one; a single chart is titled by the report's name. */
  readonly charts: readonly ReportChart[];
  /** The funnel a report of a funnel shows, its steps, window and filters read from it; null on a funnel itself and on other reports. */
  readonly funnelId: ReportId | null;
  /** Null when an API key saved it. */
  readonly createdByName: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ReportChart {
  readonly title: string;
  readonly definition: ReportDefinitionInput;
  /** The app card it was saved from; absent when saved through the API or by an agent. */
  readonly view?: ChartView;
}

export const MAX_REPORT_CHARTS = 8;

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
const description = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .transform((text) => text || null)
  .describe("What the report is for, in a sentence or two; null or empty to clear it");

const chartsInput = z
  .array(
    z.object({
      title: name.describe("The chart's heading in the report"),
      definition: reportDefinitionSchema,
      view: z.enum(CHART_VIEWS).optional().describe("The app card it was saved from, so the app draws it as that card; leave it out"),
    }),
  )
  .min(1)
  .max(MAX_REPORT_CHARTS)
  .describe("Several charts saved as one report, shown in order; pass this or `definition`");

type ReportRow = typeof reports.$inferSelect;

/** The columns a report's charts are stored in: one plain chart in `definition` alone, else in `charts` too. */
function storedCharts(charts: readonly { readonly title: string; readonly definition: ReportDefinition; readonly view?: ChartView | undefined }[]): {
  readonly definition: ReportDefinitionInput;
  readonly charts: StoredChart[];
} {
  const stored = charts.map(({ title, definition, view }): StoredChart => ({ title, definition: storable(definition), ...(view ? { view } : {}) }));
  return { definition: stored[0]!.definition, charts: stored.length > 1 || stored[0]!.view ? stored : [] };
}

/** Saved reports matching `where`, pinned first, then by name. */
/**
 * A report of a funnel as it runs now: the funnel's current steps and window, the funnel's own
 * filters before the report's, and the report's range, attribution and breakdown.
 */
function linkedToFunnel(definition: ReportDefinitionInput, funnel: ReportDefinitionInput): ReportDefinitionInput {
  if (definition.report.kind !== "funnel" || funnel.report.kind !== "funnel") return definition;
  const { breakdown, breakdownLimit } = definition.report;
  return {
    ...definition,
    filters: [...(funnel.filters ?? []), ...(definition.filters ?? [])],
    report: { ...funnel.report, ...(breakdown !== undefined ? { breakdown, breakdownLimit } : {}) },
  };
}

/** Each row's definition with reports of a funnel linked to that funnel as it is now. */
async function withLinkedFunnels<R extends Pick<ReportRow, "scope" | "siteId" | "funnelId" | "definition">>(db: Database, rows: readonly R[]): Promise<R[]> {
  const ids = [...new Set(rows.flatMap((row) => (row.funnelId ? [row.funnelId] : [])))];
  if (ids.length === 0) return [...rows];
  const funnels = await db.select({ id: reports.id, scope: reports.scope, siteId: reports.siteId, definition: reports.definition }).from(reports).where(inArray(reports.id, ids));
  return rows.map((row) => {
    const funnel = funnels.find((candidate) => candidate.id === row.funnelId && candidate.scope === row.scope && candidate.siteId === row.siteId);
    return funnel ? { ...row, definition: linkedToFunnel(row.definition, funnel.definition) } : row;
  });
}

async function savedReports(db: Database, where: SQL | undefined): Promise<readonly SavedReport[]> {
  const selected = await db
    .select({ report: reports, createdByName: user.name })
    .from(reports)
    .leftJoin(user, eq(user.id, reports.createdBy))
    .where(where)
    .orderBy(desc(reports.pinned), asc(reports.name));
  const linked = await withLinkedFunnels(db, selected.map(({ report }) => report));
  return linked.map((row, index) => ({
    id: row.id as ReportId,
    siteId: row.siteId as SiteId,
    name: row.name,
    description: row.description,
    pinned: row.pinned,
    definition: row.definition,
    charts: row.charts.length > 0 ? row.charts : [{ title: row.name, definition: row.definition }],
    funnelId: row.funnelId as ReportId | null,
    createdByName: selected[index]!.createdByName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

async function savedReport(db: Database, scope: string, siteId: SiteId, reportId: ReportId): Promise<SavedReport> {
  const [report] = await savedReports(db, and(eq(reports.id, reportId), eq(reports.scope, scope), eq(reports.siteId, siteId)));
  if (!report) throw new ActionError("not_found", `No saved report ${reportId} on this site.`);
  return report;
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
  const saved = ids.length ? await savedReports(db, and(eq(reports.scope, scope), eq(reports.siteId, siteId), inArray(reports.id, ids))) : [];
  const byId = new Map<string, SavedReport>(saved.map((report) => [report.id, report]));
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
    description:
      "List a site's saved reports and funnels, pinned first. `definition` is the first chart's; a report of several charts lists them all in `charts`. " +
      "A funnel (the funnels page's steps) is a report of one funnel chart with no `funnelId`; a report of a funnel under its own range and filters names that funnel in `funnelId`.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [reports, user],
    run: ({ siteId }, { db, org }): Promise<readonly SavedReport[]> =>
      savedReports(db, and(eq(reports.scope, formatScope(org)), eq(reports.siteId, siteId))),
  }),

  saveReport: siteAction({
    description:
      "Save a report definition (the `query` tool's arguments without siteId) under a name, optionally with a description " +
      "and pinned for the whole organization, or several titled definitions as one report in `charts`. Relative ranges such as last 30d stay relative. " +
      "A funnel definition saved without `funnelId` creates a funnel; with `funnelId` it is a report of that funnel that follows the funnel's edits.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      name,
      description: description.optional(),
      pinned: z.boolean().default(false),
      definition: reportDefinitionSchema.optional(),
      charts: chartsInput.optional(),
      funnelId: reportIdSchema
        .optional()
        .describe("The funnel this report shows under its own range and filters. It runs on the funnel's current steps, window and filters (pass only the report's own filters); deleting the funnel deletes it"),
    }).superRefine((input, context) => {
      if ((input.definition === undefined) === (input.charts === undefined)) context.addIssue({ code: "custom", path: ["definition"], message: "pass either definition or charts" });
    }),
    writes: [reports],
    run: async ({ siteId, name: reportName, description: text, pinned, definition, charts, funnelId }, { db, org, access }): Promise<SavedReport> => {
      const scope = formatScope(org);
      if (funnelId || [definition, ...(charts ?? []).map((chart) => chart.definition)].some((saved) => saved?.report.kind === "funnel")) await requireFunnels(db, scope);
      if (funnelId) {
        const funnel = await reportRow(db, scope, siteId, funnelId);
        if (funnel.definition.report.kind !== "funnel" || funnel.funnelId !== null) throw new ActionError("invalid_input", `${funnelId} is not a funnel; call listReports.`);
      }
      const id = newId("report");
      await db.insert(reports).values({
        id,
        scope,
        siteId,
        name: reportName,
        description: text ?? null,
        pinned,
        ...storedCharts(charts ?? [{ title: reportName, definition: definition! }]),
        funnelId: funnelId ?? null,
        createdBy: access.caller.kind === "member" ? access.caller.userId : `key:${access.caller.keyId}`,
      });
      return savedReport(db, scope, siteId, id);
    },
  }),

  updateReport: siteAction({
    description: "Rename a saved report, change its description or pin, or replace its definition (its first chart's, when it has several).",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      reportId: reportIdSchema,
      name: name.optional(),
      description: description.optional(),
      pinned: z.boolean().optional(),
      definition: reportDefinitionSchema.optional(),
    }),
    writes: [reports],
    run: async ({ siteId, reportId, name: reportName, description: text, pinned, definition }, { db, org }): Promise<SavedReport> => {
      const scope = formatScope(org);
      if (definition?.report.kind === "funnel") await requireFunnels(db, scope);
      const row = await reportRow(db, scope, siteId, reportId);
      await db
        .update(reports)
        .set({
          ...(reportName !== undefined ? { name: reportName } : {}),
          ...(text !== undefined ? { description: text } : {}),
          ...(pinned !== undefined ? { pinned } : {}),
          ...(definition !== undefined
            ? { definition: storable(definition), charts: row.charts.map((chart, index) => (index === 0 ? { title: chart.title, definition: storable(definition) } : chart)) }
            : {}),
          updatedAt: platform().now(),
        })
        .where(and(eq(reports.id, reportId), eq(reports.scope, scope)));
      return savedReport(db, scope, siteId, reportId);
    },
  }),

  pinReport: siteAction({
    description: "Pin or unpin a saved report for everyone in the organization; pinned reports list first.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, reportId: reportIdSchema, pinned: z.boolean() }),
    writes: [reports],
    run: async ({ siteId, reportId, pinned }, { db, org }): Promise<SavedReport> => {
      const scope = formatScope(org);
      const updated = await db
        .update(reports)
        .set({ pinned })
        .where(and(eq(reports.id, reportId), eq(reports.scope, scope), eq(reports.siteId, siteId)))
        .returning({ id: reports.id });
      if (updated.length === 0) throw new ActionError("not_found", `No saved report ${reportId} on this site.`);
      return savedReport(db, scope, siteId, reportId);
    },
  }),

  deleteReport: siteAction({
    description:
      "Delete a saved report. Deleting a funnel also deletes the reports of that funnel (those naming it in funnelId). Dashboards that showed them show an empty slot.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, reportId: reportIdSchema }),
    writes: [reports],
    run: async ({ siteId, reportId }, { db, org }): Promise<{ readonly deleted: ReportId; readonly alsoDeleted: readonly ReportId[] }> => {
      const scope = formatScope(org);
      const deleted = await db
        .delete(reports)
        .where(and(eq(reports.id, reportId), eq(reports.scope, scope), eq(reports.siteId, siteId)))
        .returning({ id: reports.id });
      if (deleted.length === 0) throw new ActionError("not_found", `No saved report ${reportId} on this site.`);
      const dependents = await db
        .delete(reports)
        .where(and(eq(reports.funnelId, reportId), eq(reports.scope, scope), eq(reports.siteId, siteId)))
        .returning({ id: reports.id });
      return { deleted: reportId, alsoDeleted: dependents.map((row) => row.id as ReportId) };
    },
  }),

  runReport: siteAction({
    description:
      "Run a saved report, or one chart of a report with several, optionally over another range. A report that uses a deleted goal " +
      "still runs and lists the goal under `issues`. " +
      FRESHNESS_NOTE,
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      reportId: reportIdSchema,
      chart: z.number().int().min(0).max(MAX_REPORT_CHARTS - 1).optional().describe("Which of its `charts`, from 0; default the first"),
      range: rangeSchema.optional(),
    }),
    reads: ({ siteId }) => [[getTableName(reports)], [getTableName(goals)], [getTableName(sites)], [getTableName(visitorExclusions)], ...snapshotTags(siteId)],
    run: async ({ siteId, reportId, chart = 0, range }, { db, org, site }): Promise<SnapshotResult> => {
      const [row] = await withLinkedFunnels(db, [await reportRow(db, formatScope(org), siteId, reportId)]);
      if (!row) throw new ActionError("not_found", `No saved report ${reportId} on this site.`);
      const definition = row.charts.length > 0 ? row.charts[chart]?.definition : chart === 0 ? row.definition : undefined;
      if (!definition) throw new ActionError("invalid_input", `This saved report has ${Math.max(row.charts.length, 1)} chart(s); chart is from 0.`);
      const parsed = reportDefinitionSchema.safeParse({ ...definition, ...(range ? { range } : {}) });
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
    reads: [dashboards, reports, user],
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
