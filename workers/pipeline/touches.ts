import type { ClickHouseHttp } from "../../clickhouse/http.js";
import type { TouchKind } from "../../clickhouse/tables.js";

/**
 * Each row's last non-Direct touch, stamped at ingest (AT-D4, AT-D10): the latest non-Direct
 * session entry of any of the person's devices at or before the row, of any age, the last by
 * (time, event id) as the oracle orders rows. The 90-day lookback is not applied here: a stamp stays
 * true as time passes, and a query applies the lookback from `touch_age_ms`.
 *
 * A stamp is only as current as the touches visible when the row was written. A merge makes it
 * stale (the merged persons are pending overrides), and so does a touch written after rows it
 * precedes: every non-Direct entry a batch writes becomes a `credit_pending` row (person, entry
 * time). Queries credit pending persons at query time until the squash restamps them.
 */
export interface TouchValues {
  readonly channel: string;
  readonly referrerDomain: string;
  readonly utmSource: string;
  readonly utmMedium: string;
  readonly utmCampaign: string;
  readonly utmContent: string;
  readonly utmTerm: string;
  readonly keyword: string;
  readonly landingPage: string;
  readonly country: string;
  readonly region: string;
  readonly city: string;
}

export interface Touch {
  /** ISO instant with milliseconds. */
  readonly ts: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly values: TouchValues;
}

/**
 * `same` when the touch is the row's own session and carries the row's own values, so no values
 * are stored; `other` with the values; `none` without a touch. The age is stored for both kinds.
 */
export type TouchStamp =
  | { readonly kind: Extract<TouchKind, "none"> }
  | { readonly kind: Extract<TouchKind, "same">; readonly ageMs: number }
  | { readonly kind: Extract<TouchKind, "other">; readonly ageMs: number; readonly values: TouchValues };

/** The batch's touches by site and person key, stored and the batch's own, each list sorted. */
export class TouchHistory {
  private readonly touches = new Map<string, Touch[]>();

  add(siteId: number, personKey: string, touch: Touch): void {
    const key = `${siteId}\u0000${personKey}`;
    const list = this.touches.get(key) ?? [];
    if (!list.some((known) => known.eventId === touch.eventId)) list.push(touch);
    this.touches.set(key, list);
  }

  /** The latest touch at or before `at`, ties by event id, as the oracle's `touchOf`. */
  touchAt(siteId: number, personKey: string, at: string): Touch | undefined {
    const time = Date.parse(at);
    let found: Touch | undefined;
    for (const touch of this.touches.get(`${siteId}\u0000${personKey}`) ?? []) {
      const ts = Date.parse(touch.ts);
      if (ts > time) continue;
      if (!found || ts > Date.parse(found.ts) || (ts === Date.parse(found.ts) && touch.eventId > found.eventId)) found = touch;
    }
    return found;
  }
}

/**
 * The stored touches of the batch's persons, from `device_touches` by its key prefix: per device,
 * the latest touch before the batch's earliest row and every touch from it on.
 */
export async function lookupTouches(
  ch: ClickHouseHttp,
  devicesByPerson: ReadonlyMap<number, ReadonlyMap<string, readonly string[]>>,
  earliest: string,
): Promise<TouchHistory> {
  const history = new TouchHistory();
  const devices = [...devicesByPerson].flatMap(([siteId, persons]) =>
    [...persons].flatMap(([personKey, ids]) => ids.map((id) => [siteId, id, personKey] as const)),
  );
  if (devices.length === 0) return history;
  const rows = await ch.select<TouchRow>(
    `WITH parseDateTime64BestEffort({earliest:String}, 3, 'UTC') AS since
     SELECT b.site_id AS site_id, b.person_key AS person_key, ${TOUCH_COLUMNS.map((column) => `t.${column} AS ${column}`).join(", ")}
     FROM batch_devices AS b
     INNER JOIN (
       SELECT * FROM (
         SELECT site_id, distinct_id_hash, ${TOUCH_SELECT} FROM device_touches FINAL
         WHERE (site_id, distinct_id_hash) IN (SELECT site_id, cityHash64(device) FROM batch_devices) AND timestamp >= since
       )
       UNION ALL
       SELECT * FROM (
         SELECT site_id, distinct_id_hash, ${TOUCH_SELECT} FROM device_touches FINAL
         WHERE (site_id, distinct_id_hash) IN (SELECT site_id, cityHash64(device) FROM batch_devices) AND timestamp < since
         ORDER BY timestamp DESC, event_id DESC
         LIMIT 1 BY site_id, distinct_id_hash
       )
     ) AS t ON t.site_id = b.site_id AND t.distinct_id_hash = cityHash64(b.device)`,
    new Map([["earliest", earliest]]),
    { tables: { batch_devices: { structure: "site_id UInt32, device String, person_key String", rows: devices.map((device) => [...device]) } } },
  );
  for (const row of rows) history.add(row.site_id, row.person_key, touchOf(row));
  return history;
}

const TOUCH_SELECT = `timestamp, formatDateTime(timestamp, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS ts, toString(event_id) AS event_id, toString(session_id) AS session_id,
  toString(channel) AS channel, toString(referrer_domain) AS referrer_domain, toString(utm_source) AS utm_source, toString(utm_medium) AS utm_medium,
  toString(utm_campaign) AS utm_campaign, toString(utm_content) AS utm_content, utm_term, keyword, toString(landing_page) AS landing_page,
  toString(country) AS country, toString(region) AS region, toString(city) AS city`;
const TOUCH_COLUMNS = ["ts", "event_id", "session_id", "channel", "referrer_domain", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "keyword", "landing_page", "country", "region", "city"];

interface TouchRow {
  readonly site_id: number;
  readonly person_key: string;
  readonly ts: string;
  readonly event_id: string;
  readonly session_id: string;
  readonly channel: string;
  readonly referrer_domain: string;
  readonly utm_source: string;
  readonly utm_medium: string;
  readonly utm_campaign: string;
  readonly utm_content: string;
  readonly utm_term: string;
  readonly keyword: string;
  readonly landing_page: string;
  readonly country: string;
  readonly region: string;
  readonly city: string;
}

function touchOf(row: TouchRow): Touch {
  return {
    ts: row.ts.replace(/(\.\d{3})\d*Z$/, "$1Z"),
    eventId: row.event_id,
    sessionId: row.session_id,
    values: {
      channel: row.channel,
      referrerDomain: row.referrer_domain,
      utmSource: row.utm_source,
      utmMedium: row.utm_medium,
      utmCampaign: row.utm_campaign,
      utmContent: row.utm_content,
      utmTerm: row.utm_term,
      keyword: row.keyword,
      landingPage: row.landing_page,
      country: row.country,
      region: row.region,
      city: row.city,
    },
  };
}

/** Pure: the stamp of one row, given its person's touch at or before it. */
export function stampOf(row: { readonly ts: string; readonly sessionId: string; readonly own: TouchValues }, touch: Touch | undefined): TouchStamp {
  if (!touch) return { kind: "none" };
  const ageMs = Date.parse(row.ts) - Date.parse(touch.ts);
  if (touch.sessionId === row.sessionId && sameValues(touch.values, row.own)) return { kind: "same", ageMs };
  return { kind: "other", ageMs, values: touch.values };
}

function sameValues(a: TouchValues, b: TouchValues): boolean {
  return (Object.keys(a) as (keyof TouchValues)[]).every((key) => a[key] === b[key]);
}
