import type { SiteHandle } from "../tenancy/index.js";
import { and } from "./compile/predicates.js";
import { p, PENDING_HASHES, PENDING_PERSONS, raw, SITE_PARAM, type Sql, sql, tenantQuery } from "./compile/sql.js";
import { isoInstant } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";

/**
 * The events a site recorded in the last few minutes, newest first, for checking an install: did
 * this event arrive, and under which distinct id. A page of them comes at a time, ordered by when
 * they were received; an older page continues from the previous page's `older` cursor. A poll
 * passes back the previous answer's `next` and gets only rows written since, keyed by
 * `inserted_at`, when ClickHouse wrote them, so an event whose insert lands late (a retried batch)
 * still shows up; `next` overlaps the previous read and the caller drops ids it already holds.
 */
export interface LiveEvent {
  readonly id: string;
  /** When it happened, as the sender stamped it; ISO 8601 instant. */
  readonly at: string;
  readonly receivedAt: string;
  readonly name: string;
  readonly source: "browser" | "server";
  readonly distinctId: string;
  /** A browser's own anonymous id (the script mints UUIDv7s) rather than an identified user id. */
  readonly anonymous: boolean;
  /** The person the distinct id belongs to, devices merged: what the visitor page is keyed by. */
  readonly personId: string;
  readonly hostname: string | null;
  readonly path: string | null;
  readonly properties: Readonly<Record<string, unknown>>;
  readonly revenue: { readonly amount: string; readonly currency: string; readonly orderId: string } | null;
}

export interface LiveEvents {
  readonly events: readonly LiveEvent[];
  /** Pass as `since` on the next poll. */
  readonly next: string;
  /** Pass as `before` for the page after these, further back; null when no older event is in the window. */
  readonly older: string | null;
  readonly windowMinutes: number;
  /** The server's clock when it read. */
  readonly asOf: string;
}

export interface LiveEventsRequest {
  /** Only rows written after it, the previous answer's `next`. */
  readonly since?: Date | undefined;
  /** The previous page's `older`. */
  readonly before?: string | undefined;
}

export const LIVE_EVENTS_WINDOW_MINUTES = 15;
/** How many events a page holds. */
export const LIVE_EVENTS_PAGE = 50;
/** The most a poll returns, newest first: more than a busy site writes between two polls. */
const POLL_LIMIT = 100;
const MINUTE_MS = 60_000;
/** Covers inserts still landing during the previous read and the app's clock against ClickHouse's. */
const OVERLAP_MS = 15_000;
/**
 * Bounds the sender's timestamp so ClickHouse skips every part without recent events; an event
 * stamped longer than this before it was received (a resend parked for an hour) is not shown.
 */
const STAMP_LOOKBACK_MS = 30 * MINUTE_MS;
const CLOCK_SKEW_MS = 2 * MINUTE_MS;
/** A cursor kept open longer than this reads no further back, so an old tab never scans hours of events. */
const OLDEST_FLOOR_MS = 6 * 60 * MINUTE_MS;
const ANONYMOUS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Row {
  readonly id: string;
  readonly at: string;
  readonly received_at: string;
  readonly name: string;
  readonly source: "browser" | "server";
  readonly distinct_id: string;
  readonly person_id: string;
  readonly hostname: string;
  readonly path: string;
  readonly properties: string;
  readonly revenue: string;
  readonly currency: string;
  readonly order_id: string;
}

/** Where a page stopped: the window's start it was read under and its last event, the next page continuing below both. */
interface Cursor {
  readonly floor: Date;
  readonly receivedAt: Date;
  readonly id: string;
}

export function encodeLiveCursor(cursor: Cursor): string {
  return [cursor.floor.toISOString(), cursor.receivedAt.toISOString(), cursor.id].join("~");
}

/** A cursor this module wrote, or null for anything else. */
export function decodeLiveCursor(text: string): Cursor | null {
  const [floor, receivedAt, id, ...rest] = text.split("~");
  if (rest.length > 0 || !floor || !receivedAt || !id) return null;
  const cursor = { floor: new Date(floor), receivedAt: new Date(receivedAt), id };
  return Number.isNaN(cursor.floor.getTime()) || Number.isNaN(cursor.receivedAt.getTime()) ? null : cursor;
}

