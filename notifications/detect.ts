import type { Database } from "@parlor/data";
import { and, eq, inArray, isNull } from "drizzle-orm";

import {
  type AnalyticsDeps,
  liveSources,
  type NotableEvent,
  notableEvents,
  priorOrders,
  type QueryResult,
  reportDefinitionSchema,
  runQuery,
  sourceKey,
  type SourceKey,
} from "../analytics/index.js";
import { lockedOrgs } from "../billing/index.js";
import { goals, notificationCursors, sites } from "../schema/index.js";
import { type GoalId, type OrgId, resolveSite, type SiteHandle, type SiteId } from "../tenancy/index.js";
import { type EngineDeps, publish, type Signal } from "./engine.js";
import { sourceLabel } from "./kinds.js";

/**
 * Turns what a site recorded into signals (docs/notifications.md). Event news (orders, goals)
 * follows a per-site cursor over ClickHouse `inserted_at` and runs within seconds of a pipeline
 * nudge; window news (surge, new source, best day) is checked by the minute job for sites active
 * in the last hour. The engine's ledger makes every read safe to repeat.
 */
export interface DetectDeps extends EngineDeps {
  readonly analytics: AnalyticsDeps;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Rows inserted while the previous read ran, and ClickHouse's clock against the app's. */
const CURSOR_OVERLAP_MS = 15_000;
/** A site never read starts here, so turning the feature on does not replay old orders. */
const FIRST_READ_MS = 2 * MINUTE_MS;
/** A touch older than this is not what brought the order back. */
const TOUCH_LOOKBACK_MS = 30 * DAY_MS;
const RETURNING_AFTER_MS = DAY_MS;
const ACTIVE_FOR_MS = HOUR_MS;
const SURGE_WINDOW_MINUTES = 5;
const SURGE_MIN_VISITORS = 10;
const SURGE_MIN_RATIO = 3;
const SURGE_EVERY_MS = 3 * HOUR_MS;
const NEW_SOURCE_KEEP_MS = 30 * DAY_MS;
const NEW_SOURCE_MIN_HISTORY_MS = 7 * DAY_MS;
const RECORD_MIN_VISITORS = 20;
const RECORD_MIN_DAYS = 14;
const SLOW_CHECK_EVERY_MS = 10 * MINUTE_MS;
const NO_SOURCE = new Set(["Direct", "Unassigned"]);

/** Sites the pipeline wrote to lately, by ClickHouse id: when, and when the slow checks last ran. */
const active = new Map<number, { seen: number; slowAt: number }>();
const dirty = new Set<number>();
let running: Promise<void> | undefined;

/**
 * The pipeline wrote events for these sites. Reads them as soon as the pass before finishes, so
 * a burst of nudges costs one read per site, not one per batch. Returns the pass to wait on.
 */
export function nudge(deps: DetectDeps, chIds: readonly number[]): Promise<void> {
  const now = deps.now().getTime();
  for (const chId of chIds) {
    dirty.add(chId);
    const known = active.get(chId);
    active.set(chId, { seen: now, slowAt: known?.slowAt ?? 0 });
  }
  running ??= drain(deps).finally(() => {
    running = undefined;
  });
  return running;
}

async function drain(deps: DetectDeps): Promise<void> {
  while (dirty.size > 0) {
    const batch = [...dirty];
    dirty.clear();
    await detectEvents(deps, batch);
  }
}

/** The minute job: event news for every active site (a lost nudge waits a minute at most), then window news. */
export async function minute(deps: DetectDeps): Promise<{ readonly sites: number }> {
  const now = deps.now().getTime();
  for (const [chId, state] of active) if (now - state.seen > ACTIVE_FOR_MS) active.delete(chId);
  const chIds = [...active.keys()];
  if (chIds.length === 0) return { sites: 0 };
  await nudge(deps, []);
  await detectEvents(deps, chIds);
  const all = await handlesOf(deps.db, chIds);
  const locked = await lockedOrgs(deps.db, all.map((site) => `org:${site.orgId}`), deps.now());
  const handles = all.filter((site) => !locked.has(`org:${site.orgId}`));
  await Promise.all(
    handles.map(async (site) => {
      const state = active.get(site.chId as number);
      const slow = state !== undefined && now - state.slowAt >= SLOW_CHECK_EVERY_MS;
      if (state && slow) state.slowAt = now;
      const signals = (
        await Promise.all([surge(deps, site), ...(slow ? [newSources(deps, site), bestDay(deps, site)] : [])].map((check) => check.catch((error: unknown) => failed(site, error))))
      ).flat();
      await publish(deps, signals);
    }),
  );
  return { sites: handles.length };
}

/** Forgets the active sites, for specs. */
export function resetDetection(): void {
  active.clear();
  dirty.clear();
}

async function detectEvents(deps: DetectDeps, chIds: readonly number[]): Promise<void> {
  const handles = await handlesOf(deps.db, chIds);
  for (const site of handles) {
    try {
      await publish(deps, await siteEvents(deps, site));
    } catch (error) {
      failed(site, error);
    }
  }
}

function failed(site: SiteHandle, error: unknown): [] {
  console.error(JSON.stringify({ event: "notification_detect_failed", site: site.id, error: String(error) }));
  return [];
}

async function handlesOf(db: Database, chIds: readonly number[]): Promise<SiteHandle[]> {
  if (chIds.length === 0) return [];
  const rows = await db
    .select({ id: sites.id, scope: sites.scope })
    .from(sites)
    .where(and(inArray(sites.chId, [...chIds]), isNull(sites.deletedAt), isNull(sites.archivedAt)));
  const resolved = await Promise.all(
    rows.map((row) => resolveSite(db, { kind: "org", orgId: row.scope.slice(4) as OrgId }, row.id as SiteId).catch(() => undefined)),
  );
  return resolved.filter((site): site is SiteHandle => site !== undefined);
}

/** Orders and goal completions inserted since the site's cursor, as signals; moves the cursor. */
export async function siteEvents(deps: DetectDeps, site: SiteHandle): Promise<Signal[]> {
  const now = deps.now();
  const scope = `org:${site.orgId}`;
  const [cursor] = await deps.db
    .select({ readThrough: notificationCursors.readThrough })
    .from(notificationCursors)
    .where(and(eq(notificationCursors.scope, scope), eq(notificationCursors.siteId, site.id)));
  const readThrough = new Date(now.getTime() - CURSOR_OVERLAP_MS);
  const moveCursor = () =>
    deps.db
      .insert(notificationCursors)
      .values({ scope, siteId: site.id, readThrough })
      .onConflictDoUpdate({ target: [notificationCursors.scope, notificationCursors.siteId], set: { readThrough } });
  // A locked org's events are passed over, not held back: paying again does not replay them.
  if ((await lockedOrgs(deps.db, [scope], now)).has(scope)) {
    await moveCursor();
    return [];
  }
  const since = cursor?.readThrough ?? new Date(now.getTime() - FIRST_READ_MS);
  const siteGoals = await deps.db
    .select({ id: goals.id, name: goals.name, matcher: goals.matcher })
    .from(goals)
    .where(and(eq(goals.scope, scope), eq(goals.siteId, site.id), isNull(goals.deletedAt), isNull(goals.archivedAt)));
  const events = await notableEvents(deps.analytics, site, since, siteGoals.map((goal) => ({ id: goal.id as GoalId, matcher: goal.matcher })));
  await moveCursor();
  if (events.length === 0) return [];
  const names = new Map(siteGoals.map((goal) => [goal.id, goal.name]));
  return [...(await orderSignals(deps, site, events.filter((event) => event.order))), ...goalSignals(site, events, names)];
}

async function orderSignals(deps: DetectDeps, site: SiteHandle, orders: readonly NotableEvent[]): Promise<Signal[]> {
  if (orders.length === 0) return [];
  const credited = orders.map((event) => ({ event, source: creditedSource(event) }));
  const prior = await priorOrders(deps.analytics, site, new Date(orders[0]!.at), credited.map(({ source }) => source));
  let siteHasOrder = prior.any;
  const sourcesWithOrder = new Set(prior.sources);
  return credited.map(({ event, source }) => {
    const order = event.order!;
    const label = sourceLabel(source.domain, source.channel);
    const at = new Date(event.at);
    const base = { org: site.orgId, siteId: site.id, key: `order:${event.id}`, group: site.id, at } as const;
    const plain: Signal<"order"> = {
      ...base,
      kind: "order",
      facts: { orders: 1, totals: { [order.currency]: order.amount }, latest: { amount: order.amount, currency: order.currency, source: label } },
    };
    const key = sourceKey(source);
    const firstOfSite = !siteHasOrder;
    const firstOfSource = !NO_SOURCE.has(source.channel) && !sourcesWithOrder.has(key);
    siteHasOrder = true;
    sourcesWithOrder.add(key);
    if (firstOfSite || firstOfSource) {
      return {
        ...base,
        kind: "firstConversion",
        facts: { amount: order.amount, currency: order.currency, source: label, siteFirst: firstOfSite },
        instead: plain,
      } satisfies Signal<"firstConversion">;
    }
    if (event.touch && event.touch.ageMs >= RETURNING_AFTER_MS && event.touch.ageMs <= TOUCH_LOOKBACK_MS) {
      return {
        ...base,
        kind: "returning",
        facts: {
          orders: 1,
          totals: { [order.currency]: order.amount },
          latest: { amount: order.amount, currency: order.currency, source: label, days: Math.floor(event.touch.ageMs / DAY_MS) },
        },
        instead: plain,
      } satisfies Signal<"returning">;
    }
    return plain;
  });
}

/** The last non-Direct visit within the lookback when there was one, else the order's own visit. */
function creditedSource(event: NotableEvent): SourceKey {
  if (event.touch && event.touch.ageMs <= TOUCH_LOOKBACK_MS) return { channel: event.touch.channel, domain: event.touch.domain };
  return event.entry;
}

function goalSignals(site: SiteHandle, events: readonly NotableEvent[], names: ReadonlyMap<string, string>): Signal<"goal">[] {
  return events
    .filter((event) => !event.order)
    .flatMap((event) =>
      event.goals.flatMap((goalId) => {
        const goal = names.get(goalId);
        if (!goal) return [];
        return [
          {
            kind: "goal",
            org: site.orgId,
            siteId: site.id,
            key: `goal:${event.id}:${goalId}`,
            group: `${site.id}:${goalId}`,
            at: new Date(event.at),
            facts: { goalId, goal, source: sourceLabel(event.entry.domain, event.entry.channel) },
          } satisfies Signal<"goal">,
        ];
      }),
    );
}

/** How many people are usually on the site at this hour of the day, by site and local hour. */
const usual = new Map<string, number>();

async function surge(deps: DetectDeps, site: SiteHandle): Promise<Signal[]> {
  const now = deps.now();
  const live = await liveSources(deps.analytics, site, SURGE_WINDOW_MINUTES);
  if (live.visitors < SURGE_MIN_VISITORS) return [];
  const hour = localParts(now, site.timezone);
  const cacheKey = `${site.id}|${hour.date}|${hour.hour}`;
  let baseline = usual.get(cacheKey);
  if (baseline === undefined) {
    const week = await run(deps, site, { range: { from: shiftDate(hour.date, -7), to: shiftDate(hour.date, -1) }, report: { kind: "trend", interval: "hour", metrics: ["visitors"] } });
    const sameHour = trendSeries(week).filter((point) => Number(point.start.slice(11, 13)) === hour.hour);
    const hourly = sameHour.reduce((sum, point) => sum + point.visitors, 0) / 7;
    baseline = (hourly * SURGE_WINDOW_MINUTES) / 60;
    usual.set(cacheKey, baseline);
  }
  const ratio = live.visitors / Math.max(baseline, 1);
  if (ratio < SURGE_MIN_RATIO) return [];
  return [
    {
      kind: "surge",
      org: site.orgId,
      siteId: site.id,
      key: `surge:${site.id}:${Math.floor(now.getTime() / SURGE_EVERY_MS)}`,
      group: site.id,
      at: now,
      keepKeyMs: SURGE_EVERY_MS + HOUR_MS,
      facts: { visitors: live.visitors, ratio: Math.floor(ratio), source: live.top ? sourceLabel(live.top.domain, live.top.channel) : null },
    },
  ];
}

/** Referrers that brought several people today and nobody in the 30 days before. */
async function newSources(deps: DetectDeps, site: SiteHandle): Promise<Signal[]> {
  const now = deps.now();
  const first = site.history.firstEventAt;
  if (!first || now.getTime() - first.getTime() < NEW_SOURCE_MIN_HISTORY_MS) return [];
  const today = localParts(now, site.timezone).date;
  const [todays, month] = await Promise.all([
    run(deps, site, { range: { preset: "today" }, report: { kind: "ranking", dimension: "referrer", metrics: ["visitors"], limit: 50 } }),
    run(deps, site, { range: { from: shiftDate(today, -30), to: shiftDate(today, -1) }, report: { kind: "trend", interval: "day", metrics: ["visitors"] } }),
  ]);
  const daily = trendSeries(month).reduce((sum, point) => sum + point.visitors, 0) / 30;
  const enough = Math.max(3, Math.ceil(daily * 0.02));
  const candidates = rankingRows(todays).filter((row) => row.value && row.visitors >= enough);
  if (candidates.length === 0) return [];
  const before = await run(deps, site, {
    range: { from: shiftDate(today, -30), to: shiftDate(today, -1) },
    filters: [{ dimension: "referrer", op: "is", values: candidates.map((row) => row.value) }],
    report: { kind: "ranking", dimension: "referrer", metrics: ["visitors"], limit: 50 },
  });
  const seen = new Set(rankingRows(before).filter((row) => row.visitors > 0).map((row) => row.value));
  return candidates
    .filter((row) => !seen.has(row.value))
    .map((row) => ({
      kind: "newSource",
      org: site.orgId,
      siteId: site.id,
      key: `newSource:${site.id}:${row.value}`,
      group: site.id,
      at: now,
      keepKeyMs: NEW_SOURCE_KEEP_MS,
      facts: { source: sourceLabel(row.value, ""), visitors: row.visitors },
    }));
}

/** The best day by visitors before today, by site and local date. */
const bestBefore = new Map<string, { readonly visitors: number; readonly days: number }>();

async function bestDay(deps: DetectDeps, site: SiteHandle): Promise<Signal[]> {
  const now = deps.now();
  const today = localParts(now, site.timezone).date;
  const cacheKey = `${site.id}|${today}`;
  let best = bestBefore.get(cacheKey);
  if (!best) {
    const year = await run(deps, site, { range: { from: shiftDate(today, -365), to: shiftDate(today, -1) }, report: { kind: "trend", interval: "day", metrics: ["visitors"] } });
    const days = trendSeries(year).filter((point) => point.visitors > 0);
    best = { visitors: Math.max(0, ...days.map((point) => point.visitors)), days: days.length };
    bestBefore.set(cacheKey, best);
  }
  if (best.days < RECORD_MIN_DAYS) return [];
  const todays = trendTotal(await run(deps, site, { range: { preset: "today" }, report: { kind: "trend", interval: "day", metrics: ["visitors"] } }));
  if (todays < RECORD_MIN_VISITORS || todays <= best.visitors) return [];
  return [{ kind: "record", org: site.orgId, siteId: site.id, key: `record:${site.id}:${today}`, group: site.id, at: now, facts: { visitors: todays } }];
}

async function run(deps: DetectDeps, site: SiteHandle, definition: unknown): Promise<QueryResult> {
  return runQuery(deps.analytics, site, reportDefinitionSchema.parse(definition));
}

function trendSeries(result: QueryResult): { readonly start: string; readonly visitors: number }[] {
  if (result.kind !== "trend") return [];
  return result.series.map((point) => ({ start: point.start, visitors: Number(point.values.visitors ?? 0) }));
}

function trendTotal(result: QueryResult): number {
  return result.kind === "trend" ? Number(result.totals.visitors ?? 0) : 0;
}

function rankingRows(result: QueryResult): { readonly value: string; readonly visitors: number }[] {
  if (result.kind !== "ranking") return [];
  return result.rows.map((row) => ({ value: row.value, visitors: Number(row.values.visitors ?? 0) }));
}

/** The local date (YYYY-MM-DD) and hour (0-23) of an instant in a timezone. */
function localParts(at: Date, timezone: string): { readonly date: string; readonly hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
