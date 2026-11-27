import {
  type AnalyticsDeps,
  busiestHour,
  type FeedGoal,
  pageTitles,
  productOrders,
  type Range,
  recentBuckets,
  recentEvents,
  type ReportDefinition,
  runQuery,
  visitorsNow,
} from "../analytics/index.js";
import type { SiteHandle } from "../tenancy/index.js";
import type { CityShare, CountryShare, FeedItem, WidgetData, WidgetDataByKind, WidgetOptionsByKind, WidgetSpec } from "./types.js";

/**
 * The data each widget kind renders, read with the site's own reports so the numbers match the
 * dashboard. `path` is the page a `scope: "page"` online widget sits on.
 */
export interface WidgetDataContext {
  readonly deps: AnalyticsDeps;
  readonly site: SiteHandle;
  /** The site's live goals, for a feed that shows goal completions. */
  readonly goals: () => Promise<readonly FeedGoal[]>;
  readonly path: string | null;
}

const DAY_MS = 86_400_000;
/** An order total shows only from this many orders (Shopify-style apps: a small number reads empty). */
export const MIN_PRODUCT_ORDERS = 5;
const FEED_LIMIT = 8;
/** Fewer feed items than this in 24 hours widens the look back to 7 days, so a quiet shop does not look empty. */
const FEED_MIN_ITEMS = 3;

export async function widgetData(spec: WidgetSpec, context: WidgetDataContext): Promise<WidgetData> {
  switch (spec.kind) {
    case "online":
      return online(spec.options, context);
    case "pulse":
      return recentBuckets(context.deps, context.site, spec.options.range, spec.options.metric);
    case "map":
      return map(spec.options, context);
    case "dashboard":
      return dashboard(spec.options, context);
    case "feed":
      return feed(spec.options, context);
    case "summary":
      return summary(spec.options, context);
    case "heatmap":
      return heatmap(spec.options, context);
  }
}

async function online(options: WidgetOptionsByKind["online"], context: WidgetDataContext): Promise<WidgetDataByKind["online"]> {
  const path = options.scope === "page" ? (context.path ?? "/") : null;
  return { visitors: await visitorsNow(context.deps, context.site, path) };
}

function report(range: Range, report: ReportDefinition["report"], filters: ReportDefinition["filters"] = []): ReportDefinition {
  return { range, filters, report } as ReportDefinition;
}

async function ranking(context: WidgetDataContext, range: Range, dimension: string, metric: string, limit: number, filters: ReportDefinition["filters"] = []) {
  const result = await runQuery(context.deps, context.site, report(range, { kind: "ranking", dimension, metrics: [metric], order: "desc", limit } as never, filters));
  if (result.kind !== "ranking") return [];
  return result.rows.filter((row) => row.value !== "").map((row) => ({ value: row.value, count: Number(row.values[metric as never] ?? 0) }));
}

const MAP_RANGE: Readonly<Record<WidgetOptionsByKind["map"]["range"], Range>> = { today: { preset: "today" }, "7d": { last: "7d" }, "30d": { last: "30d" } };

async function map(options: WidgetOptionsByKind["map"], context: WidgetDataContext): Promise<WidgetDataByKind["map"]> {
  const range = MAP_RANGE[options.range];
  const rows = await ranking(context, range, "country", "visitors", 250);
  const sum = rows.reduce((total, row) => total + row.count, 0);
  const countries: CountryShare[] = rows.map((row) => ({ code: row.value, visitors: row.count, share: sum > 0 ? row.count / sum : 0 }));
  // No visitors yet draws the empty world map; only an all-Taiwan audience gets the Taiwan map.
  const world = rows.length === 0 || rows.some((row) => row.value !== "TW");
  if (world) return { world: true, countries: countries.slice(0, 12), countryCount: rows.length, cities: [] };
  const cityRows = await ranking(context, range, "city", "visitors", 8, [{ dimension: "country", op: "is", values: ["TW"] }] as never);
  const citySum = cityRows.reduce((total, row) => total + row.count, 0);
  const cities: CityShare[] = cityRows.map((row) => ({ name: row.value, visitors: row.count, share: citySum > 0 ? row.count / citySum : 0 }));
  return { world: false, countries, countryCount: rows.length, cities };
}

