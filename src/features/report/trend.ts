import type { Interval, MetricKey, TrendResult } from "../../../analytics/index.js";
import type { TrendRow } from "../../components/charts/trend-chart.js";
import { chinese, intlLocale, messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": { at: "{month}月{day}日 {time}", week: "{month}月{day}日起的一週", month: "{year}年{month}月", day: "{month}月{day}日 週{weekday}" },
  "zh-CN": { at: "{month}月{day}日 {time}", week: "{month}月{day}日起的一周", month: "{year}年{month}月", day: "{month}月{day}日 周{weekday}" },
  en: { at: "{date}, {time}", week: "Week of {date}", month: "{date}", day: "{date}" },
});

const enDay = new Intl.DateTimeFormat(intlLocale, { month: "short", day: "numeric", timeZone: "UTC" });
const enWeekday = new Intl.DateTimeFormat(intlLocale, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const enMonth = new Intl.DateTimeFormat(intlLocale, { month: "long", year: "numeric", timeZone: "UTC" });

const clocks = new Map<string, Intl.DateTimeFormat>();

/** The bucket the site's clock is in now, named as a trend's series names its buckets. */
export function currentBucket(timezone: string, interval: Interval, now = new Date()): string {
  let clock = clocks.get(timezone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    clocks.set(timezone, clock);
  }
  const parts = Object.fromEntries(clock.formatToParts(now).map((part) => [part.type, part.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  if (interval === "minute") return `${date}T${parts.hour}:${parts.minute}`;
  if (interval === "hour") return `${date}T${parts.hour}:00`;
  return date;
}

/** The buckets of a trend that have begun; a live range's later buckets are not zero, they have not happened. */
export function elapsedSeries(result: TrendResult, interval: Interval): TrendResult["series"] {
  const now = currentBucket(result.meta.range.timezone, interval);
  return result.series.filter((point) => point.start <= now);
}

const WEEKDAYS = "日一二三四五六";

function parts(start: string) {
  const [year, month, day] = start.slice(0, 10).split("-").map(Number) as [number, number, number];
  return { year, month, day, time: start.slice(11, 16) };
}

/** An x-axis tick: 14:00, 11/7 14:00 across days, 11/7, 2026/10. */
export function bucketTick(start: string, interval: Interval, multiDay: boolean): string {
  const { year, month, day, time } = parts(start);
  if (interval === "minute") return time;
  if (interval === "hour") return multiDay ? `${month}/${day} ${time}` : time;
  if (interval === "month") return `${year}/${month}`;
  return `${month}/${day}`;
}

/** A tooltip's title: 11月7日 週六, 11月7日 14:00, 11月3日起的一週, 2026年10月. */
export function bucketTitle(start: string, interval: Interval): string {
  const { year, month, day, time } = parts(start);
  const utc = Date.UTC(year, month - 1, day);
  if (!chinese) {
    if (interval === "minute" || interval === "hour") return m("at", { date: enDay.format(utc), time });
    if (interval === "week") return m("week", { date: enDay.format(utc) });
    if (interval === "month") return m("month", { date: enMonth.format(utc) });
    return m("day", { date: enWeekday.format(utc) });
  }
  if (interval === "minute" || interval === "hour") return m("at", { month, day, time });
  if (interval === "week") return m("week", { month, day });
  if (interval === "month") return m("month", { year, month });
  return m("day", { month, day, weekday: WEEKDAYS[new Date(utc).getUTCDay()]! });
}

/**
 * One metric of a trend as chart rows, `current` and, when given, the previous period's
 * `previous` matched bucket by bucket (both periods have the same length).
 */
export function trendRows(current: TrendResult, metric: MetricKey, interval: Interval, previous?: TrendResult | undefined): TrendRow[] {
  const now = currentBucket(current.meta.range.timezone, interval);
  return current.series.map((point, index) => ({
    x: point.start,
    current: point.start <= now ? (point.values[metric] ?? null) : null,
    ...(previous ? { previous: previous.series[index]?.values[metric] ?? null } : {}),
  }));
}
