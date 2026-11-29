import * as z from "zod";

import {
  ATTRIBUTION_MODELS,
  DIMENSIONS,
  type DimensionName,
  type Interval,
  OPERATORS,
  type Range,
} from "../../../analytics/index.js";
import { messages, t } from "../../i18n/index.js";
import { formatMonthDay } from "../../lib/format.js";

const m = messages({
  "zh-TW": { minute: "每分鐘", hour: "每小時", day: "每日", week: "每週", month: "每月" },
  "zh-CN": { minute: "每分钟", hour: "每小时", day: "每天", week: "每周", month: "每月" },
  en: { minute: "Per minute", hour: "Hourly", day: "Daily", week: "Weekly", month: "Monthly" },
});

/**
 * What every site page shares, kept in the URL so a view can be linked, reloaded or set by an
 * agent: the range, the attribution model and the filters. Numbers always compare against the
 * period just before, except over all time.
 */
export const RANGE_KEYS = ["today", "yesterday", "7d", "30d", "90d", "this_month", "last_month", "12mo", "all_time"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];

export const RANGE_LABELS: Readonly<Record<RangeKey, string>> = {
  today: t("range.today"),
  yesterday: t("range.yesterday"),
  "7d": t("range.7d"),
  "30d": t("range.30d"),
  "90d": t("range.90d"),
  this_month: t("range.this_month"),
  last_month: t("range.last_month"),
  "12mo": t("range.12mo"),
  all_time: t("range.all_time"),
};

/** Dates picked by hand, both site-local and inclusive: `2026-11-01..2026-11-10`. */
export type CustomRange = `${string}..${string}`;
/** A range as the URL holds it: a preset or picked dates. */
export type RangeValue = RangeKey | CustomRange;

const CUSTOM_RANGE = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/;

function isDate(date: string): boolean {
  return !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
}

/** The dates of a picked range; null for a preset. */
export function customDates(value: string): { readonly from: string; readonly to: string } | null {
  const match = CUSTOM_RANGE.exec(value);
  if (!match || !isDate(match[1]!) || !isDate(match[2]!) || match[1]! > match[2]!) return null;
  return { from: match[1]!, to: match[2]! };
}

export function customRange(from: string, to: string): CustomRange {
  return from <= to ? `${from}..${to}` : `${to}..${from}`;
}

export const rangeValueSchema = z.union([z.enum(RANGE_KEYS), z.custom<CustomRange>((value) => typeof value === "string" && customDates(value) !== null)]);

/** How an agent writes a range. */
export const RANGE_DOC = "today, yesterday, 7d, 30d, 90d, this_month, last_month, 12mo, all_time, or picked dates as YYYY-MM-DD..YYYY-MM-DD (site-local, both included)";

/** A range value the URL or an agent gave, if it is one. */
export function parseRange(value: unknown): RangeValue | undefined {
  const parsed = rangeValueSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** The days a picked range covers, ends included; null for a preset. */
export function customDays(value: RangeValue): number | null {
  const dates = customDates(value);
  return dates ? Math.round((Date.parse(dates.to) - Date.parse(dates.from)) / 86_400_000) + 1 : null;
}

/** 近 30 天, or picked dates: 11月1日 – 11月10日. */
export function rangeLabel(value: RangeValue): string {
  const dates = customDates(value);
  if (!dates) return RANGE_LABELS[value as RangeKey];
  return dates.from === dates.to ? formatMonthDay(dates.from) : `${formatMonthDay(dates.from)} – ${formatMonthDay(dates.to)}`;
}

/** Every range but all time compares against the period just before it. */
export function comparesPrevious(value: RangeValue): boolean {
  return value !== "all_time";
}

export function rangeOf(value: RangeValue): Range {
  const dates = customDates(value);
  if (dates) return { from: dates.from, to: dates.to };
  const key = value as RangeKey;
  switch (key) {
    case "today":
    case "yesterday":
    case "this_month":
    case "last_month":
    case "all_time":
      return { preset: key };
    default:
      return { last: key };
  }
}

/** The trend bucket follows the range; nobody picks it. */
const RANGE_INTERVALS: Record<RangeKey, Interval> = {
  today: "hour",
  yesterday: "hour",
  "7d": "day",
  "30d": "day",
  this_month: "day",
  last_month: "day",
  "90d": "day",
  "12mo": "week",
  all_time: "week",
};

/** Picked dates follow the presets: hours for one day, days up to a quarter, weeks beyond. */
export function intervalOf(search: Pick<ReportSearch, "range">): Interval {
  const days = customDays(search.range);
  if (days === null) return RANGE_INTERVALS[search.range as RangeKey];
  return days === 1 ? "hour" : days <= 92 ? "day" : "week";
}

export const INTERVAL_LABELS: Readonly<Record<Interval, string>> = { minute: m("minute"), hour: m("hour"), day: m("day"), week: m("week"), month: m("month") };

/** Ranges that include today keep refreshing while open. */
export function isLive(range: RangeValue): boolean {
  const dates = customDates(range);
  if (dates) return dates.to >= localToday();
  return range !== "yesterday" && range !== "last_month";
}

function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export const LIVE_REFRESH_MS = 30_000;

/** How long a live report left off screen is kept: a page opened later waits for fresh numbers instead of showing old ones. */
const LIVE_KEPT_MS = 30_000;

/**
 * Live ranges poll, and also ask again whenever a page shows them or the tab comes back. Parlor's
 * `static` staleTime keeps a cached answer until sync invalidates it, however old, and overrides
 * even `refetchOnMount: "always"`, so live queries are stale at once instead.
 */
export function liveRefresh(live: boolean) {
  return live ? ({ refetchInterval: LIVE_REFRESH_MS, staleTime: 0, gcTime: LIVE_KEPT_MS } as const) : ({ refetchInterval: false } as const);
}

const dimensionSearch = z.union([z.enum(Object.keys(DIMENSIONS) as [DimensionName, ...DimensionName[]]), z.object({ property: z.string() })]);

export const filterSearch = z.object({
  dimension: dimensionSearch,
  op: z.enum(OPERATORS),
  values: z.array(z.string()).min(1),
});

export const reportSearchSchema = z.object({
  range: rangeValueSchema.catch("30d").default("30d"),
  attribution: z.enum(ATTRIBUTION_MODELS).catch("last_non_direct").default("last_non_direct"),
  filters: z.array(filterSearch).catch([]).default([]),
});

export type ReportSearch = z.output<typeof reportSearchSchema>;
export type FilterSearch = z.output<typeof filterSearch>;

/**
 * The period just before a resolved range, of the same length, in the site's local dates: what
 * 較前期 compares against. Built from the main result's `meta.range` so both use one calendar.
 */
export function previousRange(range: { readonly from: string; readonly to: string }): Range {
  const day = 86_400_000;
  const from = Date.parse(`${range.from}T00:00:00Z`);
  const to = Date.parse(`${range.to}T00:00:00Z`);
  const length = Math.round((to - from) / day) + 1;
  const previousTo = new Date(from - day);
  const previousFrom = new Date(from - length * day);
  return { from: previousFrom.toISOString().slice(0, 10), to: previousTo.toISOString().slice(0, 10) };
}
