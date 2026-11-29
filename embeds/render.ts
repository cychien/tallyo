import { COUNTRY_CENTROIDS, GRID, landCells, TAIWAN_CITIES, TAIWAN_PATH, toGrid, toTaiwanBox } from "./geo.js";
import type { FeedItem, WidgetPayload } from "./types.js";

/**
 * Draws a widget as HTML for a shadow root, from its payload alone, so the embed script and the
 * app's previews show exactly the same thing. Dependency-free. The host decides light or dark from
 * the page behind the widget (`theme`), and the language from the reader (`locale`).
 */

export type WidgetLocale = "zh-TW" | "zh-CN" | "en";

const INTL: Readonly<Record<WidgetLocale, string>> = { "zh-TW": "zh-TW", "zh-CN": "zh-CN", en: "en-US" };
const REGION_NAMES: Readonly<Record<WidgetLocale, string>> = { "zh-TW": "zh-Hant-TW", "zh-CN": "zh-Hans-CN", en: "en" };
const LANG: Readonly<Record<WidgetLocale, string>> = { "zh-TW": "zh-Hant", "zh-CN": "zh-Hans", en: "en" };

export interface RenderOptions {
  readonly locale: WidgetLocale;
  readonly theme: "light" | "dark";
  /** The Tallyo mark's URL. */
  readonly markUrl: string;
  /** Where the mark links, the site's domain added for attribution. */
  readonly homeUrl: string;
  readonly now: Date;
  /** Without the card's background, outline and padding, so the widget sits in the page (embeds); previews keep the card. */
  readonly bare?: boolean;
}

