import type { Database } from "@parlor/data";
import { and, asc, eq, isNotNull, isNull, lte } from "drizzle-orm";

import type { ClickHouseHttp } from "../clickhouse/http.js";
import { searchConsoleConnections, sites } from "../schema/index.js";
import { GrantRevoked, ROWS_PER_PAGE, type SearchConsoleApi, type SearchRow } from "./google.js";
import { onSite } from "./properties.js";
import type { Sealer } from "./secrets.js";

export interface SyncDeps {
  readonly db: Database;
  readonly control: ClickHouseHttp;
  readonly google: SearchConsoleApi;
  readonly sealer: Sealer;
  readonly now: Date;
}

/** Google keeps 16 months; the import stops a little inside that. */
export const HISTORY_DAYS = 480;
/** Days fetched per backfill step: one Search Analytics request, paged. */
const STEP_DAYS = 28;
/** Google revises roughly its last three days; these are fetched again on each refresh. */
const REVISED_DAYS = 4;
const REFRESH_EVERY_MS = 6 * 3_600_000;
const RETRY_AFTER_MS = 3_600_000;
/** Sites taken up per run, so one minute's job stays short. */
const SITES_PER_RUN = 3;

export interface SyncRun {
  readonly synced: number;
  readonly failed: number;
  /** The scopes of the sites stepped, whose open pages should refetch. */
  readonly scopes: readonly string[];
}

/** A property verified only now may get its earlier days from Google late: its history is walked again each day for this long. */
const RESCAN_DAYS = 7;
const DAY_MS = 86_400_000;

const importable = (deps: SyncDeps) =>
  and(isNotNull(searchConsoleConnections.property), isNull(searchConsoleConnections.revokedAt), isNull(sites.deletedAt), lte(searchConsoleConnections.syncAfter, deps.now));

/**
 * One step of the import for each site due: the newest days when they are due a refresh, else the
 * next 28 days back until 16 months are in. A step writes each fetched day as a new copy and then
 * drops the older copies, so a reader never sees a day half written or counted twice.
 */
export async function syncSearchConsole(deps: SyncDeps): Promise<SyncRun> {
  const due = await deps.db
    .select({ connection: searchConsoleConnections, chId: sites.chId, domain: sites.domain })
    .from(searchConsoleConnections)
    .innerJoin(sites, eq(sites.id, searchConsoleConnections.siteId))
    .where(importable(deps))
    .orderBy(asc(searchConsoleConnections.syncAfter))
    .limit(SITES_PER_RUN);
  let synced = 0;
  for (const { connection, chId, domain } of due) if (await guardedStep(deps, connection, chId, domain)) synced++;
  return { synced, failed: due.length - synced, scopes: [...new Set(due.map(({ connection }) => connection.scope))] };
}

/** The first step for a site whose property was just set, so its latest days show without waiting for the job. */
export async function importNow(deps: SyncDeps, siteId: string): Promise<void> {
  const [found] = await deps.db
    .select({ connection: searchConsoleConnections, chId: sites.chId, domain: sites.domain })
    .from(searchConsoleConnections)
    .innerJoin(sites, eq(sites.id, searchConsoleConnections.siteId))
    .where(and(eq(searchConsoleConnections.siteId, siteId), importable(deps)))
    .limit(1);
  if (found) await guardedStep(deps, found.connection, found.chId, found.domain);
}

async function guardedStep(deps: SyncDeps, connection: Connection, chId: number, domain: string): Promise<boolean> {
  try {
    await step(deps, connection, chId, domain);
    return true;
  } catch (error) {
    const revoked = error instanceof GrantRevoked;
    await deps.db
      .update(searchConsoleConnections)
      .set({ lastError: String(error).slice(0, 500), syncAfter: new Date(deps.now.getTime() + RETRY_AFTER_MS), ...(revoked ? { revokedAt: deps.now } : {}) })
      .where(eq(searchConsoleConnections.siteId, connection.siteId));
    console.error(JSON.stringify({ event: "search_console_sync_failed", site: connection.siteId, revoked, error: String(error) }));
    return false;
  }
}

type Connection = typeof searchConsoleConnections.$inferSelect;

/**
 * `backfillTo` is the newest day the walk back has yet to fetch, null once it reached 16 months. In
 * the first week after connecting, a finished walk starts over once a day, since Google may fill a
 * newly verified property's earlier days only later.
 */
