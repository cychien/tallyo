import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { DEMO_CH_ID } from "../../demo/identity.js";
import { DEMO_EDGE_CONFIG, demoRequests, MAX_VISIT_MS } from "../../demo/traffic.js";
import { fromBrowser, type IngestEnvelope } from "../../ingest/index.js";
import { writeEnvelopes } from "./consumer.js";

/** How far back the demo's history reaches once filled in. */
export const DEMO_HISTORY_DAYS = 400;
/** Each run fills at most a week of history, newest first, so the first fill spreads over a couple of days of hourly runs instead of loading ClickHouse at once. */
const BACKFILL_SPAN_MS = 7 * 86_400_000;
const BATCH = 400;
/** The newest events are read from this far back: an indexed slice, not the site's whole history. */
const RECENT_MS = 2 * 86_400_000;

export interface DemoRun {
  readonly written: number;
}

/**
 * The demo store's traffic (demo/traffic.ts), written as the queue consumer writes real events. Runs
 * every hour once the app has published the demo site: a demo need not be fresher. Forward, it writes
 * what happened since the newest stored event, a visit's length of overlap included; backward, it fills
 * a week more of history until `DEMO_HISTORY_DAYS` is covered. Generation is deterministic and writes skip stored event ids, so a
 * run that repeats or dies halfway loses and duplicates nothing.
 */
export async function runDemoTraffic(ch: ClickHouseHttp, now: Date): Promise<DemoRun> {
  const [published] = await ch.select<{ n: string }>("SELECT count() AS n FROM site_policies WHERE site_id = {site:UInt32}", new Map([["site", String(DEMO_CH_ID)]]));
  if (Number(published?.n ?? 0) === 0) return { written: 0 };
  const [extent] = await ch.select<{ first: string | null; last: string | null }>(
    `SELECT
       (SELECT toUnixTimestamp64Milli(min(first_event_at)) FROM site_extents WHERE site_id = {site:UInt32} HAVING count() > 0) AS first,
       (SELECT toUnixTimestamp64Milli(max(timestamp)) FROM events_v2 WHERE site_id = {site:UInt32} AND timestamp >= {recent:DateTime64(3, 'UTC')} HAVING count() > 0) AS last`,
    new Map([
      ["site", String(DEMO_CH_ID)],
      ["recent", new Date(now.getTime() - RECENT_MS).toISOString().replace("T", " ").replace("Z", "")],
    ]),
  );
  const end = now.getTime();
  const horizon = end - DEMO_HISTORY_DAYS * 86_400_000;
  const first = extent?.first ? Number(extent.first) : undefined;
  const last = extent?.last ? Number(extent.last) : first !== undefined ? await newest(ch) : undefined;

  let written = 0;
  const forwardFrom = Math.max(last !== undefined ? last - MAX_VISIT_MS : end - RECENT_MS, end - BACKFILL_SPAN_MS, horizon);
  written += await write(ch, demoRequests(new Date(forwardFrom), new Date(end)), "oldest-first");

  const earliest = first ?? forwardFrom;
  if (earliest > horizon) {
    const from = Math.max(earliest - BACKFILL_SPAN_MS, horizon);
    written += await write(ch, demoRequests(new Date(from), new Date(earliest)), "newest-first");
  }
  return { written };
}

/**
 * Batches in time order toward the side already stored, so a run that fails partway leaves stored
 * events contiguous and the next run's bounds still find the gap.
 */
async function write(ch: ClickHouseHttp, requests: ReturnType<typeof demoRequests>, order: "oldest-first" | "newest-first"): Promise<number> {
  const envelopes: IngestEnvelope[] = await Promise.all(requests.map((request) => fromBrowser(request.payload, DEMO_EDGE_CONFIG, request.receivedAt, request.geo, request.userAgent)));
  envelopes.sort((a, b) => (order === "oldest-first" ? 1 : -1) * a.receivedAt.localeCompare(b.receivedAt));
  let written = 0;
  for (let start = 0; start < envelopes.length; start += BATCH) {
    const result = await writeEnvelopes(ch, envelopes.slice(start, start + BATCH), { target: "events_v2", writer: "demo" });
    written += result.events;
  }
  return written;
}

/** The newest stored event when none is recent: only after the job has not run for days. */
async function newest(ch: ClickHouseHttp): Promise<number | undefined> {
  const [row] = await ch.select<{ last: string }>("SELECT toUnixTimestamp64Milli(max(timestamp)) AS last FROM events_v2 WHERE site_id = {site:UInt32} HAVING count() > 0", new Map([["site", String(DEMO_CH_ID)]]));
  return row ? Number(row.last) : undefined;
}