const TEXT = {
  "zh-TW": {
    online: "{n} 人正在看這個網站",
    last30m: "過去 30 分鐘",
    last24h: "過去 24 小時",
    views: "次瀏覽",
    visitors: "位訪客",
    mapToday: "今天的訪客來自 {n} 個國家",
    map7d: "近 7 天的訪客來自 {n} 個國家",
    map30d: "近 30 天的訪客來自 {n} 個國家",
    taiwanToday: "今天的訪客在",
    taiwan7d: "近 7 天的訪客在",
    taiwan30d: "近 30 天的訪客在",
    range7d: "近 7 天",
    range30d: "近 30 天",
    range90d: "近 90 天",
    rangeYear: "今年",
    metricVisitors: "訪客",
    metricOrders: "訂單",
    metricRevenue: "營收",
    metricConversion: "轉換率",
    metricPageviews: "瀏覽次數",
    feedTitle: "剛剛這裡發生",
    feedPurchase: "{city}的顧客買了 {product}",
    feedPurchaseNoProduct: "{city}的顧客完成了一筆訂單",
    feedTotal: "過去 24 小時有 {n} 人買了這個",
    feedGoal: "{city}的訪客完成了 {goal}",
    feedPageview: "{city}的訪客正在看 {path}",
    feedPageviewTitle: "{city}的訪客正在看 {title}",
    someone: "有顧客",
    someoneVisitor: "有訪客",
    justNow: "剛剛",
    minutesAgo: "{n} 分鐘前",
    hoursAgo: "{n} 小時前",
    daysAgo: "{n} 天前",
    feedEmpty: "還沒有新的動態",
    noData: "這段期間還沒有資料",
    noDataHint: "網站有人造訪後，這裡就會出現數字",
    summaryVisitors: "人來過這個網站",
    summaryPageviews: "次瀏覽",
    summaryOrders: "筆訂單",
    topCity: "最多人來",
    topSource: "成長最快",
    topHour: "最熱時段",
    topPage: "最多人看",
    hourValue: "{h} 點",
    heatYear: "過去一年，{site}有 {n} 次{metric}",
    heatThisYear: "今年，{site}有 {n} 次{metric}",
    heat26w: "過去 26 週，{site}有 {n} 次{metric}",
    heatVisits: "造訪",
    heatVisitors: "訪客",
    heatOrders: "訂單",
    peakWeek: "最熱的一週：{date}",
    less: "少",
    more: "多",
    browsingNow: "名訪客正在逛",
    lead1y: "過去一年，有",
    leadYear: "今年，有",
    lead26w: "過去 26 週，有",
  },
  "zh-CN": {
    online: "{n} 人正在看这个网站",
    last30m: "过去 30 分钟",
    last24h: "过去 24 小时",
    views: "次浏览",
    visitors: "位访客",
    mapToday: "今天的访客来自 {n} 个国家",
    map7d: "近 7 天的访客来自 {n} 个国家",
    map30d: "近 30 天的访客来自 {n} 个国家",
    taiwanToday: "今天的访客在",
    taiwan7d: "近 7 天的访客在",
    taiwan30d: "近 30 天的访客在",
    range7d: "近 7 天",
    range30d: "近 30 天",
    range90d: "近 90 天",
    rangeYear: "今年",
    metricVisitors: "访客",
    metricOrders: "订单",
    metricRevenue: "收入",
    metricConversion: "转化率",
    metricPageviews: "浏览量",
    feedTitle: "刚刚发生",
    feedPurchase: "{city}的顾客买了 {product}",
    feedPurchaseNoProduct: "{city}的顾客下了一笔订单",
    feedTotal: "过去 24 小时有 {n} 人买了这个",
    feedGoal: "{city}的访客完成了 {goal}",
    feedPageview: "{city}的访客正在看 {path}",
    feedPageviewTitle: "{city}的访客正在看 {title}",
    someone: "有顾客",
    someoneVisitor: "有访客",
    justNow: "刚刚",
    minutesAgo: "{n} 分钟前",
    hoursAgo: "{n} 小时前",
    daysAgo: "{n} 天前",
    feedEmpty: "还没有新的动态",
    noData: "该时间段内还没有数据",
    noDataHint: "网站有人访问后，这里就会显示数据",
    summaryVisitors: "人来过这个网站",
    summaryPageviews: "次浏览",
    summaryOrders: "笔订单",
    topCity: "最多人来",
    topSource: "增长最快",
    topHour: "高峰时段",
    topPage: "浏览最多",
    hourValue: "{h} 点",
    heatYear: "过去一年，{site}有 {n} 次{metric}",
    heatThisYear: "今年，{site}有 {n} 次{metric}",
    heat26w: "过去 26 周，{site}有 {n} 次{metric}",
    heatVisits: "访问",
    heatVisitors: "访客",
    heatOrders: "订单",
    peakWeek: "最热的一周：{date}",
    less: "少",
    more: "多",
    browsingNow: "位访客正在浏览",
    lead1y: "过去一年，有",
    leadYear: "今年，有",
    lead26w: "过去 26 周，有",
  },
  en: {
    online: "{n} people are viewing this site",
    last30m: "Last 30 minutes",
    last24h: "Last 24 hours",
    views: "pageviews",
    visitors: "visitors",
    mapToday: "Visitors from {n} countries today",
    map7d: "Visitors from {n} countries in 7 days",
    map30d: "Visitors from {n} countries in 30 days",
    taiwanToday: "Today's visitors are in",
    taiwan7d: "Visitors in the last 7 days are in",
    taiwan30d: "Visitors in the last 30 days are in",
    range7d: "Last 7 days",
    range30d: "Last 30 days",
    range90d: "Last 90 days",
    rangeYear: "This year",
    metricVisitors: "Visitors",
    metricOrders: "Orders",
    metricRevenue: "Revenue",
    metricConversion: "Conversion",
    metricPageviews: "Pageviews",
    feedTitle: "Happening now",
    feedPurchase: "Someone in {city} bought {product}",
    feedPurchaseNoProduct: "Someone in {city} placed an order",
    feedTotal: "{n} people bought this in the last 24 hours",
    feedGoal: "Someone in {city} completed {goal}",
    feedPageview: "Someone in {city} is viewing {path}",
    feedPageviewTitle: "Someone in {city} is viewing {title}",
    someone: "A customer",
    someoneVisitor: "A visitor",
    justNow: "just now",
    minutesAgo: "{n} min ago",
    hoursAgo: "{n} h ago",
    daysAgo: "{n} d ago",
    feedEmpty: "Nothing new yet",
    noData: "No data in this period yet",
    noDataHint: "Numbers show here once people visit the site",
    summaryVisitors: "people visited this site",
    summaryPageviews: "pageviews",
    summaryOrders: "orders",
    topCity: "Top city",
    topSource: "Fastest growing",
    topHour: "Busiest hour",
    topPage: "Top page",
    hourValue: "{h}:00",
    heatYear: "{site} had {n} {metric} in the past year",
    heatThisYear: "{site} had {n} {metric} this year",
    heat26w: "{site} had {n} {metric} in 26 weeks",
    heatVisits: "visits",
    heatVisitors: "visitors",
    heatOrders: "orders",
    peakWeek: "Busiest week: {date}",
    less: "Less",
    more: "More",
    browsingNow: "visitors browsing now",
    lead1y: "In the past year",
    leadYear: "This year",
    lead26w: "In 26 weeks",
  },
} as const;

type TextKey = keyof (typeof TEXT)["zh-TW"];

export type WidgetTextKey = TextKey;