export async function liveEvents(deps: AnalyticsDeps, site: SiteHandle, request: LiveEventsRequest = {}): Promise<LiveEvents> {
  const now = deps.now();
  const windowStart = new Date(now.getTime() - LIVE_EVENTS_WINDOW_MINUTES * MINUTE_MS);
  const next = new Date(Math.max(now.getTime() - OVERLAP_MS, windowStart.getTime())).toISOString();
  const base = { windowMinutes: LIVE_EVENTS_WINDOW_MINUTES, asOf: now.toISOString() };

  if (request.since) {
    const from = request.since > windowStart ? request.since : windowStart;
    const rows = await read(deps, site, now, new Date(now.getTime() - STAMP_LOOKBACK_MS), sql`e.inserted_at >= ${p.instant(from)}`, POLL_LIMIT);
    return { ...base, events: rows.map(toEvent), next, older: null };
  }

  const cursor = request.before ? decodeLiveCursor(request.before) : null;
  if (request.before && !cursor) return { ...base, events: [], next, older: null };
  const oldest = new Date(now.getTime() - OLDEST_FLOOR_MS);
  const floor = cursor ? (cursor.floor > oldest ? cursor.floor : oldest) : windowStart;
  const below = cursor ? sql`(e.received_at, toString(e.event_id)) < (${p.instant(cursor.receivedAt)}, ${p.string(cursor.id)})` : undefined;
  const rows = await read(deps, site, now, new Date(floor.getTime() - STAMP_LOOKBACK_MS), and([sql`e.received_at >= ${p.instant(floor)}`, below]), LIVE_EVENTS_PAGE + 1);
  const page = rows.slice(0, LIVE_EVENTS_PAGE);
  const last = page.at(-1);
  const older = rows.length > LIVE_EVENTS_PAGE && last ? encodeLiveCursor({ floor, receivedAt: new Date(isoInstant(last.received_at)), id: last.id }) : null;
  return { ...base, events: page.map(toEvent), next, older };
}

function read(deps: AnalyticsDeps, site: SiteHandle, now: Date, stampedFrom: Date, where: Sql, limit: number): Promise<readonly Row[]> {
  return deps.clickhouse.run<Row>(
    tenantQuery(
      site,
      sql`SELECT toString(e.event_id) AS id, e.timestamp AS at, e.received_at AS received_at, toString(e.event) AS name,
       toString(e.source) AS source, e.distinct_id AS distinct_id,
       toString(transform(e.distinct_id_hash, ${PENDING_HASHES}, ${PENDING_PERSONS}, e.person_id)) AS person_id,
       toString(e.hostname) AS hostname, toString(e.url_path) AS path,
       toJSONString(e.properties) AS properties, toString(e.revenue) AS revenue, toString(e.currency) AS currency, e.order_id AS order_id
FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE e.timestamp >= ${p.instant(stampedFrom)} AND e.timestamp < ${p.instant(new Date(now.getTime() + CLOCK_SKEW_MS))}
  AND ${where}
ORDER BY e.received_at DESC, id DESC
LIMIT ${raw(String(limit))}`,
    ),
    { cacheSeconds: 0, executionSeconds: 3 },
  );
}

function toEvent(row: Row): LiveEvent {
  return {
    id: row.id,
    at: isoInstant(row.at),
    receivedAt: isoInstant(row.received_at),
    name: row.name,
    source: row.source,
    distinctId: row.distinct_id,
    anonymous: row.source === "browser" && ANONYMOUS_ID.test(row.distinct_id),
    personId: row.person_id,
    hostname: row.hostname || null,
    path: row.path || null,
    properties: JSON.parse(row.properties) as Record<string, unknown>,
    revenue: row.order_id ? { amount: row.revenue, currency: row.currency, orderId: row.order_id } : null,
  };
}
