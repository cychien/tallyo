import type { Tag } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, exists, getTableName, isNotNull, isNull, lt, or, type SQL } from "drizzle-orm";

import { type AnalyticsDeps, type PreparedQuery, prepareQuery, type QueryResult, type ReportDefinition } from "../analytics/index.js";
import { PLANS, type PlanId, requireFunnels } from "../billing/index.js";
import { platform } from "../platform/index.js";
import { billingAccounts, reportSnapshots, sites } from "../schema/index.js";
import { formatScope, type SiteHandle, type SiteId } from "../tenancy/index.js";
import { goalRecords } from "./goal-records.js";
import { linkCatalog } from "./link-catalog.js";

/**
 * Stale-while-revalidate reports. Every report a site's viewers or agents run is stored in
 * `report_snapshots` under the engine's `PreparedQuery.key`, shared by the whole org:
 *
 * - never computed: compute now, store, answer;
 * - computed within `meta.cacheSeconds` (10 s for a window reaching today, 300 s otherwise): answer it;
 * - older, but within `STALE_ANSWER_MS`: answer it at once, and recompute in the background. One
 *   caller claims the refresh in Postgres, so concurrent opens on any server instance start one
 *   recompute; when it lands, Parlor sync refetches every open query that reads the site's snapshots;
 * - older still: recompute before answering, so a page never opens on numbers that old. Concurrent
 *   opens in this instance share the one run; a failed run answers the stored result.
 */

/** A report's result as `query` and `runReport` answer it. */
export type SnapshotResult = QueryResult & {
  /** When this result was computed, as an ISO 8601 instant. */
  readonly computedAt: string;
  /** A newer result is being computed; open pages update by themselves when it lands. */
  readonly refreshing: boolean;
};

/** ClickHouse stops a dashboard query at 30 s at most (executionSecondsFor); a refresh not done by then has failed. */
const REFRESH_LEASE_MS = 60_000;
const RETRY_AFTER_FAILURE_MS = 60_000;
/** The oldest stored result answered while a newer one is computed; live pages poll this often. */
const STALE_ANSWER_MS = 30_000;
/** A snapshot is recomputed whenever it is opened past its freshness, so this is "not opened for". */
export const SNAPSHOT_IDLE_DAYS = 7;
const DAY_MS = 86_400_000;

/** The engine's dependencies for a call: the dashboard ClickHouse user and this call's db. */
export function analyticsDeps(db: Database): AnalyticsDeps {
  return {
    clickhouse: platform().analytics,
    goals: (site, ids) => goalRecords(db, site, ids),
    links: (site) => linkCatalog(db, site),
    now: () => platform().now(),
  };
}

/** What a query that reads a site's snapshots declares, and what a stored refresh announces. */
export function snapshotTags(siteId: SiteId): Tag[] {
  return [[getTableName(reportSnapshots), siteId]];
}

interface Computed {
  readonly result: QueryResult;
  readonly computedAt: Date;
}

const computing = new Map<string, Promise<Computed>>();

export async function snapshotQuery(db: Database, site: SiteHandle, definition: ReportDefinition): Promise<SnapshotResult> {
  const scope = formatScope({ kind: "org", orgId: site.orgId });
  if (definition.report.kind === "funnel") await requireFunnels(db, scope);
  const prepared = await prepareQuery(analyticsDeps(db), site, definition);
  const target = { scope, siteId: site.id, prepared };
  const [stored] = await db.select().from(reportSnapshots).where(snapshotIs(target)).limit(1);
  if (!stored) return answer(await compute(db, target), false);
  const now = platform().now();
  const age = now.getTime() - stored.computedAt.getTime();
  if (age <= prepared.cacheSeconds * 1000) return answer(stored, refreshRunning(stored, now));
  if (age > STALE_ANSWER_MS) return recomputeNow(db, target, stored, now);
  if (await claimRefresh(db, target, now)) {
    platform().background(refresh(db, target));
    return answer(stored, true);
  }
  const [current = stored] = await db.select().from(reportSnapshots).where(snapshotIs(target)).limit(1);
  return answer(current, refreshRunning(current, now));
}

interface Target {
  readonly scope: string;
  readonly siteId: SiteId;
  readonly prepared: PreparedQuery;
}

function snapshotIs({ scope, siteId, prepared }: Target): SQL {
  return and(eq(reportSnapshots.scope, scope), eq(reportSnapshots.siteId, siteId), eq(reportSnapshots.key, prepared.key))!;
}

function answer(snapshot: Computed, refreshing: boolean): SnapshotResult {
  return { ...snapshot.result, computedAt: snapshot.computedAt.toISOString(), refreshing };
}

function refreshRunning(stored: typeof reportSnapshots.$inferSelect, now: Date): boolean {
  return stored.refreshStartedAt !== null && now.getTime() - stored.refreshStartedAt.getTime() < REFRESH_LEASE_MS;
}

/** Row-level: of concurrent callers on any instance, the first to update the row wins. */
async function claimRefresh(db: Database, target: Target, now: Date): Promise<boolean> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const claimed = await db
    .update(reportSnapshots)
    .set({ refreshStartedAt: now })
    .where(
      and(
        snapshotIs(target),
        lt(reportSnapshots.computedAt, ago(target.prepared.cacheSeconds * 1000)),
        or(isNull(reportSnapshots.refreshStartedAt), lt(reportSnapshots.refreshStartedAt, ago(REFRESH_LEASE_MS))),
        or(isNull(reportSnapshots.refreshFailedAt), lt(reportSnapshots.refreshFailedAt, ago(RETRY_AFTER_FAILURE_MS))),
      ),
    )
    .returning({ key: reportSnapshots.key });
  return claimed.length > 0;
}

