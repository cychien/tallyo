import { getTableName } from "drizzle-orm";
import { z } from "zod";

import {
  cityCountries,
  describeQueryModel,
  dimensionRefSchema,
  type EventNameStats,
  listEventNames,
  listPropertyKeys,
  type NameCount,
  type QueryModelDescription,
  queryInputSchema,
  rangeSchema,
  suggestValues,
} from "../analytics/index.js";
import { goals, links, reportSnapshots, sites, visitorExclusions } from "../schema/index.js";
import { formatScope, siteIdSchema } from "../tenancy/index.js";
import { siteAction, userAction } from "./define.js";
import { analyticsDeps, expireSiteSnapshots, type SnapshotResult, snapshotQuery, snapshotTags } from "./snapshots.js";

/** What `query` and `runReport` tell a caller about how old the numbers may be. */
export const FRESHNESS_NOTE =
  "Answers with the report's last computed result, shared by the organization, and `computedAt`, " +
  "the instant it was computed. A result is fresh for 10 seconds when the range includes today and " +
  "for 5 minutes otherwise. One past that but at most 30 seconds old is still returned at once, with " +
  "`refreshing: true`, while a newer one is computed in the background (call again in a few seconds " +
  "to get it); an older one, or a report nobody ran before, is computed before answering.";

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
      "so the numbers match the dashboard. " +
      FRESHNESS_NOTE,
    role: "viewer",
    input: queryInputSchema,
    // Reads, never writes: a stored result is a cache, announced by its refresh, not a change to refetch on.
    reads: ({ siteId }) => [[getTableName(goals)], [getTableName(sites)], [getTableName(links)], [getTableName(visitorExclusions)], ...snapshotTags(siteId)],
    run: ({ siteId: _siteId, ...definition }, { db, site }): Promise<SnapshotResult> => snapshotQuery(db, site, definition),
  }),

  refreshReports: siteAction({
    description:
      "Recompute a site's reports now instead of answering their stored results: every open page " +
      "of the site asks again and gets numbers computed after this call. Only for a person who asked " +
      "for fresh numbers; `query` is already at most 10 seconds old on a range reaching today.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    writes: [reportSnapshots],
    run: async ({ siteId }, { db, org }): Promise<void> => expireSiteSnapshots(db, formatScope(org), siteId),
  }),

  listEventNames: siteAction({
    description: "The event names a site received in a range, most frequent first, each with its count, when the site first received it (ever, even before the range) and when it was last seen in the range.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, range: rangeSchema.default({ last: "30d" }) }),
    run: ({ range }, { db, site }): Promise<readonly EventNameStats[]> =>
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

  cityCountries: siteAction({
    description: "The country (ISO 3166-1 alpha-2) each of these cities was seen in most over a range, so a city reads with its country. Cities never seen are left out.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      range: rangeSchema.default({ last: "30d" }),
      cities: z.array(z.string().max(200)).max(200),
    }),
    run: ({ range, cities }, { db, site }): Promise<Readonly<Record<string, string>>> => cityCountries(analyticsDeps(db), site, range, cities),
  }),
};
