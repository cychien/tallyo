import type { Database } from "@parlor/data";
import { z } from "zod";

import {
  type AnalyticsDeps,
  describeQueryModel,
  dimensionRefSchema,
  listEventNames,
  listPropertyKeys,
  type NameCount,
  type QueryModelDescription,
  type QueryResult,
  queryInputSchema,
  rangeSchema,
  runQuery,
  suggestValues,
} from "../analytics/index.js";
import { platform } from "../platform/index.js";
import { goals, sites } from "../schema/index.js";
import { siteIdSchema } from "../tenancy/index.js";
import { siteAction, userAction } from "./define.js";
import { goalRecords } from "./goal-records.js";

/** The engine's dependencies for a call: the dashboard ClickHouse user and this call's db. */
export function analyticsDeps(db: Database): AnalyticsDeps {
  return {
    clickhouse: platform().analytics,
    goals: (site, ids) => goalRecords(db, site, ids),
    now: () => platform().now(),
  };
}

export const queryActions = {
  describeQueryModel: userAction({
    description:
      "The dimensions, metrics, operators, attribution models and range forms the `query` tool " +
      "accepts, with what each dimension supports. Call it once before building a query.",
    input: z.object({}),
    run: (): QueryModelDescription => describeQueryModel(),
  }),

  query: siteAction({
    description:
      "Run any report on a site. report.kind is `trend` (totals plus a series), `ranking` (one row " +
      "per value of a dimension, e.g. channels by revenue under an attribution model) or `funnel`. " +
      "Filters AND across dimensions and OR within one; they select sessions. Visitors are unique " +
      "persons across devices; rates use visitors as the denominator. The UI runs this same tool, " +
      "so the numbers match the dashboard.",
    role: "viewer",
    input: queryInputSchema,
    reads: [goals, sites],
    run: ({ siteId: _siteId, ...definition }, { db, site, signal }): Promise<QueryResult> =>
      runQuery(analyticsDeps(db), site, definition, { signal }),
  }),

  listEventNames: siteAction({
    description: "The event names a site received in a range, most frequent first.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, range: rangeSchema.default({ last: "30d" }) }),
    run: ({ range }, { db, site }): Promise<readonly NameCount[]> =>
      listEventNames(analyticsDeps(db), site, range),
  }),

  listPropertyKeys: siteAction({
    description: "The custom property keys seen in a range, optionally for one event name.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      range: rangeSchema.default({ last: "30d" }),
      event: z.string().optional(),
    }),
    run: ({ range, event }, { db, site }): Promise<readonly NameCount[]> =>
      listPropertyKeys(analyticsDeps(db), site, range, event),
  }),

  suggestValues: siteAction({
    description: "Top values of a dimension in a range that start with `prefix`, for filters.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      dimension: dimensionRefSchema,
      range: rangeSchema.default({ last: "30d" }),
      prefix: z.string().max(100).default(""),
    }),
    run: ({ dimension, range, prefix }, { db, site }): Promise<readonly NameCount[]> =>
      suggestValues(analyticsDeps(db), site, dimension, range, prefix),
  }),
};
