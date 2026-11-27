import { z } from "zod";

import { DASHBOARD_METRICS, FEED_TYPES, SUMMARY_HIGHLIGHTS, type WidgetSpec } from "./types.js";

const unique = <T extends string>(values: readonly [T, ...T[]]) =>
  z
    .array(z.enum(values))
    .min(1)
    .transform((list) => values.filter((value) => list.includes(value)));

/** One widget's kind and options, as an action receives them. Lists come back deduplicated, in a fixed order. */
export const widgetSpecSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("online"),
    options: z.object({
      scope: z.enum(["site", "page"]).describe("Count everyone on the site, or only those on the page the widget is on"),
      text: z.string().trim().max(60).describe("The sentence shown, with {n} for the number; empty uses the default"),
      hideWhenEmpty: z.boolean().describe("Hide the widget while nobody is there"),
    }),
  }),
  z.object({
    kind: z.literal("pulse"),
    options: z.object({ range: z.enum(["30m", "24h"]), metric: z.enum(["views", "visitors"]) }),
  }),
  z.object({
    kind: z.literal("map"),
    options: z.object({ range: z.enum(["today", "7d", "30d"]), ranking: z.boolean().describe("List the top four countries under the map") }),
  }),
  z.object({
    kind: z.literal("dashboard"),
    options: z.object({ range: z.enum(["7d", "30d", "90d"]), metrics: unique(DASHBOARD_METRICS) }),
  }),
  z.object({
    kind: z.literal("feed"),
    options: z.object({ types: unique(FEED_TYPES), city: z.boolean().describe("Name the visitor's city") }),
  }),
  z.object({
    kind: z.literal("summary"),
    options: z.object({ range: z.enum(["7d", "30d", "year"]), metric: z.enum(["visitors", "pageviews", "orders"]), highlights: unique(SUMMARY_HIGHLIGHTS) }),
  }),
  z.object({
    kind: z.literal("heatmap"),
    options: z.object({ range: z.enum(["1y", "year", "26w"]), metric: z.enum(["visits", "visitors", "orders"]) }),
  }),
]);

/** The same spec always gives the same key, so copying one embed twice reuses its id. */
export function specKey(spec: WidgetSpec): string {
  const options = spec.options as Readonly<Record<string, unknown>>;
  const sorted = Object.fromEntries(Object.keys(options).sort().map((key) => [key, options[key]]));
  return `${spec.kind}:${JSON.stringify(sorted)}`;
}

export const accentSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Expected a #rrggbb color")
  .transform((value) => value.toUpperCase());