export function t(locale: WidgetLocale, key: TextKey, values: Readonly<Record<string, string | number>> = {}): string {
  return TEXT[locale][key].replace(/\{(\w+)\}/g, (placeholder, name: string) => (name in values ? String(values[name]) : placeholder));
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

export function number(locale: WidgetLocale, value: number): string {
  return new Intl.NumberFormat(INTL[locale]).format(Math.round(value));
}

export function compactMoney(locale: WidgetLocale, value: number, currency: string): string {
  try {
    return new Intl.NumberFormat(INTL[locale], { style: "currency", currency, notation: value >= 100_000 ? "compact" : "standard", maximumFractionDigits: value >= 100_000 ? 1 : 0 }).format(value);
  } catch {
    return number(locale, value);
  }
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

const SHORT_COUNTRY: Readonly<Record<WidgetLocale, Readonly<Record<string, string>>>> = { "zh-TW": { HK: "香港", MO: "澳門", TW: "台灣" }, "zh-CN": { HK: "香港", MO: "澳门", TW: "台湾" }, en: { HK: "Hong Kong", MO: "Macao", TW: "Taiwan" } };

export function countryLabel(locale: WidgetLocale, code: string): string {
  const upper = code.toUpperCase();
  const short = SHORT_COUNTRY[locale][upper];
  if (short) return short;
  try {
    return new Intl.DisplayNames([REGION_NAMES[locale]], { type: "region" }).of(upper) ?? code;
  } catch {
    return code;
  }
}

export function cityLabel(locale: WidgetLocale, city: string): string {
  const known = TAIWAN_CITIES[city];
  if (!known || locale === "en") return city;
  return locale === "zh-TW" ? known.zh : known.zhHans;
}

export function ago(locale: WidgetLocale, at: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 60_000));
  if (minutes < 1) return t(locale, "justNow");
  if (minutes < 60) return t(locale, "minutesAgo", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t(locale, "hoursAgo", { n: hours });
  return t(locale, "daysAgo", { n: Math.floor(hours / 24) });
}

/** The caller's options and whether this payload carries the Tallyo mark (the Free plan's do). */
type Drawing = RenderOptions & { readonly marked: boolean };

function mark(options: Drawing): string {
  if (!options.marked) return "";
  return `<a class="by" href="${escapeHtml(options.homeUrl)}" target="_blank" rel="noopener"><img src="${escapeHtml(options.markUrl)}" alt="" width="12" height="12">Tallyo</a>`;
}

/** A card's last row: the mark and whatever stands beside it, or nothing when there is neither. */
function foot(options: Drawing, variant = "", beside = ""): string {
  const content = `${mark(options)}${beside}`;
  return content ? `<div class="foot${variant}">${content}</div>` : "";
}

/** Whether a payload has nothing to draw: its chart would be an empty frame, so a calm empty state takes its place. */
export function isEmptyPayload(payload: WidgetPayload): boolean {
  switch (payload.kind) {
    case "online":
      return false;
    case "pulse":
      return payload.data.total === 0;
    case "map":
      return payload.data.countries.length === 0;
    case "dashboard":
      return payload.options.metrics.every((metric) => !payload.data.values[metric]);
    case "feed":
      return payload.data.items.length === 0;
    case "summary":
      return payload.data.total === 0;
    case "heatmap":
      return payload.data.total === 0;
  }
}

/** The widget's HTML; an online widget with nobody there and `hideWhenEmpty` renders nothing. */
export function renderWidget(payload: WidgetPayload, options: RenderOptions): string {
  const body = renderBody(payload, { ...options, marked: payload.mark !== false });
  if (body === "") return "";
  return `<div class="tly ${options.theme}${options.bare ? " bare" : ""}" lang="${LANG[options.locale]}" style="--accent:${escapeHtml(payload.accent)}">${body}</div>`;
}

function renderBody(payload: WidgetPayload, options: Drawing): string {
  const locale = options.locale;
  switch (payload.kind) {
    case "online": {
      const { visitors } = payload.data;
      if (visitors === 0 && payload.options.hideWhenEmpty) return "";
      const template = payload.options.text.includes("{n}") ? payload.options.text : t(locale, "online");
      const text = escapeHtml(template).replace("{n}", `<b>${number(locale, visitors)}</b>`);
      return `<div class="online"><div class="card pill"><span class="dot"></span><span>${text}</span></div>${mark(options)}</div>`;
    }
    case "pulse": {
      const { total, buckets } = payload.data;
      const max = Math.max(1, ...buckets);
      const bars = buckets.map((value, index) => `<i class="${index === buckets.length - 1 ? "now" : ""}" style="height:${Math.max(4, Math.round((value / max) * 100))}%"></i>`).join("");
      const label = payload.options.range === "30m" ? t(locale, "last30m") : t(locale, "last24h");
      const unit = payload.options.metric === "views" ? t(locale, "views") : t(locale, "visitors");
      return `<div class="card pulse"><div class="head"><span class="dot"></span>${label}</div><div class="big"><b>${number(locale, total)}</b><span>${unit}</span></div><div class="bars">${bars}</div>${foot(options)}</div>`;
    }
    case "map":
      return renderMap(payload, options);
    case "dashboard": {
      const { values, series, currency } = payload.data;
      const label: Record<string, TextKey> = { visitors: "metricVisitors", orders: "metricOrders", revenue: "metricRevenue", conversion: "metricConversion", pageviews: "metricPageviews" };
      const cells = payload.options.metrics
        .map((metric) => {
          const value = values[metric];
          const shown = value === null || value === undefined ? "-" : metric === "revenue" ? compactMoney(locale, value, currency) : metric === "conversion" ? `${(value * 100).toFixed(1)}%` : number(locale, value);
          return `<div><small>${t(locale, label[metric]!)}</small><b>${escapeHtml(shown)}</b></div>`;
        })
        .join("");
      return `<div class="card dash"><div class="head spread"><span>${escapeHtml(payload.site.name)}</span><span class="muted">${t(locale, rangeKey(payload.options.range))}</span></div><div class="metrics" style="grid-template-columns:repeat(${Math.min(payload.options.metrics.length, 3)},1fr)">${cells}</div>${sparkline(series)}${foot(options)}</div>`;
    }
    case "feed": {
      const items = payload.data.items.slice(0, 6);
      if (items.length === 0) return `<div class="card feed"><div class="head"><span class="dot"></span>${t(locale, "feedTitle")}</div><p class="muted empty">${t(locale, "feedEmpty")}</p>${foot(options)}</div>`;
      return `<div class="card feed"><div class="head"><span class="dot"></span>${t(locale, "feedTitle")}</div>${feedTicker(items, payload.options.city, payload.site, options)}${foot(options)}</div>`;
    }
    case "summary": {
      const { data } = payload;
      const unit: Record<string, TextKey> = { visitors: "summaryVisitors", pageviews: "summaryPageviews", orders: "summaryOrders" };
      const highlights = payload.options.highlights
        .map((key) => {
          const value =
            key === "city" ? (data.city ? cityLabel(locale, data.city) : null) : key === "source" ? data.source : key === "hour" ? (data.hour === null ? null : t(locale, "hourValue", { h: data.hour })) : data.page === null ? null : pageName(data.pageTitle, data.page, payload.site);
          const caption: Record<string, TextKey> = { city: "topCity", source: "topSource", hour: "topHour", page: "topPage" };
          return value ? `<div><b>${escapeHtml(value)}</b><small>${t(locale, caption[key]!)}</small></div>` : "";
        })
        .join("");
      return `<div class="card summary"><div class="head spread"><span>${escapeHtml(payload.site.name)}</span><span class="muted">${t(locale, payload.options.range === "year" ? "rangeYear" : rangeKey(payload.options.range))}</span></div><div class="total">${number(locale, data.total)}</div><div class="muted unit">${t(locale, unit[payload.options.metric]!)}</div>${highlights ? `<div class="highlights">${highlights}</div>` : ""}${foot(options)}</div>`;
    }
    case "heatmap":
      return renderHeatmap(payload, options);
  }
}

function rangeKey(range: string): TextKey {
  return range === "7d" ? "range7d" : range === "90d" ? "range90d" : "range30d";
}

/** Pipes, long dashes and dots part a title wherever they stand; a hyphen or colon only between spaces. */
const TITLE_SEPARATOR = /\s*[|｜–—·•]\s*|\s+[-:：]\s+/g;

/**
 * How a widget names a page: its title without the site's own name, which titles usually carry
 * ("冬季香氛禮盒 | 小島香氛"), nor a leading unread count ("(3) "); the path when it sent no title.
 */
export function pageName(title: string | null | undefined, path: string, site: WidgetPayload["site"]): string {
  const clean = title?.replace(/^\(\d+\)\s*/, "").trim();
  if (!clean) return path;
  const own = (part: string) => {
    const value = part.trim().toLowerCase();
    const domain = site.domain.toLowerCase().replace(/^www\./, "");
    return value === site.name.trim().toLowerCase() || value === domain || value === domain.split(".")[0];
  };
  const separators = [...clean.matchAll(TITLE_SEPARATOR)];
  const last = separators[separators.length - 1];
  if (last && own(clean.slice(last.index + last[0].length))) return clean.slice(0, last.index);
  const first = separators[0];
  if (first && own(clean.slice(0, first.index))) return clean.slice(first.index + first[0].length);
  return clean;
}

/** A feed row's icon: a character, or line art on a 24-unit grid (Hugeicons' ShoppingBag03 and Fire). */
export type FeedIcon = { readonly char: string } | { readonly paths: readonly string[] };

const BAG_ICON: FeedIcon = {
  paths: [
    "M7 6C7 7.66 8.34 9 10 9C11.66 9 13 7.66 13 6",
    "M11.11 3H8.89C6.22 3 4.88 3 4.02 3.82C3.16 4.64 3.08 5.98 2.94 8.67L2.6 14.67C2.44 17.64 2.36 19.12 3.24 20.06C4.12 21 5.6 21 8.56 21H11.44C14.4 21 15.88 21 16.76 20.06C17.64 19.12 17.56 17.64 17.4 14.67L17.06 8.67C16.92 5.98 16.84 4.64 15.98 3.82C15.12 3 13.78 3 11.11 3Z",
    "M12.89 3H15.11C17.78 3 19.12 3 19.98 3.82C20.84 4.64 20.92 5.98 21.06 8.67L21.4 14.67C21.56 17.64 21.64 19.12 20.76 20.06C19.88 21 18.4 21 15.44 21H12.56",
  ],
};
const FIRE_ICON: FeedIcon = {
  paths: ["M13.86 22C26.08 19 19.23 7 10.92 2C9.95 5.5 8.48 6.5 5.54 10C1.66 14.63 3.59 20 8.97 22C8.15 21 6.05 18.9 7.5 16C8 15 9 14 8.5 12C9.48 12.5 11.5 13 12 15.5C12.81 14.5 13.66 12.4 12.88 10C19 14.5 16.5 19 13.86 22Z"],
};

/** An icon's line art as an `<svg>`, in the current text color. */
export function feedIconSvg(icon: { readonly paths: readonly string[] }, attributes: string): string {
  return `<svg viewBox="0 0 24 24" ${attributes} fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icon.paths.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
}

/** A run of a feed sentence; `strong` is the thing acted on (a product, goal or page), set in bold. */
export interface FeedRun {
  readonly text: string;
  readonly strong?: boolean;
}

/** A feed item as runs of text: its icon, its sentence and the line under it. */
export function feedParts(item: FeedItem, showCity: boolean, locale: WidgetLocale, now: Date, site: WidgetPayload["site"]): { readonly icon: FeedIcon; readonly text: readonly FeedRun[]; readonly sub: string } {
  const who = (value: string | null, fallback: TextKey) => (showCity && value ? cityLabel(locale, value) : t(locale, fallback));
  const has = (value: string | null) => showCity && value !== null;
  switch (item.type) {
    case "purchase": {
      const sentence = item.product ? t(locale, "feedPurchase", { city: "\u0000", product: NAME }) : t(locale, "feedPurchaseNoProduct", { city: "\u0000" });
      return { icon: BAG_ICON, text: runs(withWho(sentence, who(item.city, "someone"), has(item.city), locale), item.product), sub: ago(locale, item.at, now) };
    }
    case "total":
      return { icon: FIRE_ICON, text: [{ text: t(locale, "feedTotal", { n: item.count }) }], sub: item.product ?? "" };
    case "goal":
      return { icon: { char: "★" }, text: runs(withWho(t(locale, "feedGoal", { city: "\u0000", goal: NAME }), who(item.city, "someoneVisitor"), has(item.city), locale), item.goal), sub: ago(locale, item.at, now) };
    case "pageview": {
      const sentence = item.title ? t(locale, "feedPageviewTitle", { city: "\u0000", title: NAME }) : t(locale, "feedPageview", { city: "\u0000", path: item.path });
      return { icon: { char: "●" }, text: runs(withWho(sentence, who(item.city, "someoneVisitor"), has(item.city), locale), item.title ? pageName(item.title, item.path, site) : null), sub: ago(locale, item.at, now) };
    }
  }
}

/** Where a feed sentence's bold name goes, filled in by `runs`. */
const NAME = "\u0001";

function runs(sentence: string, name: string | null): FeedRun[] {
  if (name === null || !sentence.includes(NAME)) return [{ text: sentence }];
  const [before = "", after = ""] = sentence.split(NAME);
  return [{ text: before }, { text: name, strong: true }, { text: after }].filter((run) => run.text !== "");
}

/** A feed sentence as HTML, its name in `<b>`. */
function runsHtml(text: readonly FeedRun[]): string {
  return text.map((run) => (run.strong ? `<b>${escapeHtml(run.text)}</b>` : escapeHtml(run.text))).join("");
}

const FEED_ROW_PX = 48;
const FEED_VISIBLE = 3;
/** Seconds each item holds before the list moves up by one. */
const FEED_HOLD_SECONDS = 3;

/**
 * The feed as a message list moving up: three rows show, and every few seconds the list slides up
 * one row, the next item rising in from below and the top one fading out under the mask, looping
 * through the items. Three or fewer items stand still.
 */
function feedTicker(items: readonly FeedItem[], showCity: boolean, site: WidgetPayload["site"], options: RenderOptions): string {
  const rows = items.map((item) => feedRow(item, showCity, site, options));
  if (items.length <= FEED_VISIBLE) return `<div class="ticker still"><div class="track">${rows.join("")}</div></div>`;
  const n = items.length;
  const name = `tly-feed-${n}`;
  const frames = Array.from({ length: n }, (_, index) => {
    const start = (index / n) * 100;
    const hold = ((index + 0.82) / n) * 100;
    return `${start.toFixed(2)}%,${hold.toFixed(2)}%{transform:translateY(-${index * FEED_ROW_PX}px)}`;
  }).join("");
  const keyframes = `@keyframes ${name}{${frames}100%{transform:translateY(-${n * FEED_ROW_PX}px)}}`;
  const track = [...rows, ...rows.slice(0, FEED_VISIBLE)].join("");
  return `<style>${keyframes}</style><div class="ticker"><div class="track" style="animation:${name} ${n * FEED_HOLD_SECONDS}s cubic-bezier(.6,0,.2,1) infinite">${track}</div></div>`;
}

function feedRow(item: FeedItem, showCity: boolean, site: WidgetPayload["site"], options: RenderOptions): string {
  const parts = feedParts(item, showCity, options.locale, options.now, site);
  return `<div class="row"><span class="ic">${"char" in parts.icon ? escapeHtml(parts.icon.char) : feedIconSvg(parts.icon, `width="13" height="13"`)}</span><div>${runsHtml(parts.text)}<small>${escapeHtml(parts.sub)}</small></div></div>`;
}

/**
 * Puts who did it into a sentence: "台中的顧客買了…" with a city, or "有顧客買了…" without one. The
 * sentence holds a \0 where the city goes; without a city the phrase around it gives way to `who`.
 */
function withWho(sentence: string, who: string, hasCity: boolean, locale: WidgetLocale): string {
  if (hasCity) return sentence.replace("\u0000", who);
  if (locale !== "en") return sentence.replace(/^\u0000的(顧客|訪客|顾客|访客)/, who);
  return sentence.replace(/^Someone in \u0000/, who);
}

function sparkline(series: readonly number[]): string {
  if (series.length < 2) return "";
  const max = Math.max(1, ...series);
  const points = series.map((value, index) => `${((index / (series.length - 1)) * 240).toFixed(1)} ${(44 - (value / max) * 38).toFixed(1)}`);
  const line = `M${points.join(" L")}`;
  return `<svg class="spark" viewBox="0 0 240 46" preserveAspectRatio="none"><path d="${line} V46 H0Z" class="area"/><path d="${line}" class="line"/></svg>`;
}

let landCache: readonly (readonly [number, number])[] | undefined;

function renderMap(payload: Extract<WidgetPayload, { kind: "map" }>, options: Drawing): string {
  const locale = options.locale;
  const { data } = payload;
  const range = payload.options.range;
  if (!data.world) {
    const titleKey: TextKey = range === "today" ? "taiwanToday" : range === "7d" ? "taiwan7d" : "taiwan30d";
    const dots = data.cities
      .map((city, index) => {
        const known = TAIWAN_CITIES[city.name];
        if (!known) return "";
        const [x, y] = toTaiwanBox(known.at[0], known.at[1]);
        const r = (1.6 + city.share * 3).toFixed(1);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>${index < 3 ? `<circle class="blip" style="animation-delay:${index * 0.8}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>` : ""}`;
      })
      .join("");
    const list = payload.options.ranking ? data.cities.slice(0, 4).map((city) => `<div>${escapeHtml(cityLabel(locale, city.name))}<span>${percent(city.share)}</span></div>`).join("") : "";
    return `<div class="card map tw"><svg viewBox="0 0 100 160"><path class="land" d="${TAIWAN_PATH}"/><g class="pts">${dots}</g></svg><div><div class="head">${t(locale, titleKey)}</div><div class="list">${list}</div></div>${foot(options, " wide")}</div>`;
  }
  landCache ??= landCells();
  const cell = 2;
  const width = GRID.cols * cell;
  const height = GRID.rows * cell;
  const land = landCache.map(([col, row]) => `<circle cx="${col * cell + 1}" cy="${row * cell + 1}" r="0.62"/>`).join("");
  const blips = data.countries
    .slice(0, 8)
    .map((country, index) => {
      const centroid = COUNTRY_CENTROIDS[country.code];
      if (!centroid) return "";
      const [gx, gy] = toGrid(centroid[0], centroid[1]);
      const x = (gx * cell).toFixed(1);
      const y = (gy * cell).toFixed(1);
      const r = (1.3 + Math.sqrt(country.share) * 2.6).toFixed(1);
      return `<circle cx="${x}" cy="${y}" r="${r}"/><circle class="blip" style="animation-delay:${(index * 0.6) % 2.4}s" cx="${x}" cy="${y}" r="${r}"/>`;
    })
    .join("");
  const titleKey: TextKey = range === "today" ? "mapToday" : range === "7d" ? "map7d" : "map30d";
  const list = payload.options.ranking && data.countries.length > 0 ? `<div class="rank">${data.countries.slice(0, 4).map((country) => `<span>${escapeHtml(countryLabel(locale, country.code))} <em>${percent(country.share)}</em></span>`).join("")}</div>` : "";
  // No visitors yet: the world map alone, without a "0 countries" title.
  const title = data.countries.length > 0 ? `<div class="head">${t(locale, titleKey, { n: data.countryCount })}</div>` : "";
  return `<div class="card map world">${title}<svg viewBox="0 0 ${width} ${height}"><g class="land">${land}</g><g class="pts">${blips}</g></svg>${list}${foot(options)}</div>`;
}

