import type { EventColumn } from "../clickhouse/tables.js";
import { BROWSER_NAMES, CHANNELS, DEVICE_CLASSES, OS_NAMES } from "../ingest/index.js";

/**
 * Every dimension and metric a report, filter or funnel can name, as data. The input schemas,
 * the compiler, `describeQueryModel` and the reference oracle all read this one list, so adding
 * a dimension is adding one entry here (plus its column, if new).
 *
 * A dimension's level says where its value lives on an events row, which decides what a filter
 * selects (D41):
 * - `session`: stamped on every event of a session (channel, referrer, utm, keyword, landing page by
 *   the script; browser, OS and device by the collector), so a filter is an exact row predicate.
 * - `event`: can differ between the events of one session (page, event name, hostname, custom
 *   properties, and geo, which the edge stamps per request). A filter keeps the sessions that
 *   contain a matching event.
 *
 * Attribution does not depend on the level. A conversion is credited to the row the model picks,
 * read in the dimension's column: the conversion event itself (`converting_session`: for a
 * session dimension that is the session's value by construction), the person's latest non-Direct
 * session-entry row within the lookback before it (`last_non_direct`), or the person's first
 * session-entry row ever (`first_touch`, from the first_touch table, so only dimensions with a
 * `firstTouch` field support it). This is what makes geo exact: an entry row carries the geo the
 * session started with, even if a later event of the session moved.
 */
export type DimensionLevel = "session" | "event";

/** Field of the first-touch tuple (clickhouse/migrations/0002_identity.sql). */
export type FirstTouchField =
  | "channel"
  | "referrer_domain"
  | "utm_source"
  | "utm_medium"
  | "utm_campaign"
  | "utm_content"
  | "utm_term"
  | "keyword"
  | "landing_page"
  | "link"
  | "browser"
  | "os"
  | "device"
  | "country"
  | "region"
  | "city";

interface SessionDimension {
  readonly level: "session";
  readonly column: EventColumn;
  readonly firstTouch: FirstTouchField;
  /** Closed value set, offered to the UI and to agents as suggestions. */
  readonly values?: readonly string[];
  /**
   * A value of the session's tracking link rather than the column itself: its owner, or its tags (a
   * visit counts under each tag of its link). Read from the app's links at query time, so a link's
   * whole history follows a change of owner or tags; filters become link filters when resolved.
   */
  readonly ofLink?: "owner" | "tags";
}
interface EventDimension {
  readonly level: "event";
  readonly column: EventColumn;
  /** Present when the first-touch tuple records it (geo); absent dimensions reject `first_touch`. */
  readonly firstTouch?: FirstTouchField;
  /** Only events of this name carry the value (a page is a pageview's path). */
  readonly onlyEvent?: string;
}
/** A column of the events with the first-touch field that records it. */
export interface DimensionPart {
  readonly column: EventColumn;
  readonly firstTouch: FirstTouchField;
}
/**
 * A session dimension whose value joins two session columns: `<qualifier> · <label>`, or the label
 * alone when the qualifier is empty. Filters match the joined value, so a client splits a value on
 * its last QUALIFIER_SEPARATOR.
 */
interface QualifiedDimension {
  readonly level: "session";
  readonly qualifier: DimensionPart;
  readonly label: DimensionPart;
}
export type DimensionSpec = SessionDimension | EventDimension | QualifiedDimension;

export const QUALIFIER_SEPARATOR = " · ";

