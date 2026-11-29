import { COUNTRY_CENTROIDS, GRID, landCells, TAIWAN_CITIES, TAIWAN_PATH, toGrid, toTaiwanBox } from "./geo.js";
import { cityLabel, compactMoney, countryLabel, escapeHtml, feedIconSvg, feedParts, pageName, formatDay, heatLevels, number, percent, t, type FeedRun, type WidgetLocale, type WidgetTextKey } from "./render.js";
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
  /** The site's avatar as a data URL, for the same reason; without one the card shows its initial. */
  readonly siteImageDataUrl?: string | undefined;
}

const CJK_FONTS: Readonly<Record<WidgetLocale, string>> = {
  "zh-TW": "'PingFang TC','Noto Sans TC','Microsoft JhengHei'",
  "zh-CN": "'PingFang SC','Noto Sans SC','Microsoft YaHei'",
  en: "'PingFang TC','Noto Sans TC','Microsoft JhengHei'",
};
const INK = "#1C1B19";
const MUTE = "#6B6860";
const FAINT = "#A3A098";
const PAD = 76;
/** The type scale, in px on the 1080 card: big numbers stay big, everything around them reads on a phone. */
const SIZE = { site: 44, label: 46, sub: 38, foot: 32, hero: 168 } as const;
const BASELINE_FOOT = SHARE_SIZE - PAD;

function text(x: number, y: number, value: string, attrs: string): string {
  return `<text x="${x}" y="${y}" ${attrs}>${escapeHtml(value)}</text>`;
}

function mix(accent: string, amount: number, base = "#FFFFFF"): string {
  const parse = (hex: string) => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  const [a, b] = [parse(accent), parse(base)];
  return `#${a.map((value, index) => Math.round(value * amount + b[index]! * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
}

/** A label over or under a number: lighter than the text, so the number leads. */
const LABEL = "#8A877F";
const label = (x: number, y: number, value: string, extra = "") => text(x, y, value, `fill="${LABEL}" font-size="${SIZE.label}"${extra}`);
const sub = (x: number, y: number, value: string, extra = "") => text(x, y, value, `fill="${FAINT}" font-size="${SIZE.sub}"${extra}`);
const hero = (x: number, y: number, value: string, size: number = SIZE.hero, fill = INK, extra = "") =>
  text(x, y, value, `fill="${fill}" font-size="${size}" font-weight="600" letter-spacing="${(-size * 0.03).toFixed(1)}"${extra}`);

export function shareCardSvg(payload: WidgetPayload, options: ShareCardOptions): string {
  const locale = options.locale;
  const accent = payload.accent;
  const centered = payload.kind === "online";
  const initial = [...payload.site.name.trim()][0] ?? "T";
  const chip = 64;
  const nameWidth = [...payload.site.name].reduce((sum, char) => sum + (char.charCodeAt(0) > 255 ? SIZE.site : SIZE.site * 0.58), 0);
  const chipX = centered ? Math.round((SHARE_SIZE - (chip + 20 + nameWidth)) / 2) : PAD;
  const chipShape = `x="${chipX}" y="${PAD}" width="${chip}" height="${chip}" rx="16"`;
  const avatar = options.siteImageDataUrl
    ? `<clipPath id="site-avatar"><rect ${chipShape}/></clipPath><image href="${options.siteImageDataUrl}" x="${chipX}" y="${PAD}" width="${chip}" height="${chip}" preserveAspectRatio="xMidYMid slice" clip-path="url(#site-avatar)"/><rect ${chipShape} fill="none" stroke="${INK}" stroke-opacity="0.06" stroke-width="2"/>`
    : `<rect ${chipShape} fill="${INK}"/>${text(chipX + chip / 2, PAD + 44, initial, `fill="#F4EDE2" font-size="32" font-weight="700" text-anchor="middle"`)}`;
  const site = `<g>${avatar}${text(chipX + chip + 20, PAD + 47, payload.site.name, `fill="${INK}" font-size="${SIZE.site}" font-weight="500"`)}</g>`;
  const image = options.markDataUrl ? `<image href="${options.markDataUrl}" x="${SHARE_SIZE - PAD - 150}" y="${BASELINE_FOOT - 30}" width="38" height="38"/>` : "";
  const mark = payload.mark === false ? "" : `${image}${text(SHARE_SIZE - PAD, BASELINE_FOOT, "Tallyo", `fill="${FAINT}" font-size="${SIZE.foot}" font-weight="500" text-anchor="end"`)}`;
  const footer = `${text(PAD, BASELINE_FOOT, payload.site.domain, `fill="${FAINT}" font-size="${SIZE.foot}"`)}${mark}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_SIZE}" height="${SHARE_SIZE}" viewBox="0 0 ${SHARE_SIZE} ${SHARE_SIZE}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',${CJK_FONTS[locale]},sans-serif">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(accent, 0.08)}"/><stop offset="0.65" stop-color="#FFFFFF"/></linearGradient></defs>