async function step(deps: SyncDeps, connection: Connection, chId: number, domain: string): Promise<void> {
  const now = deps.now.getTime();
  const newest = addDays(googleToday(deps.now), -1);
  const oldest = addDays(newest, -HISTORY_DAYS + 1);
  const refreshDue = connection.syncedTo === null || connection.refreshedAt === null || now - connection.refreshedAt.getTime() >= REFRESH_EVERY_MS;
  const rescanDue =
    connection.backfillTo === null &&
    now - connection.connectedAt.getTime() < RESCAN_DAYS * DAY_MS &&
    (connection.historyPassAt === null || now - connection.historyPassAt.getTime() >= DAY_MS);
  const walkFrom = rescanDue ? addDays(newest, -REVISED_DAYS) : connection.backfillTo;

  let range: { readonly from: string; readonly to: string };
  const patch: Partial<typeof searchConsoleConnections.$inferInsert> = { lastError: null };
  if (refreshDue) {
    // The first import takes the latest weeks; later ones the revised days, or every day since the last when the job fell behind.
    const from = connection.syncedTo === null ? addDays(newest, -STEP_DAYS + 1) : maxDay(minDay(addDays(newest, -REVISED_DAYS + 1), addDays(connection.syncedTo, 1)), oldest);
    range = { from, to: newest };
    patch.refreshedAt = deps.now;
    if (connection.syncedTo === null) Object.assign(patch, { backfillTo: addDays(from, -1), historyPassAt: deps.now });
  } else if (walkFrom !== null && walkFrom >= oldest) {
    range = { from: maxDay(addDays(walkFrom, -STEP_DAYS + 1), oldest), to: walkFrom };
    patch.backfillTo = range.from > oldest ? addDays(range.from, -1) : null;
    if (rescanDue) patch.historyPassAt = deps.now;
  } else {
    await schedule(deps, connection.siteId, { backfillTo: null }, nextRun(connection, null, connection.refreshedAt!.getTime(), connection.historyPassAt?.getTime() ?? now));
    return;
  }

  const refreshToken = await deps.sealer.open(connection.refreshToken);
  if (refreshToken === null) throw new GrantRevoked("The stored grant cannot be read; connect again");
  const rows = await fetchRange(deps.google, await deps.google.accessToken(refreshToken), connection.property!, range);
  await writeDays(deps.control, chId, range, rows.filter((row) => onSite(domain, row.page)), deps.now);

  patch.syncedFrom = connection.syncedFrom === null || range.from < connection.syncedFrom ? range.from : connection.syncedFrom;
  patch.syncedTo = connection.syncedTo === null || range.to > connection.syncedTo ? range.to : connection.syncedTo;
  const backfillTo = patch.backfillTo !== undefined ? patch.backfillTo : connection.backfillTo;
  const refreshedAt = (patch.refreshedAt ?? connection.refreshedAt!).getTime();
  const historyPassAt = (patch.historyPassAt ?? connection.historyPassAt)?.getTime() ?? now;
  await schedule(deps, connection.siteId, patch, nextRun(connection, backfillTo, refreshedAt, historyPassAt, now));
}

/** At once while the walk back is unfinished; else at the next refresh, or the next day's walk in the first week. */
function nextRun(connection: Connection, backfillTo: string | null | undefined, refreshedAt: number, historyPassAt: number, now = refreshedAt): number {
  if (backfillTo != null) return now;
  const refresh = refreshedAt + REFRESH_EVERY_MS;
  const rescan = historyPassAt + DAY_MS;
  return rescan < connection.connectedAt.getTime() + RESCAN_DAYS * DAY_MS ? Math.min(refresh, rescan) : refresh;
}

async function schedule(deps: SyncDeps, siteId: string, patch: Partial<typeof searchConsoleConnections.$inferInsert>, at: number): Promise<void> {
  await deps.db
    .update(searchConsoleConnections)
    .set({ ...patch, syncAfter: new Date(at) })
    .where(eq(searchConsoleConnections.siteId, siteId));
}

async function fetchRange(google: SearchConsoleApi, accessToken: string, property: string, range: { readonly from: string; readonly to: string }): Promise<SearchRow[]> {
  const rows: SearchRow[] = [];
  for (let startRow = 0; ; startRow += ROWS_PER_PAGE) {
    const page = await google.rows(accessToken, property, { ...range, startRow });
    rows.push(...page);
    if (page.length < ROWS_PER_PAGE) return rows;
  }
}

async function writeDays(control: ClickHouseHttp, chId: number, range: { readonly from: string; readonly to: string }, rows: readonly SearchRow[], now: Date): Promise<void> {
  const fetchedAt = now.toISOString().replace("T", " ").replace("Z", "");
  await control.insert(
    "search_console_rows",
    rows.map((row) => ({ site_id: chId, day: row.day, fetched_at: fetchedAt, query: row.query, page: row.page, clicks: row.clicks, impressions: row.impressions, position: row.position })),
  );
  await control.command(
    `DELETE FROM search_console_rows WHERE site_id = ${chId} AND day BETWEEN '${range.from}' AND '${range.to}' AND fetched_at < toDateTime64('${fetchedAt}', 3, 'UTC')`,
  );
}

/** Forgets a site's imported rows, after it disconnects, picks another property or is deleted. */
export async function forgetRows(control: ClickHouseHttp, chId: number): Promise<void> {
  await control.command(`DELETE FROM search_console_rows WHERE site_id = ${chId}`);
}

/** Search Console's days are Pacific time. */
export function googleToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function maxDay(a: string, b: string): string {
  return a > b ? a : b;
}

function minDay(a: string, b: string): string {
  return a < b ? a : b;
}