const DASHBOARD_METRIC_OF = { visitors: "visitors", pageviews: "pageviews", orders: "orders", revenue: "revenue", conversion: "revenue_rate" } as const;

async function dashboard(options: WidgetOptionsByKind["dashboard"], context: WidgetDataContext): Promise<WidgetDataByKind["dashboard"]> {
  const metrics = [...new Set(["visitors", ...options.metrics.map((metric) => DASHBOARD_METRIC_OF[metric])])];
  const result = await runQuery(context.deps, context.site, report({ last: options.range }, { kind: "trend", interval: "day", metrics } as never));
  if (result.kind !== "trend") return { currency: context.site.currency, values: {}, series: [] };
  const values: Partial<Record<keyof typeof DASHBOARD_METRIC_OF, number | null>> = {};
  for (const metric of options.metrics) values[metric] = (result.totals[DASHBOARD_METRIC_OF[metric] as never] as number | null | undefined) ?? null;
  return { currency: context.site.currency, values, series: result.series.map((point) => Number(point.values["visitors" as never] ?? 0)) };
}

/** Titles only dress a page up, so a failed lookup shows paths instead of failing the widget. */
async function titlesOf(context: WidgetDataContext, paths: readonly string[]): Promise<ReadonlyMap<string, string>> {
  return pageTitles(context.deps, context.site, paths).catch(() => new Map());
}

async function feed(options: WidgetOptionsByKind["feed"], context: WidgetDataContext): Promise<WidgetDataByKind["feed"]> {
  const wantsGoals = options.types.includes("goal");
  const goals = wantsGoals ? await context.goals() : [];
  const now = context.deps.now();
  const read = (days: number) =>
    recentEvents(context.deps, context.site, {
      since: new Date(now.getTime() - days * DAY_MS),
      orders: options.types.includes("purchase") || options.types.includes("total"),
      goals,
      pageviews: options.types.includes("pageview"),
      limit: FEED_LIMIT * 4,
    });
  let events = await read(1);
  if (events.length < FEED_MIN_ITEMS) events = await read(7);
  const city = (value: string) => (options.city && value ? value : null);
  const items: FeedItem[] = [];
  for (const event of events) {
    if (event.kind === "order" && options.types.includes("purchase")) items.push({ type: "purchase", at: event.at, city: city(event.city), product: event.product || null });
    else if (event.kind === "goal" && event.goal) items.push({ type: "goal", at: event.at, city: city(event.city), goal: event.goal });
    else if (event.kind === "pageview") items.push({ type: "pageview", at: event.at, city: city(event.city), path: event.path });
    if (items.length >= FEED_LIMIT) break;
  }
  const pageviews = items.filter((item) => item.type === "pageview");
  if (pageviews.length > 0) {
    const titles = await titlesOf(context, pageviews.map((item) => item.path));
    items.forEach((item, index) => {
      if (item.type === "pageview") items[index] = { ...item, title: titles.get(item.path) ?? null };
    });
  }
  if (options.types.includes("total")) {
    const product = events.find((event) => event.kind === "order" && event.product)?.product;
    if (product) {
      const count = await productOrders(context.deps, context.site, product, new Date(now.getTime() - DAY_MS));
      if (count >= MIN_PRODUCT_ORDERS) items.splice(Math.min(1, items.length), 0, { type: "total", count, product });
    }
  }
  return { items: items.slice(0, FEED_LIMIT) };
}

const SUMMARY_METRIC = { visitors: "visitors", pageviews: "pageviews", orders: "orders" } as const;