export const DIMENSIONS = {
  channel: { level: "session", column: "session_entry_channel", firstTouch: "channel", values: CHANNELS },
  referrer: { level: "session", column: "session_entry_referrer_domain", firstTouch: "referrer_domain" },
  source: {
    level: "session",
    qualifier: { column: "session_entry_referrer_domain", firstTouch: "referrer_domain" },
    label: { column: "session_entry_channel", firstTouch: "channel" },
  },
  utm_source: { level: "session", column: "session_entry_utm_source", firstTouch: "utm_source" },
  utm_medium: { level: "session", column: "session_entry_utm_medium", firstTouch: "utm_medium" },
  campaign: { level: "session", column: "session_entry_utm_campaign", firstTouch: "utm_campaign" },
  utm_content: { level: "session", column: "session_entry_utm_content", firstTouch: "utm_content" },
  utm_term: { level: "session", column: "session_entry_utm_term", firstTouch: "utm_term" },
  search_keyword: { level: "session", column: "session_entry_keyword", firstTouch: "keyword" },
  landing_page: { level: "session", column: "session_landing_page", firstTouch: "landing_page" },
  link: { level: "session", column: "session_entry_link", firstTouch: "link" },
  link_owner: { level: "session", column: "session_entry_link", firstTouch: "link", ofLink: "owner" },
  link_tag: { level: "session", column: "session_entry_link", firstTouch: "link", ofLink: "tags" },
  browser: { level: "session", column: "session_browser", firstTouch: "browser", values: BROWSER_NAMES },
  os: { level: "session", column: "session_os", firstTouch: "os", values: OS_NAMES },
  device: { level: "session", column: "session_device", firstTouch: "device", values: DEVICE_CLASSES },
  country: { level: "event", column: "country", firstTouch: "country" },
  region: { level: "event", column: "region", firstTouch: "region" },
  city: { level: "event", column: "city", firstTouch: "city" },
  page: { level: "event", column: "url_path", onlyEvent: "$pageview" },
  event: { level: "event", column: "event" },
  hostname: { level: "event", column: "hostname" },
} as const satisfies Record<string, DimensionSpec>;

export type DimensionName = keyof typeof DIMENSIONS;
export const DIMENSION_NAMES = Object.keys(DIMENSIONS) as [DimensionName, ...DimensionName[]];

/** The tracking-link dimensions: a link's id, its owner's id, its tags. */
export const LINK_DIMENSIONS = ["link", "link_owner", "link_tag"] as const satisfies readonly DimensionName[];
export type LinkDimensionName = (typeof LINK_DIMENSIONS)[number];

export function isLinkDimension(name: string): name is LinkDimensionName {
  return (LINK_DIMENSIONS as readonly string[]).includes(name);
}

/** What the collector reads from a visit's user agent. Not in the visit rollups: their reports read rows, like the link's. */
export const CLIENT_DIMENSIONS = ["browser", "os", "device"] as const satisfies readonly DimensionName[];
export type ClientDimensionName = (typeof CLIENT_DIMENSIONS)[number];

/** The dimensions stored in one column that have visit rollup slices; the link and client dimensions are read from rows only. */
export type ColumnDimensionName = Exclude<
  { [K in DimensionName]: (typeof DIMENSIONS)[K] extends { readonly column: EventColumn } ? K : never }[DimensionName],
  LinkDimensionName | ClientDimensionName
>;

/** The columns a dimension's value is read from, a qualified dimension's qualifier first, each with its first-touch field when recorded. */
export function dimensionParts(spec: DimensionSpec): readonly { readonly column: EventColumn; readonly firstTouch?: FirstTouchField | undefined }[] {
  return "qualifier" in spec ? [spec.qualifier, spec.label] : [spec];
}

export function supportsFirstTouch(spec: DimensionSpec): boolean {
  return dimensionParts(spec).every((part) => part.firstTouch !== undefined);
}

/**
 * D14, D49. `last_non_direct` is the default: the person's latest non-Direct session that started
 * at or before the conversion and no more than the lookback before it, else the converting
 * session. `first_touch`: the person's first session ever, across merged devices.
 * `converting_session`: the session the conversion happened in.
 */
export const ATTRIBUTION_MODELS = ["last_non_direct", "first_touch", "converting_session"] as const;
export type AttributionModel = (typeof ATTRIBUTION_MODELS)[number];
export const DEFAULT_ATTRIBUTION: AttributionModel = "last_non_direct";

