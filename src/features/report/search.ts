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

const m = messages({
  "zh-TW": { previous: "前一期間", none: "不比較", minute: "每分鐘", hour: "每小時", day: "每日", week: "每週", month: "每月" },
  en: { previous: "Previous period", none: "No comparison", minute: "Per minute", hour: "Hourly", day: "Daily", week: "Weekly", month: "Monthly" },
});

/**
 * What every site page shares, kept in the URL so a view can be linked, reloaded or set by an
 * agent: the range, the comparison, the attribution model, the filters and the trend interval.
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

export const COMPARE_KEYS = ["previous", "none"] as const;
export type CompareKey = (typeof COMPARE_KEYS)[number];
export const COMPARE_LABELS: Readonly<Record<CompareKey, string>> = { previous: m("previous"), none: m("none") };

export function rangeOf(key: RangeKey): Range {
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

export function intervalOf(search: Pick<ReportSearch, "range">): Interval {
  return RANGE_INTERVALS[search.range];
}

export const INTERVAL_LABELS: Readonly<Record<Interval, string>> = { minute: m("minute"), hour: m("hour"), day: m("day"), week: m("week"), month: m("month") };

/** Ranges that include today keep refreshing while open. */
export function isLive(range: RangeKey): boolean {
  return range !== "yesterday" && range !== "last_month";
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
  range: z.enum(RANGE_KEYS).catch("30d").default("30d"),
  compare: z.enum(COMPARE_KEYS).catch("previous").default("previous"),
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
