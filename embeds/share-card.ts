import { COUNTRY_CENTROIDS, GRID, landCells, TAIWAN_CITIES, TAIWAN_PATH, toGrid, toTaiwanBox } from "./geo.js";
import { cityLabel, compactMoney, countryLabel, escapeHtml, feedParts, formatDay, heatLevels, number, percent, t, type WidgetLocale, type WidgetTextKey } from "./render.js";
import type { WidgetPayload } from "./types.js";

/**
 * The 1:1 card a widget is shared to social media as: an SVG, 1080 px square, that the browser
 * draws into a PNG. System fonts only (an SVG drawn into a canvas loads no web fonts). The site's
 * name is on every card; the online card centers it, as its content is centered.
 */

export const SHARE_SIZE = 1080;

export interface ShareCardOptions {
  readonly locale: WidgetLocale;
  readonly now: Date;
  /** The Tallyo mark as a data URL: an image drawn into a canvas must not come from another origin. */
  readonly markDataUrl?: string | undefined;
}

const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif`;
const INK = "#1C1B19";
const MUTE = "#6B6860";
const FAINT = "#A3A098";
const PAD = 80;

function text(x: number, y: number, value: string, attrs: string): string {
  return `<text x="${x}" y="${y}" ${attrs}>${escapeHtml(value)}</text>`;
}

function mix(accent: string, amount: number, base = "#FFFFFF"): string {
  const parse = (hex: string) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  const [a, b] = [parse(accent), parse(base)];
  return `#${a.map((value, index) => Math.round(value * amount + b[index]! * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
}

export function shareCardSvg(payload: WidgetPayload, options: ShareCardOptions): string {
  const locale = options.locale;
  const accent = payload.accent;
  const centered = payload.kind === "online";
  const initial = [...payload.site.name.trim()][0] ?? "T";
  const chipX = centered ? SHARE_SIZE / 2 : PAD;
  const site = centered
    ? `<g><rect x="${chipX - 160}" y="${PAD - 6}" width="56" height="56" rx="14" fill="${INK}"/>${text(chipX - 132, PAD + 32, initial, `fill="#F4EDE2" font-size="28" font-weight="700" text-anchor="middle"`)}${text(chipX - 88, PAD + 33, payload.site.name, `fill="${INK}" font-size="32" font-weight="600"`)}</g>`
    : `<g><rect x="${PAD}" y="${PAD - 6}" width="56" height="56" rx="14" fill="${INK}"/>${text(PAD + 28, PAD + 32, initial, `fill="#F4EDE2" font-size="28" font-weight="700" text-anchor="middle"`)}${text(PAD + 76, PAD + 33, payload.site.name, `fill="${INK}" font-size="32" font-weight="600"`)}</g>`;
  const mark = options.markDataUrl ? `<image href="${options.markDataUrl}" x="${SHARE_SIZE - PAD - 128}" y="${SHARE_SIZE - PAD - 26}" width="32" height="32"/>` : "";
  const footer = `${text(PAD, SHARE_SIZE - PAD, payload.site.domain, `fill="${FAINT}" font-size="26"`)}${mark}${text(SHARE_SIZE - PAD, SHARE_SIZE - PAD, "Tallyo", `fill="${FAINT}" font-size="26" text-anchor="end"`)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_SIZE}" height="${SHARE_SIZE}" viewBox="0 0 ${SHARE_SIZE} ${SHARE_SIZE}" font-family="${FONT}">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(accent, 0.08)}"/><stop offset="0.65" stop-color="#FFFFFF"/></linearGradient></defs>
<rect width="${SHARE_SIZE}" height="${SHARE_SIZE}" fill="url(#bg)"/>
${site}
${body(payload, locale, options.now, accent)}
${footer}
</svg>`;
}

