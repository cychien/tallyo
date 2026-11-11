import type { SiteHandle } from "../tenancy/index.js";
import { p, raw, SITE_PARAM, sql, tenantQuery } from "./compile/sql.js";
import { isoInstant } from "./discover.js";
import type { AnalyticsDeps } from "./engine.js";

/**
 * The events a site recorded in the last few minutes, newest first, for checking an install: did
 * this event arrive, and under which distinct id. A poll passes back the previous answer's `next`
 * and gets only rows written since, so an open page costs a read of the newest parts and nothing
 * when the site is quiet. Rows are keyed by `inserted_at`, when ClickHouse wrote them, so an event
 * whose insert lands late (a retried batch) still shows up; `next` overlaps the previous read and
 * the caller drops ids it already holds.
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
  readonly hostname: string | null;
  readonly path: string | null;
  readonly properties: Readonly<Record<string, unknown>>;
  readonly revenue: { readonly amount: string; readonly currency: string; readonly orderId: string } | null;
}

export interface LiveEvents {
  readonly events: readonly LiveEvent[];
  /** Pass as `since` on the next poll. */
  readonly next: string;
  readonly windowMinutes: number;
  /** The server's clock when it read, so a caller ages events out of the window by it, not by its own clock. */
  readonly asOf: string;
}

export const LIVE_EVENTS_WINDOW_MINUTES = 5;
export const LIVE_EVENTS_LIMIT = 100;
const MINUTE_MS = 60_000;
/** Covers inserts still landing during the previous read and the app's clock against ClickHouse's. */
const OVERLAP_MS = 15_000;
/**
 * Bounds the sender's timestamp so ClickHouse skips every part without recent events; an event
 * stamped longer than this before it was written (a resend parked for an hour) is not shown.
 */
const STAMP_LOOKBACK_MS = 30 * MINUTE_MS;
const CLOCK_SKEW_MS = 2 * MINUTE_MS;
const ANONYMOUS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Row {
  readonly id: string;
  readonly at: string;
  readonly received_at: string;
  readonly name: string;
  readonly source: "browser" | "server";
  readonly distinct_id: string;
  readonly hostname: string;
  readonly path: string;
  readonly properties: string;
  readonly revenue: string;
  readonly currency: string;
  readonly order_id: string;
}

export async function liveEvents(deps: AnalyticsDeps, site: SiteHandle, since?: Date): Promise<LiveEvents> {
  const now = deps.now();
  const floor = new Date(now.getTime() - LIVE_EVENTS_WINDOW_MINUTES * MINUTE_MS);
  const from = since && since > floor ? since : floor;
  const rows = await deps.clickhouse.run<Row>(
    tenantQuery(
      site,
      sql`SELECT toString(e.event_id) AS id, e.timestamp AS at, e.received_at AS received_at, toString(e.event) AS name,
       toString(e.source) AS source, e.distinct_id AS distinct_id, toString(e.hostname) AS hostname, toString(e.url_path) AS path,
       toJSONString(e.properties) AS properties, toString(e.revenue) AS revenue, toString(e.currency) AS currency, e.order_id AS order_id
FROM site_events(site_id = ${SITE_PARAM}) AS e
WHERE e.timestamp >= ${p.instant(new Date(now.getTime() - STAMP_LOOKBACK_MS))} AND e.timestamp < ${p.instant(new Date(now.getTime() + CLOCK_SKEW_MS))}
  AND e.inserted_at >= ${p.instant(from)}
ORDER BY e.received_at DESC, e.event_id DESC
LIMIT ${raw(String(LIVE_EVENTS_LIMIT))}`,
    ),
    { cacheSeconds: 0, executionSeconds: 3 },
  );
  return {
    events: rows.map(toEvent),
    next: new Date(Math.max(now.getTime() - OVERLAP_MS, floor.getTime())).toISOString(),
    windowMinutes: LIVE_EVENTS_WINDOW_MINUTES,
    asOf: now.toISOString(),
  };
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
    hostname: row.hostname || null,
    path: row.path || null,
    properties: JSON.parse(row.properties) as Record<string, unknown>,
    revenue: row.order_id ? { amount: row.revenue, currency: row.currency, orderId: row.order_id } : null,
  };
}
