/**
 * Shared by the builder and by reports over days it has not covered, so the two always agree.
 * An order's first row in a day counts in `_new` when it is the order's first stored row, else in
 * `_cont` keyed by the local day of its previous stored row.
 */
export type CreditModel = "any" | "last_non_direct" | "converting_session";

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

export const LOOKBACK_MS = 90 * 86_400_000;

/** A credited dimension a ranking may be filtered on with pair rows, and the dimensions ranked under it. */
export const CREDIT_PAIR_FILTERS = ["channel", "country"] as const satisfies readonly CreditedDimension[];
export const CREDIT_PAIRED = ["channel", "utm_source", "utm_medium", "campaign", "utm_content", "country"] as const satisfies readonly CreditedDimension[];

export interface CreditSlice {
  readonly model: CreditModel;
  readonly dim: CreditedDimension | "total";
  readonly fdim: CreditedDimension | "";
}

const ATTRIBUTED = ["last_non_direct", "converting_session"] as const;

export const CREDIT_SLICES: readonly CreditSlice[] = [
  { model: "any", dim: "total", fdim: "" },
  ...ATTRIBUTED.flatMap((model) => (Object.keys(CREDITED_COLUMNS) as CreditedDimension[]).map((dim) => ({ model, dim, fdim: "" as const }))),
  ...ATTRIBUTED.flatMap((model) => CREDIT_PAIR_FILTERS.flatMap((fdim) => CREDIT_PAIRED.filter((dim) => dim !== fdim).map((dim) => ({ model, dim, fdim })))),
];

export interface ConversionDaysOptions {
  readonly events: string;
  readonly orderIndex: string;
  readonly site: string;
  readonly start: string;
  readonly end: string;
  readonly days: string;
  readonly slices: readonly CreditSlice[];
  readonly gen: string;
  readonly version: string;
}

/** A non-pageview event or an order, as two branches so the primary key and order_id_mm each prune one. */
export const CONVERSION_ROW_BRANCHES = ["event != '$pageview'", "event = '$pageview' AND order_id != ''"] as const;
const CONVERSION_ROW = CONVERSION_ROW_BRANCHES.map((branch) => `(${branch})`).join(" OR ");

export function conversionRows(source: string, where: string): string {
  return CONVERSION_ROW_BRANCHES.map((branch) => `SELECT * FROM ${source} WHERE ${branch} AND ${where}`).join(" UNION ALL ");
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

export function creditDaysSelect(options: ConversionDaysOptions): string {
  const slices = options.slices
    .map(({ model, dim, fdim }) => `('${model}', '${dim}', '${fdim}', ${creditedValue(model, dim)}, ${fdim === "" ? "''" : creditedValue(model, fdim)})`)
    .join(",\n      ");
  const rows = `SELECT *, ${LOCAL_DAY("timestamp", options.site)} AS day FROM ${options.events}
    WHERE timestamp >= ${options.start} AND timestamp < ${options.end} AND (${CONVERSION_ROW})`;
  const orders = `SELECT event_id, has_prev, ${LOCAL_DAY("prev_ts", options.site)} AS prev_day FROM (
      SELECT event_id, row_number() OVER w > 1 AS has_prev, lagInFrame(timestamp) OVER w AS prev_ts
      FROM ${options.orderIndex}
      WHERE order_id IN (SELECT order_id FROM (${rows}) WHERE order_id != '' AND ${options.days})
      WINDOW w AS (PARTITION BY order_id ORDER BY timestamp, event_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
    )`;
  const counted = `SELECT r.*, o.has_prev AS has_prev, o.prev_day AS prev_day,
      r.order_id != '' AND row_number() OVER (PARTITION BY r.order_id, r.day ORDER BY r.timestamp, r.event_id) = 1 AS first_in_day
    FROM (SELECT * FROM (${rows}) WHERE ${options.days}) AS r
    LEFT JOIN (${orders}) AS o ON o.event_id = r.event_id`;
  const credited = `SELECT day, slice.1 AS model, slice.2 AS dim, slice.3 AS fdim, slice.4 AS value, slice.5 AS fvalue, event, visitor_no,
      first_in_day AND NOT has_prev AS new_order, first_in_day AND has_prev AS cont_order, prev_day,
      ${HAS_TOUCH} AS has_touch, toString(session_entry_channel) = 'Direct' AS own_direct,
      toDate(timestamp) AS fx_day, toString(currency) AS ccy, revenue
    FROM (${counted})
    ARRAY JOIN [${slices}] AS slice`;
  return `SELECT site_id, model, dim, fdim, tz_gen, tier, bucket, version, value, fvalue, event, conversions, conversions_only_direct, conversions_from_earlier,
      converters, orders_new, only_direct_new, from_earlier_new, orders_cont, revenue_new, revenue_cont, paying_new, paying_cont
    FROM (SELECT ${options.site} AS site_id, model, dim, fdim, toUInt32(${options.gen}) AS tz_gen, 'day' AS tier, day AS bucket, toUInt64(${options.version}) AS version, value, fvalue, event,
      count() AS conversions,
      countIf(NOT has_touch AND own_direct) AS conversions_only_direct,
      countIf(has_touch AND own_direct) AS conversions_from_earlier,
      groupBitmapState(visitor_no) AS converters,
      countIf(new_order) AS orders_new,
      countIf(new_order AND NOT has_touch AND own_direct) AS only_direct_new,
      countIf(new_order AND has_touch AND own_direct) AS from_earlier_new,
      sumMapIf([prev_day], [toUInt64(1)], [toUInt64(NOT has_touch AND own_direct)], [toUInt64(has_touch AND own_direct)], cont_order) AS cont_counts,
      CAST(mapFromArrays(cont_counts.1, arrayZip(cont_counts.2, cont_counts.3, cont_counts.4)), 'Map(Date, Tuple(UInt64, UInt64, UInt64))') AS orders_cont,
      sumMapIf([(fx_day, ccy)], [revenue], new_order) AS new_revenue,
      CAST(mapFromArrays(new_revenue.1, new_revenue.2), 'Map(Tuple(Date, String), Decimal(18, 4))') AS revenue_new,
      sumMapIf([(prev_day, fx_day, ccy)], [revenue], cont_order) AS cont_revenue,
      CAST(mapFromArrays(cont_revenue.1, cont_revenue.2), 'Map(Tuple(Date, Date, String), Decimal(18, 4))') AS revenue_cont,
      groupBitmapStateIf(visitor_no, new_order) AS paying_new,
      groupArrayIf((prev_day, visitor_no), cont_order) AS cont_payers,
      arraySort(arrayDistinct(arrayMap(x -> x.1, cont_payers))) AS cont_days,
      CAST(mapFromArrays(cont_days, arrayMap(k -> arraySort(arrayDistinct(arrayMap(x -> x.2, arrayFilter(x -> x.1 = k, cont_payers)))), cont_days)), 'Map(Date, Array(UInt32))') AS paying_cont
    FROM (${credited})
    GROUP BY model, dim, fdim, day, value, fvalue, event)`;
}