function body(payload: WidgetPayload, locale: WidgetLocale, now: Date, accent: string): string {
  switch (payload.kind) {
    case "online": {
      const center = SHARE_SIZE / 2;
      const label = locale === "zh-TW" ? "名訪客正在逛" : "visitors browsing now";
      return `${text(center, 600, number(locale, payload.data.visitors), `fill="${INK}" font-size="260" font-weight="600" letter-spacing="-8" text-anchor="middle"`)}${text(center, 690, label, `fill="${MUTE}" font-size="40" text-anchor="middle"`)}`;
    }
    case "pulse": {
      const { total, buckets } = payload.data;
      const max = Math.max(1, ...buckets);
      const width = SHARE_SIZE - 2 * PAD;
      const gap = 8;
      const barWidth = (width - gap * (buckets.length - 1)) / buckets.length;
      const bars = buckets
        .map((value, index) => {
          const height = Math.max(10, (value / max) * 300);
          return `<rect x="${(PAD + index * (barWidth + gap)).toFixed(1)}" y="${(880 - height).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${height.toFixed(1)}" rx="5" fill="${index === buckets.length - 1 ? accent : mix(accent, 0.32)}"/>`;
        })
        .join("");
      const label = t(locale, payload.options.range === "30m" ? "last30m" : "last24h");
      const unit = t(locale, payload.options.metric === "views" ? "views" : "visitors");
      return `${text(PAD, 300, label, `fill="${MUTE}" font-size="34"`)}${text(PAD, 440, number(locale, total), `fill="${INK}" font-size="150" font-weight="600" letter-spacing="-4"`)}${text(PAD, 500, unit, `fill="${MUTE}" font-size="36"`)}${bars}`;
    }
    case "map":
      return mapBody(payload, locale, accent);
    case "dashboard": {
      const { values, currency, series } = payload.data;
      const label: Record<string, WidgetTextKey> = { visitors: "metricVisitors", orders: "metricOrders", revenue: "metricRevenue", conversion: "metricConversion", pageviews: "metricPageviews" };
      const shown = payload.options.metrics.slice(0, 3);
      const column = (SHARE_SIZE - 2 * PAD) / Math.max(shown.length, 1);
      const cells = shown
        .map((metric, index) => {
          const value = values[metric];
          const display = value === null || value === undefined ? "-" : metric === "revenue" ? compactMoney(locale, value, currency) : metric === "conversion" ? `${(value * 100).toFixed(1)}%` : number(locale, value);
          const x = PAD + index * column;
          return `${text(x, 290, t(locale, label[metric]!), `fill="${MUTE}" font-size="30"`)}${text(x, 380, display, `fill="${INK}" font-size="76" font-weight="600" letter-spacing="-2"`)}`;
        })
        .join("");
      const range = t(locale, payload.options.range === "7d" ? "range7d" : payload.options.range === "90d" ? "range90d" : "range30d");
      return `${cells}${spark(series, accent, PAD, 520, SHARE_SIZE - 2 * PAD, 300)}${text(SHARE_SIZE - PAD, PAD + 33, range, `fill="${FAINT}" font-size="28" text-anchor="end"`)}`;
    }
    case "feed": {
      const rows = payload.data.items.slice(0, 3).map((item, index) => {
        const parts = feedParts(item, payload.options.city, locale, now);
        const y = 330 + index * 150;
        return `<rect x="${PAD}" y="${y - 50}" width="76" height="76" rx="18" fill="${mix(accent, 0.12)}"/>${text(PAD + 38, y + 0, parts.icon, `fill="${accent}" font-size="30" font-weight="600" text-anchor="middle"`)}${text(PAD + 104, y - 10, clip(parts.text, 22), `fill="${INK}" font-size="34"`)}${text(PAD + 104, y + 32, parts.sub, `fill="${FAINT}" font-size="26"`)}`;
      });
      return `${text(PAD, 230, t(locale, "feedTitle"), `fill="${MUTE}" font-size="32"`)}${rows.join("")}`;
    }
    case "summary": {
      const { data } = payload;
      const unit: Record<string, WidgetTextKey> = { visitors: "summaryVisitors", pageviews: "summaryPageviews", orders: "summaryOrders" };
      const range = t(locale, payload.options.range === "year" ? "rangeYear" : payload.options.range === "7d" ? "range7d" : "range30d");
      const caption: Record<string, WidgetTextKey> = { city: "topCity", source: "topSource", hour: "topHour", page: "topPage" };
      const highlights = payload.options.highlights
        .map((key) => ({ key, value: key === "city" ? (data.city ? cityLabel(locale, data.city) : null) : key === "source" ? data.source : key === "hour" ? (data.hour === null ? null : t(locale, "hourValue", { h: data.hour })) : data.page }))
        .filter((entry): entry is { key: (typeof entry)["key"]; value: string } => entry.value !== null)
        .slice(0, 4);
      const cells = highlights
        .map((entry, index) => {
          const x = PAD + (index % 2) * 460;
          const y = 760 + Math.floor(index / 2) * 100;
          return `${text(x, y, clip(entry.value, 14), `fill="${INK}" font-size="38" font-weight="600"`)}${text(x, y + 40, t(locale, caption[entry.key]!), `fill="${FAINT}" font-size="26"`)}`;
        })
        .join("");
      const divider = highlights.length ? `<rect x="${PAD}" y="680" width="${SHARE_SIZE - 2 * PAD}" height="2" fill="#ECEAE5"/>` : "";
      return `${text(PAD, 270, range, `fill="${MUTE}" font-size="34"`)}${text(PAD, 470, number(locale, data.total), `fill="${accent}" font-size="200" font-weight="600" letter-spacing="-6"`)}${text(PAD, 550, t(locale, unit[payload.options.metric]!), `fill="${MUTE}" font-size="36"`)}${divider}${cells}`;
    }
    case "heatmap": {
      const { data } = payload;
      const levelOf = heatLevels(data.days);
      const weeks = Math.ceil(data.days.length / 7) + 1;
      const first = new Date(Date.parse(`${data.end}T00:00:00Z`) - (data.days.length - 1) * 86_400_000);
      const pad = (first.getUTCDay() + 6) % 7;
      const size = Math.floor((SHARE_SIZE - 2 * PAD - (weeks - 1) * 3) / weeks);
      const levels = [mix(accent, 0.08, "#EEECE7"), mix(accent, 0.24, "#EEECE7"), mix(accent, 0.5, "#EEECE7"), mix(accent, 0.76, "#EEECE7"), accent];
      const cells = data.days
        .map((value, index) => {
          const slot = index + pad;
          const level = levelOf(value);
          return `<rect x="${PAD + Math.floor(slot / 7) * (size + 3)}" y="${640 + (slot % 7) * (size + 3)}" width="${size}" height="${size}" rx="${Math.max(1, size / 4)}" fill="${levels[level]}"/>`;
        })
        .join("");
      const metric: Record<string, WidgetTextKey> = { visits: "heatVisits", visitors: "heatVisitors", orders: "heatOrders" };
      const lead = locale === "zh-TW" ? { "1y": "過去一年，有", year: "今年，有", "26w": "過去 26 週，有" }[payload.options.range] : { "1y": "In the past year", year: "This year", "26w": "In 26 weeks" }[payload.options.range];
      const peak = data.peakWeekStart ? text(PAD, 940, t(locale, "peakWeek", { date: formatDay(locale, data.peakWeekStart) }), `fill="${FAINT}" font-size="26"`) : "";
      return `${text(PAD, 280, lead, `fill="${MUTE}" font-size="34"`)}${text(PAD, 430, number(locale, data.total), `fill="${INK}" font-size="150" font-weight="600" letter-spacing="-4"`)}${text(PAD, 500, t(locale, metric[payload.options.metric]!), `fill="${MUTE}" font-size="34"`)}${cells}${peak}`;
    }
  }
}

