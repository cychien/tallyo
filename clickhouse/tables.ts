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

type TsOf<T extends ChType> = T extends "UInt8" | "UInt16" | "UInt32"
  ? number
  : T extends "UInt64"
    ? string
    : T extends "JSON"
      ? Readonly<Record<string, string | number | boolean>>
      : T extends "Enum8('browser' = 1, 'server' = 2)"
        ? "browser" | "server"
        : string;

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
  country: { type: "LowCardinality(String)", write: "input" },
  region: { type: "LowCardinality(String)", write: "input" },
  city: { type: "LowCardinality(String)", write: "input" },
  revenue: { type: "Decimal(18, 4)", write: "input" },
  currency: { type: "LowCardinality(String)", write: "input" },
  order_id: { type: "String", write: "input" },
  properties: { type: "JSON", write: "input" },
  inserted_at: { type: "DateTime", write: "derived" },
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
} as const satisfies Record<string, Column>;

export const FX_RATES = {
  day: { type: "Date", write: "input" },
  currency: { type: "LowCardinality(String)", write: "input" },
  per_usd: { type: "Decimal(18, 8)", write: "input" },
} as const satisfies Record<string, Column>;

export type EventInsertRow = Writable<typeof EVENTS>;
export type PersonOverrideInsertRow = Writable<typeof PERSON_OVERRIDES>;
export type SitePolicyInsertRow = Writable<typeof SITE_POLICIES>;
export type FxRateInsertRow = Writable<typeof FX_RATES>;

/** A column a report query may read. Ephemeral inputs are not stored, so they are not here. */
export type EventColumn = keyof Stored<typeof EVENTS>;

/** Reserved event names. Custom events may not start with `$`. */
export const PAGEVIEW = "$pageview";
