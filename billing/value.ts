import type { Database } from "@parlor/data";
import { and, asc, eq, isNull } from "drizzle-orm";

import { type AnalyticsClickHouse, type RankingResult, reportDefinitionSchema, type ReportDefinitionInput, runQuery, type TrendResult } from "../analytics/index.js";
import { defineMessages, INTL_LOCALE, type Locale } from "../i18n/index.js";
import { DIRECT } from "../ingest/index.js";
import { bold, type Block } from "../platform/email.js";
import { sites } from "../schema/index.js";
import { type OrgScope, parseScope, resolveSite, type SiteHandle, type SiteId } from "../tenancy/index.js";

/**
 * What Tallyo recorded for an org over a window, for the emails that ask its owners to pay: its
 * visitors, a bar per day, where they came from and what they read. Every site the org still
 * has counts, archived ones included. Visitors add up across sites.
 */
export interface ValueSummary {
  readonly window: ValueWindow["span"];
  readonly visitors: number;
  /** Visitors per day, oldest first, `YYYY-MM-DD` in the first site's timezone. */
  readonly days: readonly { readonly date: string; readonly visitors: number }[];
  readonly topSource: string | null;
  readonly topPage: string | null;
}

export interface ValueWindow {
  readonly from: Date;
  readonly to: Date;
  /** What the window is, for the panel's title: a trial's days, the days before an org stopped paying, or the latest days. */
  readonly span: { readonly kind: "trial" | "before_stop" | "recent"; readonly days: number };
}

const m = defineMessages({
  "zh-TW": {
    trial: "{org} 的 {days} 天試用",
    before_stop: "{org} 停止付費前的 {days} 天",
    recent: "{org} 最近 {days} 天",
    lead: "這段期間 Tallyo 為 {org} 記下了：",
    caption: "位訪客 · {span}",
    topSource: "主要來源",
    topPage: "最多人看的頁面",
    peakDay: "最多人的一天",
    peak: "{date} · {n} 位",
  },
  "zh-CN": {
    trial: "{org} 的 {days} 天试用",
    before_stop: "{org} 停止付费前的 {days} 天",
    recent: "{org} 最近 {days} 天",
    lead: "这段时间里，Tallyo 为 {org} 记录了：",
    caption: "位访客 · {span}",
    topSource: "主要来源",
    topPage: "浏览最多的页面",
    peakDay: "访客最多的一天",
    peak: "{date} · {n} 位",
  },
  en: {
    trial: "{org}'s {days}-day trial",
    before_stop: "{org}, {days} days before payment stopped",
    recent: "{org}, last {days} days",
    lead: "Over this period, Tallyo recorded for {org}:",
    caption: "visitors · {span}",
    topSource: "Top source",
    topPage: "Most viewed page",
    peakDay: "Busiest day",
    peak: { one: "{date} · {n} visitor", other: "{date} · {n} visitors" },
  },
});

const SOURCES = 10;

