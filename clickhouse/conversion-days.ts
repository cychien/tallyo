/**
 * The conversion rows of local days as credit_rollups rows (migration 0017), one implementation for
 * the builder (workers/pipeline/conversions.ts), which stores them, and for reports over days the
 * builder has not covered, which compute them on the fly; so a covered day and an uncovered one
 * always agree.
 *
 * Per order, a day counts the order's first row in that day: in `_new` when it is the order's first
 * stored row, else in `_cont` keyed by the local day of the order's previous stored row. A window
 * starting on day S then counts `_new` plus the `_cont` entries keyed before S.
 */
export type CreditModel = "any" | "last_non_direct" | "converting_session";

/** The dimensions a conversion is credited to: the session-level values and geo, as events_v2 columns and touch columns. */
export const CREDITED_COLUMNS = {
  channel: ["session_entry_channel", "touch_channel"],
  referrer: ["session_entry_referrer_domain", "touch_referrer_domain"],
  utm_source: ["session_entry_utm_source", "touch_utm_source"],
  utm_medium: ["session_entry_utm_medium", "touch_utm_medium"],
  campaign: ["session_entry_utm_campaign", "touch_utm_campaign"],
  utm_content: ["session_entry_utm_content", "touch_utm_content"],
  utm_term: ["session_entry_utm_term", "touch_utm_term"],
  search_keyword: ["session_entry_keyword", "touch_keyword"],
  landing_page: ["session_landing_page", "touch_landing_page"],
  country: ["country", "touch_country"],
  region: ["region", "touch_region"],
  city: ["city", "touch_city"],
} as const;

export type CreditedDimension = keyof typeof CREDITED_COLUMNS;

/** D49's lookback, fixed (analytics/catalog.ts LAST_NON_DIRECT_LOOKBACK_DAYS, pinned by a spec). */
export const LOOKBACK_MS = 90 * 86_400_000;

export interface ConversionDaysOptions {
  /** The events_v2 rows to read: a table or view expression, and the instants they cover. */
  readonly events: string;
  readonly orderIndex: string;
  readonly site: string;
  readonly start: string;
  readonly end: string;
  /** A predicate on `day`, the row's local day under the calendar in force. */
  readonly days: string;
  readonly slices: readonly { readonly model: CreditModel; readonly dim: CreditedDimension | "total" }[];
  readonly gen: string;
  readonly version: string;
}

const HAS_TOUCH = `(touch_kind != 'none' AND touch_age_ms <= ${LOOKBACK_MS})`;
const LOCAL_DAY = (time: string, site: string) =>
  `toDate(toDateTime(${time}, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64(${site}), toDateTime(${time}, 'UTC'), toInt32(0))), 'UTC')`;

function creditedValue(model: CreditModel, dim: CreditedDimension | "total"): string {
  if (dim === "total") return "''";
  const [own, touch] = CREDITED_COLUMNS[dim];
  if (model === "last_non_direct") return `if(touch_kind = 'other' AND touch_age_ms <= ${LOOKBACK_MS}, toString(${touch}), toString(${own}))`;
  return `toString(${own})`;
}

