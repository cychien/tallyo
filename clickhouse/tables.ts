/**
 * The current shape of the ClickHouse tables Tallyo writes, as data. Row types for inserts and
 * the column names the query compiler may reference are derived from here, so a typo is a
 * compile error. The SQL in `migrations/` is the history that produced this shape; a spec
 * applies every migration to a real server and fails when `system.columns` disagrees.
 */

type ChType =
  | "UInt8"
  | "UInt16"
  | "UInt32"
  | "UInt64"
  | "UUID"
  | "String"
  | "LowCardinality(String)"
  | "DateTime"
  | "DateTime('UTC')"
  | "DateTime64(3, 'UTC')"
  | "Date"
  | "Decimal(18, 4)"
  | "Decimal(18, 8)"
  | "Enum8('browser' = 1, 'server' = 2)"
  | "Enum8('none' = 0, 'same' = 1, 'other' = 2)"
  | "Enum8('visitor' = 1, 'session' = 2)"
  | "Int32"
  | "Array(UInt32)"
  | "Array(String)"
  | "JSON";

/**
 * `input`: the writer sends it. `ephemeral`: the writer sends it, ClickHouse uses it in a DEFAULT
 * and does not store it. `derived`: ClickHouse computes it (MATERIALIZED or DEFAULT); a writer
 * never sends it.
 */
type Write = "input" | "ephemeral" | "derived";

interface Column {
  readonly type: ChType;
  readonly write: Write;
}

type TsOf<T extends ChType> = T extends "UInt8" | "UInt16" | "UInt32" | "Int32"
  ? number
  : T extends "Array(UInt32)"
    ? readonly number[]
    : T extends "Array(String)"
      ? readonly string[]
      : T extends "Enum8('none' = 0, 'same' = 1, 'other' = 2)"
        ? TouchKind
        : T extends "Enum8('visitor' = 1, 'session' = 2)"
          ? "visitor" | "session"
  : T extends "UInt64"
    ? string
    : T extends "JSON"
      ? Readonly<Record<string, string | number | boolean>>
      : T extends "Enum8('browser' = 1, 'server' = 2)"
        ? "browser" | "server"
        : string;

export type TouchKind = "none" | "same" | "other";

type Writable<T extends Record<string, Column>> = {
  readonly [K in keyof T as T[K]["write"] extends "derived" ? never : K]: TsOf<T[K]["type"]>;
};

type Stored<T extends Record<string, Column>> = {
  readonly [K in keyof T as T[K]["write"] extends "ephemeral" ? never : K]: T[K];
};

export const EVENTS = {
  event_id: { type: "UUID", write: "input" },
  site_id: { type: "UInt32", write: "input" },
  timestamp: { type: "DateTime64(3, 'UTC')", write: "input" },
  received_at: { type: "DateTime64(3, 'UTC')", write: "input" },
  source: { type: "Enum8('browser' = 1, 'server' = 2)", write: "input" },
  event: { type: "LowCardinality(String)", write: "input" },
  distinct_id: { type: "String", write: "input" },
  distinct_id_hash: { type: "UInt64", write: "derived" },
  person_key: { type: "String", write: "ephemeral" },
  person_id: { type: "UInt64", write: "derived" },
  session_id: { type: "UUID", write: "input" },
  is_session_entry: { type: "UInt8", write: "input" },
  hostname: { type: "LowCardinality(String)", write: "input" },
  url_path: { type: "LowCardinality(String)", write: "input" },
  session_entry_channel: { type: "LowCardinality(String)", write: "input" },
  session_entry_referrer_domain: { type: "LowCardinality(String)", write: "input" },
  session_entry_utm_source: { type: "LowCardinality(String)", write: "input" },
  session_entry_utm_medium: { type: "LowCardinality(String)", write: "input" },
  session_entry_utm_campaign: { type: "LowCardinality(String)", write: "input" },
  session_entry_utm_content: { type: "LowCardinality(String)", write: "input" },
  session_entry_utm_term: { type: "String", write: "input" },
  session_entry_keyword: { type: "String", write: "input" },
  session_landing_page: { type: "LowCardinality(String)", write: "input" },
  session_entry_link: { type: "LowCardinality(String)", write: "input" },
  session_browser: { type: "LowCardinality(String)", write: "input" },
  session_os: { type: "LowCardinality(String)", write: "input" },
  session_device: { type: "LowCardinality(String)", write: "input" },
  country: { type: "LowCardinality(String)", write: "input" },
  region: { type: "LowCardinality(String)", write: "input" },
  city: { type: "LowCardinality(String)", write: "input" },
  revenue: { type: "Decimal(18, 4)", write: "input" },
  currency: { type: "LowCardinality(String)", write: "input" },
  order_id: { type: "String", write: "input" },
  properties: { type: "JSON", write: "input" },
  inserted_at: { type: "DateTime", write: "derived" },
} as const satisfies Record<string, Column>;