/** Null when the org recorded no visitor in the window, so no email shows an empty panel. */
export async function summarizeValue(
  deps: { readonly db: Database; readonly analytics: AnalyticsClickHouse; readonly now: () => Date },
  scope: string,
  window: ValueWindow,
): Promise<ValueSummary | null> {
  const handles = await siteHandlesOf(deps.db, scope);
  if (handles.length === 0) return null;
  const engine = { clickhouse: deps.analytics, goals: async () => [], now: deps.now };
  const run = async <T>(site: SiteHandle, input: Omit<ReportDefinitionInput, "range">) =>
    (await runQuery(engine, site, reportDefinitionSchema.parse({ ...input, range: rangeIn(site.timezone, window) }))) as T;
  const results = await Promise.all(
    handles.map(async (site) => {
      const [trend, sources, pages] = await Promise.all([
        run<TrendResult>(site, { report: { kind: "trend", interval: "day", metrics: ["visitors"] } }),
        run<RankingResult>(site, { report: { kind: "ranking", dimension: "source", metrics: ["visitors"], limit: SOURCES } }),
        run<RankingResult>(site, { report: { kind: "ranking", dimension: "page", metrics: ["pageviews"], limit: 1 } }),
      ]);
      return { site, trend, sources, pages };
    }),
  );
  const visitors = results.reduce((sum, { trend }) => sum + count(trend.totals.visitors), 0);
  if (visitors === 0) return null;

  const byDay = new Map<string, number>();
  for (const { trend } of results) for (const bucket of trend.series) byDay.set(bucket.start.slice(0, 10), (byDay.get(bucket.start.slice(0, 10)) ?? 0) + count(bucket.values.visitors));
  const bySource = new Map<string, number>();
  for (const { sources } of results) {
    for (const row of sources.rows) if (row.value !== DIRECT) bySource.set(sourceName(row.value), (bySource.get(sourceName(row.value)) ?? 0) + count(row.values.visitors));
  }
  const withPages = results.filter(({ pages }) => pages.rows.length > 0);
  const pages = withPages.flatMap(({ site, pages }) => pages.rows.map((row) => ({ page: withPages.length > 1 ? `${site.domain}${row.value}` : row.value, views: count(row.values.pageviews) })));
  return {
    window: window.span,
    visitors,
    days: [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, visitors: count })),
    topSource: top([...bySource].map(([name, count]) => ({ name, count }))),
    topPage: top(pages.map(({ page, views }) => ({ name: page, count: views }))),
  };
}

/** The panel an email shows for `summary`, naming the org. */
export function valueBlock(summary: ValueSummary, org: string, locale: Locale): Block {
  const t = m.in(locale);
  const peak = summary.days.reduce((best, day, index) => (day.visitors > summary.days[best]!.visitors ? index : best), 0);
  const most = Math.max(...summary.days.map((day) => day.visitors), 1);
  const [first, last] = [summary.days[0]!.date, summary.days.at(-1)!.date];
  const peakDay = summary.days[peak]!;
  return {
    highlight: {
      title: t(summary.window.kind, { org, days: summary.window.days }),
      lead: t.parts("lead", { org: bold(org) }),
      figure: number(summary.visitors, locale),
      caption: t("caption", { span: span(first, last) }),
      bars: summary.days.map((day) => day.visitors / most),
      accent: peak,
      axis: [shortDate(first), shortDate(last)],
      stats: [
        ...(summary.topSource ? [[t("topSource"), summary.topSource] as const] : []),
        ...(summary.topPage ? [[t("topPage"), summary.topPage] as const] : []),
        [t("peakDay"), t("peak", { date: shortDate(peakDay.date), n: number(peakDay.visitors, locale), count: peakDay.visitors })] as const,
      ],
    },
  };
}

async function siteHandlesOf(db: Database, scope: string): Promise<SiteHandle[]> {
  const rows = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.scope, scope), isNull(sites.deletedAt))).orderBy(asc(sites.createdAt));
  const org = parseScope(scope) as OrgScope;
  return Promise.all(rows.map((row) => resolveSite(db, org, row.id as SiteId, { archived: true })));
}

function rangeIn(timezone: string, window: ValueWindow): { readonly from: string; readonly to: string } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" });
  return { from: date.format(window.from), to: date.format(window.to) };
}

function count(value: number | null | undefined): number {
  return value ?? 0;
}

/** "google.com · Organic Search" reads as its referrer; a source without one is its channel. */
function sourceName(source: string): string {
  return source.split(" · ")[0]!;
}

function top(rows: readonly { readonly name: string; readonly count: number }[]): string | null {
  const best = [...rows].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];
  return best && best.count > 0 ? best.name : null;
}

function number(value: number, locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(value);
}

function shortDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function span(from: string, to: string): string {
  const [year] = from.split("-");
  const full = `${year}/${shortDate(from)}`;
  return from === to ? full : `${full} – ${to.startsWith(`${year}-`) ? shortDate(to) : `${to.split("-")[0]}/${shortDate(to)}`}`;
}