/** SELECT in the columns of credit_rollups, day rows. */
export function creditDaysSelect(options: ConversionDaysOptions): string {
  const slices = options.slices.map(({ model, dim }) => `('${model}', '${dim}', ${creditedValue(model, dim)})`).join(",\n      ");
  const rows = `SELECT *, ${LOCAL_DAY("timestamp", options.site)} AS day FROM ${options.events}
    WHERE timestamp >= ${options.start} AND timestamp < ${options.end} AND (event != '$pageview' OR order_id != '')`;
  const orders = `SELECT event_id, has_prev, ${LOCAL_DAY("prev_ts", options.site)} AS prev_day FROM (
      SELECT event_id, row_number() OVER w > 1 AS has_prev, lagInFrame(timestamp) OVER w AS prev_ts
      FROM ${options.orderIndex}
      WHERE order_id IN (SELECT order_id FROM (${rows}) WHERE order_id != '' AND ${options.days})
      WINDOW w AS (PARTITION BY order_id ORDER BY timestamp, event_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
    )`;
  const counted = `SELECT r.*, o.has_prev AS has_prev, o.prev_day AS prev_day,
      r.order_id != '' AND row_number() OVER (PARTITION BY r.order_id, r.day ORDER BY r.timestamp, r.event_id) = 1 AS first_in_day
    FROM (SELECT * FROM (${rows}) WHERE order_id != '' AND ${options.days}) AS r
    LEFT JOIN (${orders}) AS o ON o.event_id = r.event_id`;
  const credited = `SELECT day, slice.1 AS model, slice.2 AS dim, slice.3 AS value, visitor_no, has_prev, prev_day,
      ${HAS_TOUCH} AS has_touch, toString(session_entry_channel) = 'Direct' AS own_direct,
      toDate(timestamp) AS fx_day, toString(currency) AS ccy, revenue
    FROM (${counted})
    ARRAY JOIN [${slices}] AS slice
    WHERE first_in_day`;
  return `SELECT site_id, model, dim, tz_gen, tier, bucket, version, value, orders_new, only_direct_new, from_earlier_new, orders_cont,
      revenue_new, revenue_cont, paying_new, paying_cont FROM (SELECT ${options.site} AS site_id, model, dim, toUInt32(${options.gen}) AS tz_gen, 'day' AS tier, day AS bucket, toUInt64(${options.version}) AS version, value,
      countIf(NOT has_prev) AS orders_new,
      countIf(NOT has_prev AND NOT has_touch AND own_direct) AS only_direct_new,
      countIf(NOT has_prev AND has_touch AND own_direct) AS from_earlier_new,
      sumMapIf([prev_day], [toUInt64(1)], [toUInt64(NOT has_touch AND own_direct)], [toUInt64(has_touch AND own_direct)], has_prev) AS cont_counts,
      CAST(mapFromArrays(cont_counts.1, arrayZip(cont_counts.2, cont_counts.3, cont_counts.4)), 'Map(Date, Tuple(UInt64, UInt64, UInt64))') AS orders_cont,
      sumMapIf([(fx_day, ccy)], [revenue], NOT has_prev) AS new_revenue,
      CAST(mapFromArrays(new_revenue.1, new_revenue.2), 'Map(Tuple(Date, String), Decimal(18, 4))') AS revenue_new,
      sumMapIf([(prev_day, fx_day, ccy)], [revenue], has_prev) AS cont_revenue,
      CAST(mapFromArrays(cont_revenue.1, cont_revenue.2), 'Map(Tuple(Date, Date, String), Decimal(18, 4))') AS revenue_cont,
      groupBitmapStateIf(visitor_no, NOT has_prev) AS paying_new,
      groupArrayIf((prev_day, visitor_no), has_prev) AS cont_payers,
      arraySort(arrayDistinct(arrayMap(x -> x.1, cont_payers))) AS cont_days,
      CAST(mapFromArrays(cont_days, arrayMap(k -> arraySort(arrayDistinct(arrayMap(x -> x.2, arrayFilter(x -> x.1 = k, cont_payers)))), cont_days)), 'Map(Date, Array(UInt32))') AS paying_cont
    FROM (${credited})
    GROUP BY model, dim, day, value)`;
}

/** SELECT in the columns of goal_rollups: persons with a row of each event name, per day. */
export function goalDaysSelect(options: Pick<ConversionDaysOptions, "events" | "site" | "start" | "end" | "days" | "gen" | "version">): string {
  return `SELECT ${options.site} AS site_id, toUInt32(${options.gen}) AS tz_gen, event, 'day' AS tier, day AS bucket, toUInt64(${options.version}) AS version,
      groupBitmapState(visitor_no) AS converters
    FROM (SELECT *, ${LOCAL_DAY("timestamp", options.site)} AS day FROM ${options.events}
      WHERE timestamp >= ${options.start} AND timestamp < ${options.end} AND event != '$pageview')
    WHERE ${options.days}
    GROUP BY event, day`;
}
