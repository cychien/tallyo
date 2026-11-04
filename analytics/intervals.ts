import { addDays, localMidnight } from "../ingest/index.js";

/** A trend's bucket, finest first. Buckets are cut on the site's local clock (D13). */
export const INTERVALS = ["minute", "hour", "day", "week", "month"] as const;
export type Interval = (typeof INTERVALS)[number];
export type SubDayInterval = Extract<Interval, "minute" | "hour">;

/** Hourly series cover a month at most, as the hourly views of other analytics tools do. */
export const MAX_HOURLY_DAYS = 31;
/** Minute series cover one local day, the most a minute-by-minute chart can show legibly. */
export const MAX_MINUTE_DAYS = 1;

export function isSubDay(interval: Interval): interval is SubDayInterval {
  return interval === "minute" || interval === "hour";
}

const STEP_MS: Record<SubDayInterval, number> = { hour: 3_600_000, minute: 60_000 };

const clocks = new Map<string, Intl.DateTimeFormat>();

function clock(timezone: string): Intl.DateTimeFormat {
  let format = clocks.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clocks.set(timezone, format);
  }
  return format;
}

/** The local start of the hour or minute an instant falls in: `2026-11-05T13:00`, `2026-11-05T13:07`. */
export function subDayBucket(instant: Date, timezone: string, interval: SubDayInterval): string {
  const parts = clock(timezone).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  const minute = interval === "hour" ? "00" : get("minute");
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${minute}`;
}

/** The start of the week or month a local date falls in; weeks start on Monday. */
export function dayBucket(date: string, interval: Exclude<Interval, SubDayInterval>): string {
  if (interval === "day") return date;
  if (interval === "month") return `${date.slice(0, 7)}-01`;
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDays(date, -weekday);
}

/**
 * Every bucket of a window, in order. Sub-day buckets walk the window's instants and name each
 * by its local clock, so a DST spring-forward hour is absent and a repeated fall-back hour is
 * one bucket, as the query's buckets are.
 */
export function bucketsOf(from: string, to: string, interval: Interval, timezone: string): string[] {
  const buckets: string[] = [];
  if (isSubDay(interval)) {
    const end = localMidnight(addDays(to, 1), timezone).getTime();
    const seen = new Set<string>();
    for (let at = localMidnight(from, timezone).getTime(); at < end; at += STEP_MS[interval]) {
      const bucket = subDayBucket(new Date(at), timezone, interval);
      if (!seen.has(bucket)) buckets.push(bucket);
      seen.add(bucket);
    }
    return buckets;
  }
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) {
    const bucket = dayBucket(cursor, interval);
    if (buckets.at(-1) !== bucket) buckets.push(bucket);
  }
  return buckets;
}