async function recomputeNow(db: Database, target: Target, stored: typeof reportSnapshots.$inferSelect, now: Date): Promise<SnapshotResult> {
  if (stored.refreshFailedAt !== null && now.getTime() - stored.refreshFailedAt.getTime() <= RETRY_AFTER_FAILURE_MS) return answer(stored, false);
  try {
    return answer(await compute(db, target), false);
  } catch (error) {
    await recordFailure(db, target, error);
    return answer(stored, false);
  }
}

async function refresh(db: Database, target: Target): Promise<void> {
  try {
    await compute(db, target);
  } catch (error) {
    await recordFailure(db, target, error);
  }
  await platform()
    .announce(target.scope, snapshotTags(target.siteId))
    .catch((error: unknown) => console.error(JSON.stringify({ event: "snapshot_announce_failed", site: target.siteId, error: String(error) })));
}

async function recordFailure(db: Database, target: Target, error: unknown): Promise<void> {
  console.error(JSON.stringify({ event: "snapshot_refresh_failed", site: target.siteId, error: String(error) }));
  await db
    .update(reportSnapshots)
    .set({ refreshStartedAt: null, refreshFailedAt: platform().now() })
    .where(snapshotIs(target))
    .catch((failure: unknown) => console.error(JSON.stringify({ event: "snapshot_release_failed", site: target.siteId, error: String(failure) })));
}

/** Runs the query once per key at a time in this instance, and stores the result unless a newer one is stored. */
function compute(db: Database, target: Target): Promise<Computed> {
  const id = `${target.scope}\u0000${target.siteId}\u0000${target.prepared.key}`;
  const running = computing.get(id);
  if (running) return running;
  const started = (async () => {
    const computedAt = platform().now();
    const result = await target.prepared.run();
    await store(db, target, { result, computedAt });
    return { result, computedAt };
  })().finally(() => computing.delete(id));
  computing.set(id, started);
  return started;
}

async function store(db: Database, { scope, siteId, prepared }: Target, { result, computedAt }: Computed): Promise<void> {
  const values = { result, computedAt, windowStart: prepared.windowStart, refreshStartedAt: null, refreshFailedAt: null };
  await db.transaction(async (tx) => {
    // FOR SHARE waits out a concurrent site deletion, so a late refresh cannot outlive the site.
    const [live] = await tx
      .select({ id: sites.id })
      .from(sites)
      .where(and(eq(sites.scope, scope), eq(sites.id, siteId), isNull(sites.deletedAt)))
      .for("share");
    if (!live) return;
    await tx
      .insert(reportSnapshots)
      .values({ scope, siteId, key: prepared.key, ...values })
      .onConflictDoUpdate({
        target: [reportSnapshots.scope, reportSnapshots.siteId, reportSnapshots.key],
        set: values,
        setWhere: lt(reportSnapshots.computedAt, computedAt),
      });
  });
}

/** Refresh pressed twice, or by two people at once, recomputes once. */
const EXPIRE_GRACE_MS = 5_000;

/** Drops the site's stored results, so each report computes anew the next time it is opened. */
export async function expireSiteSnapshots(db: Database, scope: string, siteId: SiteId): Promise<void> {
  const before = new Date(platform().now().getTime() - EXPIRE_GRACE_MS);
  await db.delete(reportSnapshots).where(and(eq(reportSnapshots.scope, scope), eq(reportSnapshots.siteId, siteId), lt(reportSnapshots.computedAt, before)));
}

/** A site's snapshots go with the site; call inside the deleting action's transaction. */
export async function deleteSiteSnapshots(db: Database, scope: string, siteId: SiteId): Promise<void> {
  await db.delete(reportSnapshots).where(and(eq(reportSnapshots.scope, scope), eq(reportSnapshots.siteId, siteId)));
}

/**
 * The minute job's sweep: snapshots not opened for `SNAPSHOT_IDLE_DAYS`, of deleted sites, and of
 * windows reaching past the org's plan retention (the pipeline has deleted those events).
 */
export async function pruneSnapshots(db: Database, now: Date): Promise<number> {
  const retentionCutoffs = (Object.entries(PLANS) as [PlanId, (typeof PLANS)[PlanId]][]).map(([planId, plan]) =>
    and(eq(billingAccounts.planId, planId), lt(reportSnapshots.windowStart, new Date(now.getTime() - plan.retentionDays * DAY_MS))),
  );
  const pruned = await db
    .delete(reportSnapshots)
    .where(
      or(
        lt(reportSnapshots.computedAt, new Date(now.getTime() - SNAPSHOT_IDLE_DAYS * DAY_MS)),
        exists(
          db
            .select({ id: sites.id })
            .from(sites)
            .where(and(eq(sites.scope, reportSnapshots.scope), eq(sites.id, reportSnapshots.siteId), isNotNull(sites.deletedAt))),
        ),
        exists(
          db
            .select({ scope: billingAccounts.scope })
            .from(billingAccounts)
            .where(and(eq(billingAccounts.scope, reportSnapshots.scope), or(...retentionCutoffs))),
        ),
      ),
    )
    .returning({ key: reportSnapshots.key });
  return pruned.length;
}