function renderHeatmap(payload: Extract<WidgetPayload, { kind: "heatmap" }>, options: Drawing): string {
  const locale = options.locale;
  const { data } = payload;
  const level = heatLevels(data.days);
  const first = new Date(Date.parse(`${data.end}T00:00:00Z`) - (data.days.length - 1) * 86_400_000);
  const pad = (first.getUTCDay() + 6) % 7;
  const cells = [...Array.from({ length: pad }, () => `<i class="pad"></i>`), ...data.days.map((value) => `<i class="l${level(value)}"></i>`)].join("");
  const metric: Record<string, TextKey> = { visits: "heatVisits", visitors: "heatVisitors", orders: "heatOrders" };
  const titleKey: TextKey = payload.options.range === "year" ? "heatThisYear" : payload.options.range === "26w" ? "heat26w" : "heatYear";
  const title = escapeHtml(t(locale, titleKey, { site: payload.site.name, n: "\u0001", metric: t(locale, metric[payload.options.metric]!) })).replace("\u0001", `<b>${number(locale, data.total)}</b>`);
  const peak = data.peakWeekStart ? `<span class="muted">${t(locale, "peakWeek", { date: formatDay(locale, data.peakWeekStart) })}</span>` : "";
  return `<div class="card heat"><div class="head spread"><span>${title}</span></div><div class="grid">${cells}</div>${foot(options, " spread", peak)}</div>`;
}

