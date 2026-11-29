import type { MetricKey, TrendResult } from "../../../analytics/index.js";
import type { Locale } from "../../../i18n/index.js";
import { locale } from "../../i18n/index.js";

const WEEKDAYS: Readonly<Record<Locale, readonly string[]>> = {
  "zh-TW": ["週一", "週二", "週三", "週四", "週五", "週六", "週日"],
  "zh-CN": ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};

export const WEEKDAY_LABELS: readonly string[] = WEEKDAYS[locale];

export interface HourOfWeek {
  /** [weekday Monday-first][hour 0-23]: the metric's mean over that hour's occurrences. */
  readonly means: readonly (readonly number[])[];
  /** How many hours of the range each cell averages. */
  readonly counts: readonly (readonly number[])[];
  readonly peak: { readonly weekday: number; readonly hour: number; readonly value: number } | null;
}

/**
 * Folds an hourly trend into a weekday by hour grid. Bucket starts are local to the site
 * (`2026-11-05T13:00`), so the weekday and hour read straight off them. Hours after `now` (the
 * site's current local hour, same format) are not over yet, and days before `firstDataDay` (the
 * site's first day with data) held no tracking: both are left out of the means.
 */
export function hourOfWeek(series: TrendResult["series"], key: MetricKey, now: string, firstDataDay?: string): HourOfWeek {
  const sums = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  const counts = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const bucket of series) {
    if (bucket.start > now || (firstDataDay !== undefined && bucket.start < firstDataDay)) continue;
    const [year, month, day] = bucket.start.slice(0, 10).split("-").map(Number) as [number, number, number];
    const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
    const hour = Number(bucket.start.slice(11, 13));
    sums[weekday]![hour]! += bucket.values[key] ?? 0;
    counts[weekday]![hour]! += 1;
  }
  const means = sums.map((row, weekday) => row.map((sum, hour) => (counts[weekday]![hour]! > 0 ? sum / counts[weekday]![hour]! : 0)));
  let peak: HourOfWeek["peak"] = null;
  means.forEach((row, weekday) =>
    row.forEach((value, hour) => {
      if (value > 0 && (peak === null || value > peak.value)) peak = { weekday, hour, value };
    }),
  );
  return { means, counts, peak };
}

const clocks = new Map<string, Intl.DateTimeFormat>();

/** The site's current local hour as a bucket start: `2026-11-08T17:00`. */
export function localHourNow(timezone: string, at: Date = new Date()): string {
  let clock = clocks.get(timezone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
    clocks.set(timezone, clock);
  }
  const parts = clock.formatToParts(at);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:00`;
}

/** `UTC+8`, `UTC-4:30`, `UTC` for a timezone at an instant. */
export function utcOffsetLabel(timezone: string, at: Date = new Date()): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "shortOffset" }).formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const offset = name.replace("GMT", "UTC");
  return offset === "UTC+0" ? "UTC" : offset;
}

/** A local date `days` before or after a YYYY-MM-DD. */
export function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
