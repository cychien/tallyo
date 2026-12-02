import type { Database } from "@parlor/data";
import { eq } from "drizzle-orm";

import type { Platform } from "../platform/index.js";
import { edgePublications, sites } from "../schema/index.js";
import { appliedExclusions } from "./exclusions.js";

export type RollupGate =
  | { readonly kind: "closed" }
  | { readonly kind: "sites"; readonly siteIds: ReadonlySet<string> }
  | { readonly kind: "open" };

/** `ALL_TIME_ROLLUPS`: unset or `off` closed, `all` open, else a comma list of site ids. */
export function parseRollupGate(value: string | undefined): RollupGate {
  const text = value?.trim() ?? "";
  if (text === "" || text === "off") return { kind: "closed" };
  if (text === "all") return { kind: "open" };
  return { kind: "sites", siteIds: new Set(text.split(",").map((id) => id.trim())) };
}

function admits(gate: RollupGate, siteId: string): boolean {
  return gate.kind === "open" || (gate.kind === "sites" && gate.siteIds.has(siteId));
}

export async function syncDataPlane(db: Database, platform: Platform, gate: RollupGate): Promise<{ readonly changed: number }> {
  const [published, extents, builds] = await Promise.all([
    db
      .select({
        siteId: edgePublications.siteId,
        chId: sites.chId,
        calendarGen: sites.calendarGen,
        firstEventAt: edgePublications.firstEventAt,
        rollupGen: edgePublications.rollupGen,
        rollupBuild: edgePublications.rollupBuild,
        exclusionsApplied: edgePublications.exclusionsApplied,
      })
      .from(edgePublications)
      .innerJoin(sites, eq(sites.id, edgePublications.siteId)),
    platform.control.select<{ site_id: number; first: string }>(
      "SELECT site_id, formatDateTime(first_event_at, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS first FROM site_extents_all",
      new Map(),
    ),
    platform.control.select<{ site_id: number; gen: number; build: number }>(
      "SELECT site_id, gen, min(build) AS build FROM rollup_builds FINAL WHERE completed_at IS NOT NULL GROUP BY site_id, gen",
      new Map(),
    ),
  ]);
  const applied = await appliedExclusions(platform.control);
  const firstOf = new Map(extents.map((row) => [Number(row.site_id), new Date(row.first.replace(/(\.\d{3})\d*Z$/, "$1Z"))]));
  const buildOf = new Map(builds.map((row) => [`${row.site_id}:${row.gen}`, Number(row.build)]));
  let changed = 0;
  for (const row of published) {
    const firstEventAt = firstOf.get(row.chId) ?? null;
    const build = admits(gate, row.siteId) ? buildOf.get(`${row.chId}:${row.calendarGen}`) : undefined;
    const rollupGen = build === undefined ? null : row.calendarGen;
    const rollupBuild = build ?? null;
    const exclusionsApplied = applied.get(row.chId) ?? "";
    if (
      row.firstEventAt?.getTime() === firstEventAt?.getTime() &&
      row.rollupGen === rollupGen &&
      row.rollupBuild === rollupBuild &&
      row.exclusionsApplied === exclusionsApplied
    ) {
      continue;
    }
    await db.update(edgePublications).set({ firstEventAt, rollupGen, rollupBuild, exclusionsApplied }).where(eq(edgePublications.siteId, row.siteId));
    changed++;
  }
  return { changed };
}
