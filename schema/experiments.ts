import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import type { ExperimentSpecInput } from "../analytics/index.js";
import { siteScopeFk } from "./sites.js";

/**
 * A growth experiment: the goal it pushes (a sentence), the arms it compares on one metric, and
 * when it ran. Planned until `startedAt`, running until `endedAt`. The spec is stored as written
 * and parsed on every run, like a saved report's definition.
 */
export const experiments = pgTable(
  "experiments",
  {
    id: text("id").primaryKey(),
    scope: text("scope").notNull(),
    siteId: text("site_id").notNull(),
    goal: text("goal").notNull(),
    hypothesis: text("hypothesis"),
    spec: jsonb("spec").$type<ExperimentSpecInput>().notNull(),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    index("experiments_site_idx").on(table.scope, table.siteId),
    siteScopeFk([table.scope, table.siteId], "experiments_site_fk"),
  ],
);
