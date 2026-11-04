/**
 * The visit rollup rows of a set of events_v2 rows, as the view of migration 0015 writes them, for the
 * jobs that write rollups after the fact: a build (history and rows stamped under an older calendar)
 * and the squash's fold (a merged person's number where the absorbed device's events are). Rows are
 * bucketed with the calendar in force now, the generation readers trust, whatever generation stamped
 * them. analytics/rollups.spec.ts pins these slices to the view and to the catalog, and proves a
 * build of rows equals what the view wrote for them.
 */
export const VISIT_SLICES = [
  ["total", "''", "1"],
  ["channel", "toString(session_entry_channel)", "1"],
  ["referrer", "toString(session_entry_referrer_domain)", "1"],
  ["utm_source", "toString(session_entry_utm_source)", "1"],
  ["utm_medium", "toString(session_entry_utm_medium)", "1"],
  ["campaign", "toString(session_entry_utm_campaign)", "1"],
  ["utm_content", "toString(session_entry_utm_content)", "1"],
  ["utm_term", "session_entry_utm_term", "1"],
  ["search_keyword", "session_entry_keyword", "1"],
  ["landing_page", "toString(session_landing_page)", "1"],
  ["country", "toString(country)", "1"],
  ["region", "toString(region)", "1"],
  ["city", "toString(city)", "1"],
  ["page", "toString(url_path)", "event = '$pageview'"],
  ["event", "toString(event)", "1"],
  ["hostname", "toString(hostname)", "1"],
] as const;

export const DAILY_SLICES = ["total", "channel", "country"] as const;
export const PAIRED_SLICES = ["channel", "utm_source", "utm_medium", "campaign", "utm_content", "country", "event", "hostname"] as const;
export const PAIR_FILTERS = [
  ["channel", "toString(session_entry_channel)"],
  ["country", "toString(country)"],
] as const;

/** Today's calendar offset of a row, from the published calendar of its site (0009). */
const OFFSET = "dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toInt32(0))";
export const CURRENT_LOCAL_DAY = `toDate(toDateTime(timestamp, 'UTC') + toIntervalSecond(${OFFSET}), 'UTC')`;
export const CURRENT_GEN = "dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toUInt32(0))";

/**
 * SELECT ... FROM events_v2 WHERE <where> in the columns of visit_rollups. `fold` zeroes the additive
 * columns and the sessions, keeping only the visitor sets, so inserting it adds numbers and nothing else.
 */
export function visitRollupSelect(options: { readonly build: number; readonly where: string; readonly fold: boolean }): string {
  const slices = VISIT_SLICES.map(([name, value, carries]) => `('${name}', ${value}, toUInt8(${carries}))`).join(",\n    ");
  const pairs = ["('', '')", ...PAIR_FILTERS.map(([name, value]) => `('${name}', ${value})`)].join(", ");
  const daily = `[${DAILY_SLICES.map((name) => `'${name}'`).join(", ")}]`;
  const paired = `[${PAIRED_SLICES.map((name) => `'${name}'`).join(", ")}]`;
  return `SELECT
    site_id, pair.1 AS fdim, pair.2 AS fvalue, slice.1 AS dim, gen AS tz_gen, toUInt32(${options.build}) AS build, slice.2 AS value,
    grain.1 AS tier, grain.2 AS bucket,
    ${options.fold ? "toUInt64(0)" : "sum(toUInt64(event = '$pageview'))"} AS pageviews,
    ${options.fold ? "toUInt64(0)" : "count()"} AS rows,
    groupBitmapState(visitor_no) AS visitors,
    ${options.fold ? "groupBitmapStateIf(session_no, 0)" : "groupBitmapStateIf(session_no, pair.1 = '')"} AS sessions
  FROM (SELECT *, ${CURRENT_LOCAL_DAY} AS day, ${CURRENT_GEN} AS gen FROM events_v2 WHERE ${options.where})
  ARRAY JOIN arrayFilter(s -> s.3 = 1, [
    ${slices}
  ]) AS slice
  ARRAY JOIN arrayFilter(p -> p.1 = '' OR (has(${paired}, slice.1) AND slice.1 != p.1), [${pairs}]) AS pair
  ARRAY JOIN arrayFilter(g -> g.1 = 'month' OR (pair.1 = '' AND has(${daily}, slice.1)), [('day', day), ('month', toStartOfMonth(day))]) AS grain
  GROUP BY site_id, fdim, fvalue, dim, tz_gen, build, value, tier, bucket`;
}