function clip(value: string, length: number): string {
  const chars = [...value];
  return chars.length > length ? `${chars.slice(0, length - 1).join("")}…` : value;
}

function spark(series: readonly number[], accent: string, x: number, y: number, width: number, height: number): string {
  if (series.length < 2) return "";
  const max = Math.max(1, ...series);
  const points = series.map((value, index) => `${(x + (index / (series.length - 1)) * width).toFixed(1)} ${(y + height - (value / max) * (height - 20)).toFixed(1)}`);
  const line = `M${points.join(" L")}`;
  return `<path d="${line} L${x + width} ${y + height} L${x} ${y + height}Z" fill="${accent}" fill-opacity="0.1"/><path d="${line}" fill="none" stroke="${accent}" stroke-width="5" stroke-linejoin="round"/>`;
}

function mapBody(payload: Extract<WidgetPayload, { kind: "map" }>, locale: WidgetLocale, accent: string): string {
  const { data } = payload;
  const range = payload.options.range;
  if (!data.world) {
    const scale = 3.2;
    const ox = 140;
    const oy = 230;
    const dots = data.cities
      .map((city) => {
        const known = TAIWAN_CITIES[city.name];
        if (!known) return "";
        const [x, y] = toTaiwanBox(known.at[0], known.at[1]);
        return `<circle cx="${(ox + x * scale).toFixed(1)}" cy="${(oy + y * scale).toFixed(1)}" r="${(8 + city.share * 14).toFixed(1)}" fill="${accent}"/>`;
      })
      .join("");
    const titleKey: WidgetTextKey = range === "today" ? "taiwanToday" : range === "7d" ? "taiwan7d" : "taiwan30d";
    const list = payload.options.ranking
      ? data.cities
          .slice(0, 4)
          .map((city, index) => `${text(560, 420 + index * 90, cityLabel(locale, city.name), `fill="${INK}" font-size="40"`)}${text(SHARE_SIZE - PAD, 420 + index * 90, percent(city.share), `fill="${FAINT}" font-size="36" text-anchor="end"`)}`)
          .join("")
      : "";
    return `<g transform="translate(${ox} ${oy}) scale(${scale})"><path d="${TAIWAN_PATH}" fill="${mix(accent, 0.09)}" stroke="${mix(accent, 0.28)}" stroke-width="1.2" stroke-linejoin="round"/></g>${dots}${text(560, 320, t(locale, titleKey), `fill="${MUTE}" font-size="34"`)}${list}`;
  }
  const cell = (SHARE_SIZE - 2 * PAD) / GRID.cols;
  const oy = 330;
  const land = landCells()
    .map(([col, row]) => `<circle cx="${(PAD + col * cell + cell / 2).toFixed(1)}" cy="${(oy + row * cell + cell / 2).toFixed(1)}" r="${(cell * 0.32).toFixed(2)}"/>`)
    .join("");
  const blips = data.countries
    .slice(0, 8)
    .map((country) => {
      const centroid = COUNTRY_CENTROIDS[country.code];
      if (!centroid) return "";
      const [gx, gy] = toGrid(centroid[0], centroid[1]);
      return `<circle cx="${(PAD + gx * cell).toFixed(1)}" cy="${(oy + gy * cell).toFixed(1)}" r="${(6 + Math.sqrt(country.share) * 14).toFixed(1)}"/>`;
    })
    .join("");
  const titleKey: WidgetTextKey = range === "today" ? "mapToday" : range === "7d" ? "map7d" : "map30d";
  const rank = payload.options.ranking
    ? data.countries
        .slice(0, 4)
        .map((country, index) => text(PAD + index * 230, 880, `${countryLabel(locale, country.code)} ${percent(country.share)}`, `fill="${INK}" font-size="32"`))
        .join("")
    : "";
  return `${text(PAD, 260, t(locale, titleKey, { n: data.countryCount }), `fill="${MUTE}" font-size="34"`)}<g fill="${mix(accent, 0.3)}">${land}</g><g fill="${accent}">${blips}</g>${rank}`;
}