/**
 * A heatmap cell's level, 0 to 4, by the quartiles of the days that had any: one spike day (a launch,
 * today) would otherwise leave every other day in the palest color.
 */
export function heatLevels(days: readonly number[]): (value: number) => number {
  const sorted = days.filter((value) => value > 0).sort((a, b) => a - b);
  const at = (fraction: number) => sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))] ?? 0;
  const cuts = [at(0.25), at(0.5), at(0.75)];
  return (value) => (value <= 0 ? 0 : value <= cuts[0]! ? 1 : value <= cuts[1]! ? 2 : value <= cuts[2]! ? 3 : 4);
}

export function formatDay(locale: WidgetLocale, date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return locale !== "en" ? `${month} 月 ${day} 日` : new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** The widget styles, for the shadow root. `--accent` comes from the payload; `.dark` follows the page. */
export const WIDGET_CSS = `
:host{all:initial;display:block}
.tly{--bg:#fff;--ink:#1c1b19;--ink2:#3a3833;--mute:#5f5c55;--faint:#8c8981;--line:#eceae5;--well:#eeece7;--shadow:0 0 0 1px rgba(28,27,25,.08),0 6px 18px -8px rgba(28,27,25,.16);--acc:var(--accent);font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC",sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}.tly:lang(zh-Hans){font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans SC","PingFang SC",sans-serif}
.tly.dark{--bg:#25272b;--ink:#f4f2ee;--ink2:#e4e1da;--mute:#c2bfb7;--faint:#9a978f;--line:#393b40;--well:#34363b;--shadow:0 0 0 1px rgba(255,255,255,.08),0 6px 18px -8px rgba(0,0,0,.5);--acc:color-mix(in srgb,var(--accent) 62%,#fff)}
.tly *{box-sizing:border-box}
.card{background:var(--bg);border-radius:12px;box-shadow:var(--shadow);padding:14px 16px 12px;max-width:100%}
.tly.bare .card{background:none;border-radius:0;box-shadow:none;padding:0}
.head{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:500;color:var(--mute)}
.spread{justify-content:space-between;gap:12px}
.muted{color:var(--faint);font-weight:400}
.dot{position:relative;display:inline-block;width:7px;height:7px;border-radius:50%;background:#2fa36b;flex:none}
.dot:after{content:"";position:absolute;inset:-4px;border-radius:50%;background:#2fa36b;opacity:.3;animation:tly-pulse 1.8s ease-out infinite}
@keyframes tly-pulse{0%{transform:scale(.4);opacity:.5}100%{transform:scale(1.6);opacity:0}}
.foot{display:flex;align-items:center;margin-top:8px}
.by{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--faint);text-decoration:none}
.by img{width:12px;height:12px;border-radius:3px}
.online{display:inline-grid;justify-items:center;gap:8px}
.pill{display:inline-flex;align-items:center;gap:9px;height:36px;padding:0 15px 0 13px;border-radius:999px;font-size:13px;white-space:nowrap}
.pill b{font-weight:600}
.pulse{width:300px}
.big{display:flex;align-items:baseline;gap:8px;margin:4px 0 10px}
.big b{font-size:28px;font-weight:600;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.big span{font-size:12px;color:var(--mute)}
.bars{display:flex;align-items:flex-end;gap:3px;height:64px}
.bars i{flex:1;border-radius:2px 2px 0 0;background:color-mix(in srgb,var(--acc) 32%,var(--bg))}
.bars i.now{background:var(--acc)}
.dark .bars i{background:color-mix(in srgb,var(--acc) 48%,var(--bg))}
.dark .bars i.now{background:var(--acc)}
.map.world{width:300px}
.map svg{display:block;width:100%;height:auto;margin:10px 0 8px}
.map .land{fill:color-mix(in srgb,var(--acc) 30%,var(--bg))}
.map .pts{fill:var(--acc)}
.blip{animation:tly-blip 2.4s ease-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes tly-blip{0%{transform:scale(.3);opacity:.9}100%{transform:scale(2.8);opacity:0}}
.rank{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--ink2)}
.rank em{font-style:normal;color:var(--faint)}
.map.tw{display:grid;grid-template-columns:92px 1fr;gap:16px;align-items:center;width:300px}
.map.tw svg{width:92px;margin:0}
.map.tw .land{fill:color-mix(in srgb,var(--acc) 9%,var(--bg));stroke:color-mix(in srgb,var(--acc) 28%,var(--bg));stroke-width:1.2;stroke-linejoin:round}
.map.tw .head{margin-bottom:10px}
.list{display:grid;gap:7px;font-size:12.5px}
.list div{display:flex;justify-content:space-between}
.list span{color:var(--faint)}
.foot.wide{grid-column:1/-1;margin-top:-4px}
.dash{width:440px}
.metrics{display:grid;gap:8px;margin-top:10px}
.metrics small{display:block;font-size:10.5px;color:var(--mute)}
.metrics b{font-size:17px;font-weight:600;font-variant-numeric:tabular-nums}
.spark{display:block;width:100%;height:46px;margin-top:8px}
.spark .area{fill:var(--acc);fill-opacity:.1}
.spark .line{fill:none;stroke:var(--acc);stroke-width:1.6}
.feed{width:300px}
.ticker{box-sizing:content-box;height:144px;margin-top:0;padding-top:10px;overflow:hidden;mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.35) 10px,#000 22px);-webkit-mask-image:linear-gradient(180deg,transparent 0,rgba(0,0,0,.35) 10px,#000 22px)}
.ticker.still{mask-image:none;-webkit-mask-image:none}
.track{will-change:transform}
@media (prefers-reduced-motion:reduce){.track{animation:none!important}}
.row{display:flex;gap:10px;align-items:flex-start;height:48px;font-size:12px;color:var(--ink2);line-height:1.4}
.row>div{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row b{font-weight:600;color:var(--ink)}
.row small{display:block;margin-top:3px;font-size:10.5px;color:var(--faint)}
.ic{flex:none;display:grid;place-items:center;width:22px;height:22px;border-radius:6px;font-size:10.5px;font-weight:600;background:color-mix(in srgb,var(--acc) 12%,var(--bg));color:var(--acc)}
.empty{margin:4px 0;font-size:12px}
.summary{width:272px}
.total{font-size:36px;font-weight:600;letter-spacing:-.03em;line-height:1;margin-top:12px;color:var(--acc);font-variant-numeric:tabular-nums}
.unit{font-size:12px;margin-top:6px}
.highlights{display:grid;grid-template-columns:1fr 1fr;gap:10px 6px;margin-top:16px;padding-top:12px;border-top:1px solid var(--line)}
.highlights b{display:block;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.highlights small{font-size:11px;color:var(--faint)}
.heat{width:560px;max-width:100%}
.heat .head{color:var(--ink2)}
.heat .head b{font-weight:600;color:var(--ink)}
.heat .grid{display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,8px);gap:2px;margin:12px 0 2px;overflow:hidden}
.heat .grid i{width:8px;height:8px;border-radius:2px;background:var(--well)}
.heat .grid i.pad{background:none}
.heat .grid .l1{background:color-mix(in srgb,var(--acc) 24%,var(--well))}
.heat .grid .l2{background:color-mix(in srgb,var(--acc) 50%,var(--well))}
.heat .grid .l3{background:color-mix(in srgb,var(--acc) 76%,var(--well))}
.heat .grid .l4{background:var(--acc)}
.heat .foot .muted{font-size:10.5px;margin-left:auto}
`;