export const EVENTS_V2 = {
  event_id: EVENTS.event_id,
  site_id: EVENTS.site_id,
  timestamp: EVENTS.timestamp,
  received_at: EVENTS.received_at,
  source: EVENTS.source,
  event: EVENTS.event,
  distinct_id: EVENTS.distinct_id,
  distinct_id_hash: EVENTS.distinct_id_hash,
  person_key: EVENTS.person_key,
  person_id: EVENTS.person_id,
  visitor_no: { type: "UInt32", write: "input" },
  session_id: EVENTS.session_id,
  session_no: { type: "UInt32", write: "input" },
  is_session_entry: EVENTS.is_session_entry,
  hostname: EVENTS.hostname,
  url_path: EVENTS.url_path,
  session_entry_channel: EVENTS.session_entry_channel,
  session_entry_referrer_domain: EVENTS.session_entry_referrer_domain,
  session_entry_utm_source: EVENTS.session_entry_utm_source,
  session_entry_utm_medium: EVENTS.session_entry_utm_medium,
  session_entry_utm_campaign: EVENTS.session_entry_utm_campaign,
  session_entry_utm_content: EVENTS.session_entry_utm_content,
  session_entry_utm_term: EVENTS.session_entry_utm_term,
  session_entry_keyword: EVENTS.session_entry_keyword,
  session_landing_page: EVENTS.session_landing_page,
  session_entry_link: EVENTS.session_entry_link,
  session_browser: EVENTS.session_browser,
  session_os: EVENTS.session_os,
  session_device: EVENTS.session_device,
  country: EVENTS.country,
  region: EVENTS.region,
  city: EVENTS.city,
  revenue: EVENTS.revenue,
  currency: EVENTS.currency,
  order_id: EVENTS.order_id,
  properties: EVENTS.properties,
  touch_kind: { type: "Enum8('none' = 0, 'same' = 1, 'other' = 2)", write: "input" },
  touch_age_ms: { type: "UInt64", write: "input" },
  touch_channel: { type: "LowCardinality(String)", write: "input" },
  touch_referrer_domain: { type: "LowCardinality(String)", write: "input" },
  touch_utm_source: { type: "LowCardinality(String)", write: "input" },
  touch_utm_medium: { type: "LowCardinality(String)", write: "input" },
  touch_utm_campaign: { type: "LowCardinality(String)", write: "input" },
  touch_utm_content: { type: "LowCardinality(String)", write: "input" },
  touch_utm_term: { type: "String", write: "input" },
  touch_keyword: { type: "String", write: "input" },
  touch_landing_page: { type: "LowCardinality(String)", write: "input" },
  touch_country: { type: "LowCardinality(String)", write: "input" },
  touch_region: { type: "LowCardinality(String)", write: "input" },
  touch_city: { type: "LowCardinality(String)", write: "input" },
  geo_mixed: { type: "UInt8", write: "input" },
  local_day: { type: "Date", write: "derived" },
  tz_gen: { type: "UInt32", write: "derived" },
  backfilled: { type: "UInt8", write: "derived" },
  inserted_at: EVENTS.inserted_at,
} as const satisfies Record<string, Column>;

export const SITE_CALENDARS = {
  site_id: { type: "UInt32", write: "input" },
  gen: { type: "UInt32", write: "input" },
  timezone: { type: "LowCardinality(String)", write: "input" },
  valid_from: { type: "DateTime('UTC')", write: "input" },
  valid_to: { type: "DateTime('UTC')", write: "input" },
  offset_s: { type: "Int32", write: "input" },
  published_at: { type: "DateTime64(3, 'UTC')", write: "input" },
} as const satisfies Record<string, Column>;

export const PERSON_OVERRIDES = {
  site_id: { type: "UInt32", write: "input" },
  distinct_id: { type: "String", write: "input" },
  distinct_id_hash: { type: "UInt64", write: "derived" },
  person_key: { type: "String", write: "input" },
  person_id: { type: "UInt64", write: "derived" },
  version: { type: "UInt64", write: "input" },
  created_at: { type: "DateTime64(3, 'UTC')", write: "derived" },
} as const satisfies Record<string, Column>;

/** Written by the Tallyo app only: the data plane's view of each site's policy. */
export const SITE_POLICIES = {
  site_id: { type: "UInt32", write: "input" },
  org_id: { type: "String", write: "input" },
  retention_days: { type: "UInt16", write: "input" },
  period_start: { type: "DateTime('UTC')", write: "input" },
  version: { type: "UInt64", write: "input" },
  timezone: { type: "String", write: "input" },
} as const satisfies Record<string, Column>;

/** Written by the pipeline only: one row per counted click on a tracking link. */
export const LINK_CLICKS = {
  site_id: { type: "UInt32", write: "input" },
  link_id: { type: "LowCardinality(String)", write: "input" },
  timestamp: { type: "DateTime64(3, 'UTC')", write: "input" },
  inserted_at: { type: "DateTime", write: "derived" },
} as const satisfies Record<string, Column>;

/** Written by the pipeline only: the newest title seen on each page of a site. */
export const PAGE_TITLES = {
  site_id: { type: "UInt32", write: "input" },
  url_path: { type: "String", write: "input" },
  title: { type: "String", write: "input" },
  seen_at: { type: "DateTime64(3, 'UTC')", write: "input" },
} as const satisfies Record<string, Column>;

export const FX_RATES = {
  day: { type: "Date", write: "input" },
  currency: { type: "LowCardinality(String)", write: "input" },
  per_usd: { type: "Decimal(18, 8)", write: "input" },
} as const satisfies Record<string, Column>;

export type EventInsertRow = Writable<typeof EVENTS>;
export type EventV2InsertRow = Writable<typeof EVENTS_V2>;
export type SiteCalendarInsertRow = Writable<typeof SITE_CALENDARS>;
export type PersonOverrideInsertRow = Writable<typeof PERSON_OVERRIDES>;
export type SitePolicyInsertRow = Writable<typeof SITE_POLICIES>;
export type FxRateInsertRow = Writable<typeof FX_RATES>;
export type LinkClickInsertRow = Writable<typeof LINK_CLICKS>;
export type PageTitleInsertRow = Writable<typeof PAGE_TITLES>;

/** A column a report query may read. Ephemeral inputs are not stored, so they are not here. */
export type EventColumn = keyof Stored<typeof EVENTS>;

/** Reserved event names. Custom events may not start with `$`. */
export const PAGEVIEW = "$pageview";