async function summary(options: WidgetOptionsByKind["summary"], context: WidgetDataContext): Promise<WidgetDataByKind["summary"]> {
  const { current, previous, window } = summaryRanges(options.range, context.site.timezone, context.deps.now());
  const metric = SUMMARY_METRIC[options.metric];
  const wants = new Set(options.highlights);
  const [totalResult, cities, sources, previousSources, hour, pages] = await Promise.all([
    runQuery(context.deps, context.site, report(current, { kind: "trend", interval: "day", metrics: [metric] } as never)),
    wants.has("city") ? ranking(context, current, "city", "visitors", 1) : Promise.resolve([]),
    wants.has("source") ? ranking(context, current, "source", "visitors", 50) : Promise.resolve([]),
    wants.has("source") ? ranking(context, previous, "source", "visitors", 200) : Promise.resolve([]),
    wants.has("hour") ? busiestHour(context.deps, context.site, window) : Promise.resolve(null),
    wants.has("page") ? ranking(context, current, "page", "pageviews", 1) : Promise.resolve([]),
  ]);
  const total = totalResult.kind === "trend" ? Number(totalResult.totals[metric as never] ?? 0) : 0;
  const page = pages[0]?.value ?? null;
  const pageTitle = page === null ? null : ((await titlesOf(context, [page])).get(page) ?? null);
  return { total, city: cities[0]?.value ?? null, source: fastestGrowing(sources, previousSources), hour, page, pageTitle };
}

/** The source that gained the most visitors over the previous period of the same length. */
export function fastestGrowing(current: readonly { value: string; count: number }[], previous: readonly { value: string; count: number }[]): string | null {
  const before = new Map(previous.map((row) => [row.value, row.count]));
  let best: { value: string; gain: number } | null = null;
  for (const row of current) {
    const gain = row.count - (before.get(row.value) ?? 0);
    if (gain > 0 && (best === null || gain > best.gain)) best = { value: row.value, gain };
  }
  return best ? displaySource(best.value) : null;
}

/** `source` reads `<referrer domain> · <channel>`; a widget names the domain, or the channel alone. */
function displaySource(value: string): string {
  return value.split(" · ")[0] ?? value;
}

/** Local `YYYY-MM-DD` of an instant in a timezone. */
export function localDate(instant: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function summaryRanges(range: WidgetOptionsByKind["summary"]["range"], timezone: string, now: Date) {
  const today = localDate(now, timezone);
  if (range === "year") {
    const start = `${today.slice(0, 4)}-01-01`;
    const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS);
    const lastYear = String(Number(today.slice(0, 4)) - 1);
    return {
      current: { from: start, to: today } as Range,
      previous: { from: `${lastYear}-01-01`, to: shiftDate(`${lastYear}-01-01`, days) } as Range,
      window: { start: new Date(now.getTime() - (days + 1) * DAY_MS), end: now },
    };
  }
  const days = range === "7d" ? 7 : 30;
  return {
    current: { from: shiftDate(today, -(days - 1)), to: today } as Range,
    previous: { from: shiftDate(today, -(2 * days - 1)), to: shiftDate(today, -days) } as Range,
    window: { start: new Date(now.getTime() - days * DAY_MS), end: now },
  };
}

const HEATMAP_METRIC = { visits: "sessions", visitors: "visitors", orders: "orders" } as const;

async function heatmap(options: WidgetOptionsByKind["heatmap"], context: WidgetDataContext): Promise<WidgetDataByKind["heatmap"]> {
  const today = localDate(context.deps.now(), context.site.timezone);
  const from = options.range === "year" ? `${today.slice(0, 4)}-01-01` : shiftDate(today, options.range === "26w" ? -181 : -364);
  const metric = HEATMAP_METRIC[options.metric];
  const result = await runQuery(context.deps, context.site, report({ from, to: today }, { kind: "trend", interval: "day", metrics: [metric] } as never));
  if (result.kind !== "trend") return { total: 0, end: today, days: [], peakWeekStart: null };
  const byDate = new Map(result.series.map((point) => [point.start.slice(0, 10), Number(point.values[metric as never] ?? 0)]));
  const count = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
  const days = Array.from({ length: count }, (_, index) => byDate.get(shiftDate(from, index)) ?? 0);
  return { total: Number(result.totals[metric as never] ?? 0), end: today, days, peakWeekStart: peakWeek(days, from) };
}

/** The Monday-to-Sunday week with the most, as its first date; null when every day is zero. */
export function peakWeek(days: readonly number[], from: string): string | null {
  let best: { start: string; sum: number } | null = null;
  const weekday = (new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7;
  for (let index = -weekday; index < days.length; index += 7) {
    let sum = 0;
    for (let offset = 0; offset < 7; offset += 1) sum += days[index + offset] ?? 0;
    if (sum > 0 && (best === null || sum > best.sum)) best = { start: shiftDate(from, Math.max(index, 0)), sum };
  }
  return best?.start ?? null;
}