/**
 * D49: fixed, measured per conversion (a touch counts when `conversion - 90 d <= touch <=
 * conversion`), never from the range start. Owners cannot change it (backlog, D55).
 */
export const LAST_NON_DIRECT_LOOKBACK_DAYS = 90;

/** D54: a funnel's default conversion window; each funnel may set its own, up to the max. */
export const DEFAULT_FUNNEL_WINDOW_DAYS = 30;
export const MAX_FUNNEL_WINDOW_DAYS = 90;

/**
 * `attributed`: the metric counts conversions or orders, so a breakdown credits it through the
 * attribution model. Unattributed metrics count visits: a person or session is under every value
 * they had in the range (under first touch, under their first-touch value only), and `events` counts
 * the events carrying the value, as `pageviews` counts the pageviews.
 * `bounce_rate` is the bounced share of those sessions: a session bounces when the range holds no
 * event of it besides its entry, so a visit that paid through the server API never bounces.
 * Rates are `null` when the denominator is zero (A7).
 */
export const METRICS = {
  visitors: { attributed: false, rate: false },
  sessions: { attributed: false, rate: false },
  pageviews: { attributed: false, rate: false },
  events: { attributed: false, rate: false },
  bounce_rate: { attributed: false, rate: true },
  orders: { attributed: true, rate: false },
  revenue: { attributed: true, rate: false },
  paying_visitors: { attributed: true, rate: false },
  revenue_rate: { attributed: true, rate: true },
  revenue_per_visitor: { attributed: true, rate: true },
} as const satisfies Record<string, { readonly attributed: boolean; readonly rate: boolean }>;

export type MetricName = keyof typeof METRICS;
export const METRIC_NAMES = Object.keys(METRICS) as [MetricName, ...MetricName[]];

/** Goal metrics (D10): unique visitors who completed the goal, and that over visitors. */
export const GOAL_MEASURES = ["conversions", "rate"] as const;
export type GoalMeasure = (typeof GOAL_MEASURES)[number];

export const OPERATORS = ["is", "is_not", "contains", "regex"] as const;
export type Operator = (typeof OPERATORS)[number];

export type RollupDimension = ColumnDimensionName | "total";

export interface RollupSlice {
  readonly daily: boolean;
  readonly paired: boolean;
  readonly fine: "session_hours" | "events";
}

export const ROLLUP_DIMENSIONS: Readonly<Record<RollupDimension, RollupSlice>> = {
  total: { paired: false, daily: true, fine: "session_hours" },
  channel: { paired: true, daily: true, fine: "session_hours" },
  referrer: { paired: false, daily: false, fine: "session_hours" },
  utm_source: { paired: true, daily: false, fine: "session_hours" },
  utm_medium: { paired: true, daily: false, fine: "session_hours" },
  campaign: { paired: true, daily: false, fine: "session_hours" },
  utm_content: { paired: true, daily: false, fine: "session_hours" },
  utm_term: { paired: false, daily: false, fine: "session_hours" },
  search_keyword: { paired: false, daily: false, fine: "session_hours" },
  landing_page: { paired: false, daily: false, fine: "session_hours" },
  country: { paired: true, daily: true, fine: "session_hours" },
  region: { paired: false, daily: false, fine: "session_hours" },
  city: { paired: false, daily: false, fine: "session_hours" },
  page: { paired: false, daily: false, fine: "events" },
  event: { paired: true, daily: false, fine: "events" },
  hostname: { paired: true, daily: false, fine: "events" },
};

/**
 * The visit rollup slice of sessions with an event besides their entry, in day and month rows
 * (0020_bounce.sql). It is no dimension: a report's bounced sessions are its sessions minus these.
 */
export const CONTINUED_SLICE = "continued";

export const ROLLUP_PAIRS = ["channel", "country"] as const satisfies readonly DimensionName[];
export type PairFilterDimension = (typeof ROLLUP_PAIRS)[number];

export const WIDE_DIMENSIONS: readonly DimensionName[] = ["page", "city"];

export const ROWS_MAX_DAYS = 90;
