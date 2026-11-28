/**
 * The embeddable widgets (分享與嵌入): their kinds, each kind's options and the data a widget
 * renders. Dependency-free, because the embed script (`w.js`) bundles it beside the app.
 */

export const WIDGET_KINDS = ["online", "pulse", "map", "dashboard", "feed", "summary", "heatmap"] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];

export const DASHBOARD_METRICS = ["visitors", "orders", "revenue", "conversion", "pageviews"] as const;
export type DashboardMetric = (typeof DASHBOARD_METRICS)[number];

export const FEED_TYPES = ["purchase", "total", "goal", "pageview"] as const;
export type FeedType = (typeof FEED_TYPES)[number];

export const SUMMARY_HIGHLIGHTS = ["city", "source", "hour", "page"] as const;
export type SummaryHighlight = (typeof SUMMARY_HIGHLIGHTS)[number];

export interface WidgetOptionsByKind {
  readonly online: { readonly scope: "site" | "page"; readonly text: string; readonly hideWhenEmpty: boolean };
  readonly pulse: { readonly range: "30m" | "24h"; readonly metric: "views" | "visitors" };
  readonly map: { readonly range: "today" | "7d" | "30d"; readonly ranking: boolean };
  readonly dashboard: { readonly range: "7d" | "30d" | "90d"; readonly metrics: readonly DashboardMetric[] };
  readonly feed: { readonly types: readonly FeedType[]; readonly city: boolean };
  readonly summary: { readonly range: "7d" | "30d" | "year"; readonly metric: "visitors" | "pageviews" | "orders"; readonly highlights: readonly SummaryHighlight[] };
  readonly heatmap: { readonly range: "1y" | "year" | "26w"; readonly metric: "visits" | "visitors" | "orders" };
}

export type WidgetOptions<K extends WidgetKind = WidgetKind> = WidgetOptionsByKind[K];

/** A kind with its options, as one value: what an embed and a share link store. */
export type WidgetSpec = { [K in WidgetKind]: { readonly kind: K; readonly options: WidgetOptionsByKind[K] } }[WidgetKind];

export const DEFAULT_OPTIONS: { readonly [K in WidgetKind]: WidgetOptionsByKind[K] } = {
  online: { scope: "site", text: "", hideWhenEmpty: true },
  pulse: { range: "30m", metric: "views" },
  map: { range: "today", ranking: true },
  dashboard: { range: "30d", metrics: ["visitors", "orders", "revenue"] },
  feed: { types: ["purchase", "total", "goal"], city: true },
  summary: { range: "30d", metric: "visitors", highlights: ["city", "source"] },
  heatmap: { range: "1y", metric: "visits" },
};

export interface CountryShare {
  /** ISO 3166-1 alpha-2. */
  readonly code: string;
  readonly visitors: number;
  readonly share: number;
}

export interface CityShare {
  readonly name: string;
  readonly visitors: number;
  readonly share: number;
}

export type FeedItem =
  | { readonly type: "purchase"; readonly at: string; readonly city: string | null; readonly product: string | null }
  | { readonly type: "total"; readonly count: number; readonly product: string | null }
  | { readonly type: "goal"; readonly at: string; readonly city: string | null; readonly goal: string }
  | { readonly type: "pageview"; readonly at: string; readonly city: string | null; readonly path: string; readonly title?: string | null };

export interface WidgetDataByKind {
  readonly online: { readonly visitors: number };
  /** Oldest bucket first; the last one is the current, partial, minute or hour. */
  readonly pulse: { readonly total: number; readonly buckets: readonly number[] };
  /** `world` false: every visitor in the range was in Taiwan, so the map is Taiwan's, by city. */
  readonly map: { readonly world: boolean; readonly countries: readonly CountryShare[]; readonly countryCount: number; readonly cities: readonly CityShare[] };
  readonly dashboard: { readonly currency: string; readonly values: Readonly<Partial<Record<DashboardMetric, number | null>>>; readonly series: readonly number[] };
  readonly feed: { readonly items: readonly FeedItem[] };
  readonly summary: {
    readonly total: number;
    readonly city: string | null;
    readonly source: string | null;
    /** Hour of day, 0 to 23, in the site's timezone. */
    readonly hour: number | null;
    readonly page: string | null;
    /** The page's newest title, when it sent one; widgets show it instead of the path. */
    readonly pageTitle?: string | null;
  };
  /** One value per day, oldest first, ending today in the site's timezone. */
  readonly heatmap: { readonly total: number; readonly end: string; readonly days: readonly number[]; readonly peakWeekStart: string | null };
}

export type WidgetData<K extends WidgetKind = WidgetKind> = WidgetDataByKind[K];

/** What the public endpoint answers for one embed or share link. */
export type WidgetPayload = {
  [K in WidgetKind]: {
    readonly kind: K;
    readonly options: WidgetOptionsByKind[K];
    readonly data: WidgetDataByKind[K];
    readonly site: { readonly name: string; readonly domain: string };
    /** `#rrggbb`. */
    readonly accent: string;
    /** Whether the org's plan carries the Tallyo mark; an answer cached before this field existed has none and is drawn with it. */
    readonly mark?: boolean;
  };
}[WidgetKind];

export const DEFAULT_ACCENT = "#2F6B55";

/**
 * What the app publishes to the edge KV for each embed (`emb:<id>`): the collect Worker answers
 * an id without it at the edge, without asking the app, and draws every answer in its accent, so a
 * color change shows within the KV's minute instead of when the cached data expires. `mark` says
 * whether the org's plan carries the Tallyo mark: the edge keeps answers with and without it apart,
 * so moving to a paid plan drops the mark within that minute too.
 */
export interface EmbedEdgeConfig {
  readonly v: 1;
  readonly accent: string;
  readonly mark?: boolean;
}

export function embedConfigKey(id: string): string {
  return `emb:${id}`;
}

/** Seconds the edge may share one answer: live widgets update quickly, the rest hourly. */
export const EDGE_TTL_SECONDS: { readonly [K in WidgetKind]: number } = {
  online: 30,
  pulse: 60,
  map: 300,
  dashboard: 3600,
  feed: 60,
  summary: 3600,
  heatmap: 3600,
};