<rect width="${SHARE_SIZE}" height="${SHARE_SIZE}" fill="url(#bg)"/>
${site}
${body(payload, locale, options.now, accent)}
${footer}
</svg>`;
}

function rangeText(locale: WidgetLocale, range: string): string {
  return t(locale, range === "7d" ? "range7d" : range === "90d" ? "range90d" : range === "year" ? "rangeYear" : "range30d");
}

function body(payload: WidgetPayload, locale: WidgetLocale, now: Date, accent: string): string {
  const right = SHARE_SIZE - PAD;
  const width = SHARE_SIZE - 2 * PAD;
  switch (payload.kind) {
    case "online": {
      const center = SHARE_SIZE / 2;
      const caption = t(locale, "browsingNow");
      return `${hero(center, 600, number(locale, payload.data.visitors), 260, INK, ` text-anchor="middle"`)}${text(center, 690, caption, `fill="${MUTE}" font-size="54" text-anchor="middle"`)}`;
    }
    case "pulse": {
      const { total, buckets } = payload.data;
      const max = Math.max(1, ...buckets);
      const gap = 8;
      const bar = (width - gap * (buckets.length - 1)) / buckets.length;
      const bars = buckets
        .map((value, index) => {
          const height = Math.max(10, (value / max) * 300);
          return `<rect x="${(PAD + index * (bar + gap)).toFixed(1)}" y="${(900 - height).toFixed(1)}" width="${bar.toFixed(1)}" height="${height.toFixed(1)}" rx="5" fill="${index === buckets.length - 1 ? accent : mix(accent, 0.32)}"/>`;
        })
        .join("");
      const unit = t(locale, payload.options.metric === "views" ? "views" : "visitors");
      return `${label(PAD, 262, t(locale, payload.options.range === "30m" ? "last30m" : "last24h"))}${hero(PAD, 448, number(locale, total))}${label(PAD, 534, unit)}${bars}`;
    }
    case "map":
      return mapBody(payload, locale, accent);
    case "dashboard": {
      const { values, currency, series } = payload.data;
      const names: Record<string, WidgetTextKey> = { visitors: "metricVisitors", orders: "metricOrders", revenue: "metricRevenue", conversion: "metricConversion", pageviews: "metricPageviews" };
      const shown = payload.options.metrics.slice(0, 3);
      const column = width / Math.max(shown.length, 1);
      const size = shown.length >= 3 ? 80 : 108;
      const cells = shown
        .map((metric, index) => {
          const value = values[metric];
          const display = value === null || value === undefined ? "-" : metric === "revenue" ? compactMoney(locale, value, currency) : metric === "conversion" ? `${(value * 100).toFixed(1)}%` : number(locale, value);
          const x = PAD + index * column;
          return `${label(x, 290, t(locale, names[metric]!))}${hero(x, 290 + size + 34, display, size)}`;
        })
        .join("");
      return `${sub(right, PAD + 45, rangeText(locale, payload.options.range), ` text-anchor="end"`)}${cells}${spark(series, accent, PAD, 520, width, 380)}`;
    }
    case "feed": {
      if (payload.data.items.length === 0) return `${label(PAD, 262, t(locale, "feedTitle"))}${sub(PAD, 360, t(locale, "feedEmpty"))}`;
      let y = 320;
      const rows = payload.data.items.slice(0, 3).map((item) => {
        const parts = feedParts(item, payload.options.city, locale, now, payload.site);
        const lines = wrapRuns(parts.text, 48, width - 136, 2);
        const row = `<rect x="${PAD}" y="${y}" width="104" height="104" rx="26" fill="${mix(accent, 0.12)}"/>${"char" in parts.icon ? text(PAD + 52, y + 66, parts.icon.char, `fill="${accent}" font-size="44" font-weight="600" text-anchor="middle"`) : feedIconSvg(parts.icon, `x="${PAD + 24}" y="${y + 24}" width="56" height="56" color="${accent}"`)}${lines.map((line, index) => `<text x="${PAD + 136}" y="${y + 46 + index * 60}" fill="${INK}" font-size="48" font-weight="500">${line.map((run) => (run.strong ? `<tspan font-weight="700">${escapeHtml(run.text)}</tspan>` : escapeHtml(run.text))).join("")}</text>`).join("")}${sub(PAD + 136, y + 46 + lines.length * 60 - 8, parts.sub)}`;
        y += Math.max(104, lines.length * 60 + 52) + 48;
        return row;
      });
      return `${label(PAD, 262, t(locale, "feedTitle"))}${rows.join("")}`;
    }
    case "summary": {
      const { data } = payload;
      const units: Record<string, WidgetTextKey> = { visitors: "summaryVisitors", pageviews: "summaryPageviews", orders: "summaryOrders" };
      const captions: Record<string, WidgetTextKey> = { city: "topCity", source: "topSource", hour: "topHour", page: "topPage" };
      const highlights = payload.options.highlights
        .map((key) => ({ key, value: key === "city" ? (data.city ? cityLabel(locale, data.city) : null) : key === "source" ? data.source : key === "hour" ? (data.hour === null ? null : t(locale, "hourValue", { h: data.hour })) : data.page === null ? null : pageName(data.pageTitle, data.page, payload.site) }))
        .filter((entry): entry is { key: (typeof entry)["key"]; value: string } => entry.value !== null)
        .slice(0, 4);
      const top = highlights.length > 2 ? 666 : 730;
      const cells = highlights
        .map((entry, index) => {
          const x = PAD + (index % 2) * (width / 2);
          const y = top + 80 + Math.floor(index / 2) * 130;
          const lines = wrap(entry.value, 54, width / 2 - 24, 2);
          return `${lines.map((line, row) => text(x, y + row * 62, line, `fill="${INK}" font-size="54" font-weight="600"`)).join("")}${sub(x, y + (lines.length - 1) * 62 + 64, t(locale, captions[entry.key]!))}`;
        })
        .join("");
      const divider = highlights.length ? `<rect x="${PAD}" y="${top}" width="${width}" height="2" fill="#ECEAE5"/>` : "";
      return `${label(PAD, 262, rangeText(locale, payload.options.range))}${hero(PAD, 478, number(locale, data.total), 190, accent)}${label(PAD, 566, t(locale, units[payload.options.metric]!))}${divider}${cells}`;
    }
    case "heatmap": {
      const { data } = payload;
      const levelOf = heatLevels(data.days);
      const weeks = Math.ceil(data.days.length / 7) + 1;
      const first = new Date(Date.parse(`${data.end}T00:00:00Z`) - (data.days.length - 1) * 86_400_000);
      const pad = (first.getUTCDay() + 6) % 7;
      const size = Math.floor((width - (weeks - 1) * 4) / weeks);
      const levels = [mix(accent, 0.08, "#EEECE7"), mix(accent, 0.24, "#EEECE7"), mix(accent, 0.5, "#EEECE7"), mix(accent, 0.76, "#EEECE7"), accent];
      const cells = data.days
        .map((value, index) => {
          const slot = index + pad;
          return `<rect x="${PAD + Math.floor(slot / 7) * (size + 4)}" y="${620 + (slot % 7) * (size + 4)}" width="${size}" height="${size}" rx="${Math.max(2, size / 4)}" fill="${levels[levelOf(value)]}"/>`;
        })
        .join("");
      const metrics: Record<string, WidgetTextKey> = { visits: "heatVisits", visitors: "heatVisitors", orders: "heatOrders" };
      const lead = t(locale, ({ "1y": "lead1y", year: "leadYear", "26w": "lead26w" } as const)[payload.options.range]);
      const peak = data.peakWeekStart ? sub(PAD, 620 + 7 * (size + 4) + 70, t(locale, "peakWeek", { date: formatDay(locale, data.peakWeekStart) })) : "";
      return `${label(PAD, 262, lead)}${hero(PAD, 448, number(locale, data.total))}${label(PAD, 534, t(locale, metrics[payload.options.metric]!))}${cells}${peak}`;
    }
  }
}

/** A glyph's width in em, roughly: CJK and full-width forms are square, Latin is narrower. */
function glyphWidth(char: string): number {
  return char.charCodeAt(0) > 0x2e80 ? 1 : /[A-Z0-9]/.test(char) ? 0.62 : 0.52;
}

/** Breaks text into lines that fit `width` at `size`, at most `max` lines, the last one ending in … when cut. */
export function wrap(value: string, size: number, width: number, max: number): string[] {
  return wrapRuns([{ text: value }], size, width, max).map((line) => line.map((run) => run.text).join(""));
}

/** `wrap` for runs of text, each line keeping which of its characters are bold. */
function wrapRuns(value: readonly FeedRun[], size: number, width: number, max: number): FeedRun[][] {
  type Glyph = { readonly char: string; readonly strong: boolean };
  const lines: Glyph[][] = [];
  let line: Glyph[] = [];
  let used = 0;
  for (const glyph of value.flatMap((run) => [...run.text].map((char) => ({ char, strong: run.strong === true })))) {
    if (line.length === 0 && glyph.char === " ") continue;
    const advance = glyphWidth(glyph.char) * size;
    if (used + advance > width && line.length > 0) {
      lines.push(line);
      line = [];
      used = 0;
      if (lines.length === max) break;
      if (glyph.char === " ") continue;
    }
    line.push(glyph);
    used += advance;
  }
  if (lines.length < max) {
    if (line.length > 0) lines.push(line);
  } else {
    const last = lines[max - 1]!;
    lines[max - 1] = [...last.slice(0, -1), { char: "…", strong: last.at(-1)!.strong }];
  }
  return lines.map((glyphs) =>
    glyphs.reduce<FeedRun[]>((merged, { char, strong }) => {
      const previous = merged.at(-1);
      if (previous && (previous.strong === true) === strong) merged[merged.length - 1] = { ...previous, text: previous.text + char };
      else merged.push({ text: char, strong });
      return merged;
    }, []),
  );
}

function spark(series: readonly number[], accent: string, x: number, y: number, width: number, height: number): string {
  if (series.length < 2) return "";
  const max = Math.max(1, ...series);
  const points = series.map((value, index) => `${(x + (index / (series.length - 1)) * width).toFixed(1)} ${(y + height - (value / max) * (height - 20)).toFixed(1)}`);
  const line = `M${points.join(" L")}`;
  return `<path d="${line} L${x + width} ${y + height} L${x} ${y + height}Z" fill="${accent}" fill-opacity="0.1"/><path d="${line}" fill="none" stroke="${accent}" stroke-width="6" stroke-linejoin="round"/>`;
}

function mapBody(payload: Extract<WidgetPayload, { kind: "map" }>, locale: WidgetLocale, accent: string): string {
  const { data } = payload;
  const range = payload.options.range;
  if (!data.world) {
    const scale = 3.6;
    const ox = 110;
    const oy = 230;
    const dots = data.cities
      .map((city) => {
        const known = TAIWAN_CITIES[city.name];
        if (!known) return "";
        const [x, y] = toTaiwanBox(known.at[0], known.at[1]);
        return `<circle cx="${(ox + x * scale).toFixed(1)}" cy="${(oy + y * scale).toFixed(1)}" r="${(9 + city.share * 16).toFixed(1)}" fill="${accent}"/>`;
      })
      .join("");
    const titleKey: WidgetTextKey = range === "today" ? "taiwanToday" : range === "7d" ? "taiwan7d" : "taiwan30d";
    const list = payload.options.ranking
      ? data.cities
          .slice(0, 4)
          .map((city, index) => `${text(560, 430 + index * 110, cityLabel(locale, city.name), `fill="${INK}" font-size="54" font-weight="500"`)}${text(SHARE_SIZE - PAD, 430 + index * 110, percent(city.share), `fill="${FAINT}" font-size="48" text-anchor="end"`)}`)
          .join("")
      : "";
    return `<g transform="translate(${ox} ${oy}) scale(${scale})"><path d="${TAIWAN_PATH}" fill="${mix(accent, 0.09)}" stroke="${mix(accent, 0.28)}" stroke-width="1.2" stroke-linejoin="round"/></g>${dots}${label(560, 320, t(locale, titleKey))}${list}`;
  }
  const cell = (SHARE_SIZE - 2 * PAD) / GRID.cols;
  const oy = 320;
  const land = landCells()
    .map(([col, row]) => `<circle cx="${(PAD + col * cell + cell / 2).toFixed(1)}" cy="${(oy + row * cell + cell / 2).toFixed(1)}" r="${(cell * 0.34).toFixed(2)}"/>`)
    .join("");
  const blips = data.countries
    .slice(0, 8)
    .map((country) => {
      const centroid = COUNTRY_CENTROIDS[country.code];
      if (!centroid) return "";
      const [gx, gy] = toGrid(centroid[0], centroid[1]);
      return `<circle cx="${(PAD + gx * cell).toFixed(1)}" cy="${(oy + gy * cell).toFixed(1)}" r="${(8 + Math.sqrt(country.share) * 16).toFixed(1)}"/>`;
    })
    .join("");
  const titleKey: WidgetTextKey = range === "today" ? "mapToday" : range === "7d" ? "map7d" : "map30d";
  const rank = payload.options.ranking
    ? data.countries
        .slice(0, 4)
        .map((country, index) => {
          const x = PAD + index * ((SHARE_SIZE - 2 * PAD) / 4);
          return `${text(x, 790, countryLabel(locale, country.code), `fill="${INK}" font-size="46" font-weight="500"`)}${sub(x, 845, percent(country.share))}`;
        })
        .join("")
    : "";
  const title = data.countries.length > 0 ? label(PAD, 262, t(locale, titleKey, { n: data.countryCount })) : "";
  return `${title}<g fill="${mix(accent, 0.3)}">${land}</g><g fill="${accent}">${blips}</g>${rank}`;
}
