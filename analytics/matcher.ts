import { z } from "zod";

import { EVENT_NAME, PAGEVIEW_EVENT, PROPERTY_KEY } from "../ingest/index.js";
import { OPERATORS } from "./catalog.js";

/**
 * What a goal or a funnel step matches (D9): an event name, or a pageview whose path fits a
 * pattern, optionally with property conditions. Conditions use the filter operators and value
 * rules, and compile through the same predicate function, so `contains` means one thing everywhere.
 */
export const propertyKeySchema = z
  .string()
  .regex(PROPERTY_KEY, "Property keys are letters, digits and _, starting with a letter");

export const conditionSchema = z.object({
  property: propertyKeySchema,
  op: z.enum(OPERATORS),
  values: z.array(z.string().max(500)).min(1).max(50),
});

/** `*` matches any run of characters; nothing else is special. `/pricing*`, `/blog/*\/comments`. */
export const pathPatternSchema = z
  .string()
  .startsWith("/")
  .max(500)
  .describe("A URL path; * matches any characters, e.g. /pricing* or /blog/*/comments");

export const matcherSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("event"),
    event: z
      .string()
      .refine((name) => name === PAGEVIEW_EVENT || EVENT_NAME.test(name), "Not a valid event name"),
    where: z.array(conditionSchema).max(10).default([]),
  }),
  z.object({
    kind: z.literal("pageview"),
    path: pathPatternSchema,
    where: z.array(conditionSchema).max(10).default([]),
  }),
]);

export type Matcher = z.output<typeof matcherSchema>;
export type MatcherInput = z.input<typeof matcherSchema>;
export type Condition = z.output<typeof conditionSchema>;

/** How a step or goal reads in a result when it has no name: "Pageview /pricing*", "signup". */
export function describeMatcher(matcher: Matcher): string {
  const base = matcher.kind === "event" ? matcher.event : `Pageview ${matcher.path}`;
  const where = matcher.where.map((condition) => `${condition.property} ${condition.op.replace("_", " ")} ${condition.values.join(" | ")}`);
  return where.length === 0 ? base : `${base} where ${where.join(" and ")}`;
}

/** Whether none of these can match a pageview, so their rows are all in conversion_events. */
export function cannotMatchPageview(matchers: readonly Matcher[]): boolean {
  return matchers.every((matcher) => matcher.kind === "event" && matcher.event !== "$pageview");
}
