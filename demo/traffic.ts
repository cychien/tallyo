import type { BrowserPayload, EdgeSiteConfig, Geo } from "../ingest/index.js";
import { DEMO_CH_ID, DEMO_CURRENCY } from "./identity.js";

/**
 * The demo store's visitors, as the browser script would send them. Pure and deterministic: every
 * visit, id and amount is derived from a hash of the minute it starts in, so any window can be
 * generated again with the same event ids, and writing it twice stores it once.
 *
 * Traffic follows Taipei's day (the city has no DST, so local time is UTC+8), a week's rhythm,
 * slow growth, and a calendar of campaigns; visitors return, carts get abandoned, and a source's
 * intent shapes how often its visits buy.
 */

export const DEMO_HOSTNAME = "demo.gettallyo.com";
export const DEMO_PUBLIC_KEY = "pk_tallyodemo";

export const DEMO_EVENTS = {
  addToCart: "add_to_cart",
  beginCheckout: "begin_checkout",
  purchase: "purchase",
  signUp: "sign_up",
  newsletter: "newsletter_signup",
} as const;

export const DEMO_EDGE_CONFIG: EdgeSiteConfig = {
  v: 1,
  chId: DEMO_CH_ID,
  currency: DEMO_CURRENCY,
  collecting: true,
  excludedIps: [],
  excludedHostnames: [],
  unwantedReferrers: [],
  ingestSecretHashes: [],
};

/** One request the script would have made: a payload, when it arrived, and the edge's view of its sender. */
export interface DemoRequest {
  readonly payload: BrowserPayload;
  readonly receivedAt: Date;
  readonly geo: Geo;
  readonly userAgent: string;
}

/** Visits last at most this long, so a window needs the visits that started this much before it. */
export const MAX_VISIT_MS = 45 * 60_000;

/** The requests carrying every event whose time is in `(from, to]`. */
export function demoRequests(from: Date, to: Date): DemoRequest[] {
  const start = from.getTime();
  const end = to.getTime();
  const requests: DemoRequest[] = [];
  for (let minute = Math.floor((start - MAX_VISIT_MS) / MINUTE); minute <= Math.floor(end / MINUTE); minute++) {
    const count = visitsIn(minute);
    for (let index = 0; index < count; index++) {
      const visit = visitAt(minute, index);
      const events = visit.events.filter((event) => event.at > start && event.at <= end);
      for (let first = 0; first < events.length; first += MAX_EVENTS_PER_REQUEST) {
        requests.push(requestOf(visit, events.slice(first, first + MAX_EVENTS_PER_REQUEST)));
      }
    }
  }
  return requests;
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const TAIPEI_OFFSET_MS = 8 * 3_600_000;
const MAX_EVENTS_PER_REQUEST = 20;
/** Sessions a day at the anchor, before the week, the calendar and noise. */
const BASE_SESSIONS_PER_DAY = 2_100;
const GROWTH_ANCHOR_DAY = Date.UTC(2026, 10, 1) / DAY;

// --- randomness ---------------------------------------------------------------------------

function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

interface Random {
  (): number;
  int(below: number): number;
  pick<T>(items: readonly T[]): T;
  weighted<T>(items: readonly (readonly [T, number])[]): T;
  chance(p: number): boolean;
}

function random(key: string): Random {
  let state = hash32(key);
  const next = (() => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  }) as Random;
  next.int = (below) => Math.floor(next() * below);
  next.pick = (items) => items[next.int(items.length)]!;
  next.weighted = (items) => {
    const total = items.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = next() * total;
    for (const [item, weight] of items) {
      roll -= weight;
      if (roll < 0) return item;
    }
    return items[items.length - 1]![0];
  };
  next.chance = (p) => next() < p;
  return next;
}

/** A UUIDv7, as the script mints, with the random bits taken from `key`. */
function uuidv7(at: number, key: string): string {
  const r = random(key);
  const hex = (value: number, digits: number) => Math.floor(value).toString(16).padStart(digits, "0");
  const time = hex(at, 12);
  const randomHex = (digits: number) => Array.from({ length: digits }, () => hex(r.int(16), 1)).join("");
  return `${time.slice(0, 8)}-${time.slice(8)}-7${randomHex(3)}-${hex(8 + r.int(4), 1)}${randomHex(3)}-${randomHex(12)}`;
}

/** Median `median` ms, spread like reading times are. */
function dwell(r: Random, median: number): number {
  const normal = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  return Math.round(Math.min(median * 8, Math.max(2_000, median * Math.exp(0.8 * normal))));
}

// --- how many visits ----------------------------------------------------------------------

/** Share of a day's sessions in each local hour, peaking after dinner. */
const HOURLY = [0.55, 0.35, 0.22, 0.15, 0.12, 0.14, 0.25, 0.5, 0.75, 0.9, 0.95, 1, 1.15, 1.05, 0.95, 0.95, 0.95, 1, 1.05, 1.2, 1.45, 1.6, 1.5, 1.05];
const HOURLY_MEAN = HOURLY.reduce((sum, value) => sum + value, 0) / 24;
/** Sunday first. */
const WEEKDAY = [1.06, 1, 1, 0.98, 1.02, 0.95, 0.88];
const LUNAR_NEW_YEAR = ["2025-01-29", "2026-02-17", "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03"];

interface Day {
  readonly date: string;
  readonly volume: number;
  readonly campaign: string | null;
  readonly boost: Readonly<Partial<Record<SourceKey, number>>>;
}

const days = new Map<number, Day>();

function dayOf(localDay: number): Day {
  let day = days.get(localDay);
  if (day) return day;
  const date = new Date(localDay * DAY);
  const iso = date.toISOString().slice(0, 10);
  const month = date.getUTCMonth() + 1;
  const dayOfMonth = date.getUTCDate();
  const r = random(`day:${localDay}`);
  let volume = WEEKDAY[date.getUTCDay()]! * (1 + 0.45 * Math.tanh((localDay - GROWTH_ANCHOR_DAY) / 420)) * (0.92 + 0.16 * r());
  let campaign: string | null = null;
  let boost: Day["boost"] = {};
  const yyyymm = iso.slice(0, 7).replace("-", "");
  if (month === 11 && dayOfMonth === 11) {
    volume *= 2.6;
    campaign = "double11";
    boost = { igPaid: 3, line: 2.5, email: 2.5, googleAds: 2 };
  } else if (month === 11 && (dayOfMonth === 10 || dayOfMonth === 12)) {
    volume *= 1.4;
    campaign = "double11";
    boost = { igPaid: 2, line: 1.8, email: 1.5 };
  } else if (month === 12 && dayOfMonth === 12) {
    volume *= 1.8;
    campaign = "double12";
    boost = { igPaid: 2.5, line: 2, email: 2 };
  } else if (month === 6 && dayOfMonth === 18) {
    volume *= 1.4;
    campaign = "mid_year_sale";
    boost = { igPaid: 2, line: 2 };
  } else if (dayOfMonth === 15) {
    volume *= 1.25;
    campaign = "member_day";
    boost = { line: 3, email: 3 };
  } else if (date.getUTCDay() === 2 && dayOfMonth <= 7) {
    volume *= 1.3;
    campaign = `new_arrivals_${yyyymm}`;
    boost = { igOrganic: 2, igPaid: 2.2 };
  }
  if (month === 12 && dayOfMonth <= 24) volume *= 1.15;
  for (const newYear of LUNAR_NEW_YEAR) {
    const offset = localDay - Date.parse(`${newYear}T00:00:00Z`) / DAY;
    if (offset >= -2 && offset <= 4) volume *= 0.72;
  }
  day = { date: iso, volume, campaign, boost };
  if (days.size > 4_000) days.clear();
  days.set(localDay, day);
  return day;
}

function localDayOf(minute: number): number {
  return Math.floor((minute * MINUTE + TAIPEI_OFFSET_MS) / DAY);
}

function visitsIn(minute: number): number {
  const local = minute * MINUTE + TAIPEI_OFFSET_MS;
  const hours = (local % DAY) / 3_600_000;
  const hour = Math.floor(hours);
  const blend = hours - hour;
  const shape = (HOURLY[hour]! * (1 - blend) + HOURLY[(hour + 1) % 24]! * blend) / HOURLY_MEAN;
  const lambda = (BASE_SESSIONS_PER_DAY / 1440) * shape * dayOf(localDayOf(minute)).volume;
  const r = random(`n:${minute}`);
  const limit = Math.exp(-lambda);
  let count = 0;
  for (let product = r(); product > limit; product *= r()) count++;
  return count;
}

// --- where visits come from ---------------------------------------------------------------

type SourceKey =
  | "google"
  | "yahoo"
  | "bing"
  | "googleAds"
  | "igOrganic"
  | "igPaid"
  | "facebook"
  | "line"
  | "threads"
  | "dcard"
  | "ptt"
  | "youtube"
  | "chatgpt"
  | "email"
  | "referral"
  | "direct";

type Device = "iphone" | "android" | "mac" | "windows";
type App = "instagram" | "facebook" | "line" | null;

interface Entry {
  readonly referrer: string;
  readonly query: string;
  readonly landing: string;
  readonly app: App;
}

interface Source {
  readonly weight: number;
  /** How likely a visit from here is to buy, relative to the average. */
  readonly intent: number;
  readonly returning: number;
  readonly entry: (r: Random, day: Day) => Entry;
}

const PRODUCTS = [
  { slug: "ceramic-mug", category: "kitchen", price: 680, weight: 14, terms: ["陶瓷馬克杯", "手作馬克杯"] },
  { slug: "linen-towel", category: "bath", price: 420, weight: 12, terms: ["亞麻毛巾", "快乾毛巾 推薦"] },
  { slug: "hinoki-soap", category: "bath", price: 280, weight: 11, terms: ["檜木手工皂", "天然手工皂"] },
  { slug: "glass-teapot", category: "kitchen", price: 1_280, weight: 9, terms: ["玻璃茶壺", "耐熱玻璃茶壺"] },
  { slug: "wool-blanket", category: "bedroom", price: 2_480, weight: 8, terms: ["羊毛毯", "保暖毯子 推薦"] },
  { slug: "aroma-stone", category: "bedroom", price: 890, weight: 8, terms: ["擴香石", "擴香石 精油"] },
  { slug: "cast-iron-pan", category: "kitchen", price: 1_680, weight: 7, terms: ["鑄鐵鍋", "鑄鐵平底鍋"] },
  { slug: "olive-board", category: "kitchen", price: 1_180, weight: 6, terms: ["橄欖木砧板", "木頭砧板"] },
  { slug: "cotton-pajamas", category: "bedroom", price: 1_980, weight: 6, terms: ["純棉睡衣", "睡衣 女"] },
  { slug: "bamboo-tray", category: "living", price: 560, weight: 5, terms: ["竹托盤", "托盤 日式"] },
  { slug: "pothos-pot", category: "living", price: 450, weight: 5, terms: ["黃金葛盆栽", "室內盆栽"] },
  { slug: "tea-gift-box", category: "gifts", price: 1_580, weight: 4, terms: ["茶葉禮盒", "伴手禮 茶"] },
  { slug: "brass-lamp", category: "living", price: 3_280, weight: 3, terms: ["黃銅檯燈", "床頭燈"] },
  { slug: "kids-cutlery", category: "kitchen", price: 720, weight: 2, terms: ["兒童餐具", "幼兒學習餐具"] },
] as const;
type Product = (typeof PRODUCTS)[number];

const COLLECTIONS = ["new-arrivals", "kitchen", "bath", "bedroom", "living", "gifts"] as const;
const JOURNAL = ["linen-care", "small-apartment-storage", "gift-guide", "morning-tea", "plant-care-101", "cast-iron-seasoning"] as const;
const INFO_PAGES = ["/pages/about", "/pages/faq", "/pages/shipping"] as const;

/** What people typed into a search engine before landing on each kind of page. */
const BRAND_TERMS = ["森森選物", "森森選物 評價", "小森生活 選物"] as const;
const COLLECTION_TERMS: Readonly<Record<(typeof COLLECTIONS)[number], readonly string[]>> = {
  "new-arrivals": ["選物店 新品", "生活選物"],
  kitchen: ["質感廚房用品", "北歐風餐具"],
  bath: ["浴室用品 推薦", "天然沐浴用品"],
  bedroom: ["臥室佈置", "寢具 推薦"],
  living: ["居家佈置 小物", "客廳擺飾"],
  gifts: ["交換禮物 推薦", "質感送禮"],
};
const JOURNAL_TERMS: Readonly<Record<(typeof JOURNAL)[number], readonly string[]>> = {
  "linen-care": ["亞麻 洗滌 保養"],
  "small-apartment-storage": ["小坪數 收納"],
  "gift-guide": ["生日禮物 推薦"],
  "morning-tea": ["玻璃茶壺 泡茶"],
  "plant-care-101": ["室內植物 照顧"],
  "cast-iron-seasoning": ["鑄鐵鍋 開鍋"],
};

const productPath = (product: Product) => `/products/${product.slug}`;
const anyProduct = (r: Random) => r.weighted(PRODUCTS.map((product) => [product, product.weight] as const));
const anyCollection = (r: Random) => `/collections/${r.weighted(COLLECTIONS.map((name, i) => [name, i === 0 ? 3 : 2] as const))}`;
const anyJournal = (r: Random) => `/journal/${r.pick(JOURNAL)}`;
const campaignOf = (day: Day, fallback: string) => day.campaign ?? fallback;
const tagged = (params: Record<string, string>) => `?${new URLSearchParams(params).toString()}`;
const clickId = (r: Random) => Array.from({ length: 22 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"[r.int(64)]).join("");

const SOURCES: Readonly<Record<SourceKey, Source>> = {
  google: {
    weight: 19,
    intent: 0.9,
    returning: 0.25,
    entry: (r) => ({
      referrer: r.chance(0.35) ? "https://www.google.com.tw/" : "https://www.google.com/",
      query: "",
      landing: r.weighted([[anyJournal(r), 45], [productPath(anyProduct(r)), 40], ["/", 15]]),
      app: null,
    }),
  },
  yahoo: { weight: 3, intent: 1, returning: 0.3, entry: (r) => ({ referrer: "https://tw.search.yahoo.com/", query: "", landing: r.chance(0.6) ? productPath(anyProduct(r)) : "/", app: null }) },
  bing: { weight: 1, intent: 1, returning: 0.25, entry: (r) => ({ referrer: "https://www.bing.com/", query: "", landing: r.chance(0.5) ? anyJournal(r) : productPath(anyProduct(r)), app: null }) },
  googleAds: {
    weight: 6,
    intent: 1.2,
    returning: 0.15,
    entry: (r, day) => {
      const shopping = r.chance(0.55);
      const product = anyProduct(r);
      return {
        referrer: "https://www.google.com/",
        query: tagged({ utm_source: "google", utm_medium: "cpc", utm_campaign: shopping ? "shopping_all" : campaignOf(day, "brand_search"), gclid: clickId(r) }),
        landing: shopping ? productPath(product) : r.chance(0.5) ? "/" : anyCollection(r),
        app: null,
      };
    },
  },
  igOrganic: {
    weight: 13,
    intent: 1,
    returning: 0.3,
    entry: (r, day) =>
      r.chance(0.5)
        ? { referrer: "https://l.instagram.com/", query: "", landing: "/", app: "instagram" }
        : {
            referrer: "",
            query: tagged({ utm_source: "instagram", utm_medium: "social", utm_campaign: campaignOf(day, r.pick(["bio_link", "story", "reels"])) }),
            landing: r.chance(0.6) ? productPath(anyProduct(r)) : anyCollection(r),
            app: "instagram",
          },
  },
  igPaid: {
    weight: 7,
    intent: 0.95,
    returning: 0.12,
    entry: (r, day) => ({
      referrer: "",
      query: tagged({ utm_source: "instagram", utm_medium: "paid_social", utm_campaign: campaignOf(day, r.pick(["always_on", "retargeting", "gift_guide"])), utm_content: r.pick(["carousel", "reel_15s", "story"]), fbclid: clickId(r) }),
      landing: r.chance(0.7) ? productPath(anyProduct(r)) : "/collections/new-arrivals",
      app: "instagram",
    }),
  },
  facebook: {
    weight: 7,
    intent: 0.8,
    returning: 0.3,
    entry: (r) => ({ referrer: r.chance(0.6) ? "https://m.facebook.com/" : "https://l.facebook.com/", query: tagged({ fbclid: clickId(r) }), landing: r.chance(0.5) ? productPath(anyProduct(r)) : anyJournal(r), app: r.chance(0.6) ? "facebook" : null }),
  },
  line: {
    weight: 12,
    intent: 1.8,
    returning: 0.55,
    entry: (r, day) => ({
      referrer: "",
      query: tagged({ utm_source: "line", utm_medium: "message", utm_campaign: campaignOf(day, "line_oa_weekly") }),
      landing: r.chance(0.55) ? anyCollection(r) : productPath(anyProduct(r)),
      app: "line",
    }),
  },
  threads: { weight: 3, intent: 0.7, returning: 0.2, entry: (r) => ({ referrer: "https://www.threads.net/", query: "", landing: productPath(anyProduct(r)), app: "instagram" }) },
  dcard: { weight: 4, intent: 0.5, returning: 0.15, entry: (r) => ({ referrer: "https://www.dcard.tw/", query: "", landing: r.chance(0.6) ? productPath(anyProduct(r)) : anyJournal(r), app: null }) },
  ptt: { weight: 1, intent: 0.6, returning: 0.15, entry: (r) => ({ referrer: "https://www.ptt.cc/", query: "", landing: productPath(anyProduct(r)), app: null }) },
  youtube: { weight: 2, intent: 0.6, returning: 0.15, entry: (r) => ({ referrer: "https://www.youtube.com/", query: "", landing: productPath(anyProduct(r)), app: null }) },
  chatgpt: { weight: 1.5, intent: 1.3, returning: 0.1, entry: (r) => ({ referrer: "https://chatgpt.com/", query: "", landing: r.chance(0.6) ? productPath(anyProduct(r)) : anyJournal(r), app: null }) },
  email: {
    weight: 3,
    intent: 2.2,
    returning: 0.75,
    entry: (r, day) => ({
      referrer: "",
      query: tagged({ utm_source: "newsletter", utm_medium: "email", utm_campaign: campaignOf(day, `edm_${day.date.slice(0, 7).replace("-", "")}`) }),
      landing: r.chance(0.6) ? anyCollection(r) : productPath(anyProduct(r)),
      app: null,
    }),
  },
  referral: {
    weight: 2,
    intent: 1,
    returning: 0.2,
    entry: (r) => ({ referrer: r.pick(["https://womany.net/", "https://www.pinkoi.com/", "https://www.mobile01.com/", "https://vocus.cc/"]), query: "", landing: productPath(anyProduct(r)), app: null }),
  },
  direct: { weight: 15.5, intent: 1.5, returning: 0.6, entry: (r) => ({ referrer: "", query: "", landing: r.chance(0.7) ? "/" : productPath(anyProduct(r)), app: null }) },
};

const SOURCE_KEYS = Object.keys(SOURCES) as SourceKey[];

function searchTermFor(r: Random, landing: string): string {
  const [, section = "", slug = ""] = landing.split("/");
  const terms =
    section === "products" ? PRODUCTS.find((product) => product.slug === slug)?.terms
    : section === "collections" ? COLLECTION_TERMS[slug as (typeof COLLECTIONS)[number]]
    : section === "journal" ? JOURNAL_TERMS[slug as (typeof JOURNAL)[number]]
    : undefined;
  return r.pick(terms ?? BRAND_TERMS);
}

/**
 * The search a visit came from, where it would be known: an ad's keyword in utm_term, or the query a
 * Yahoo or Bing referrer still carries. Drawn from its own random so the rest of a visit stays as it was.
 */
function withSearchTerm(source: SourceKey, entry: Entry, r: Random): Entry {
  if (source === "googleAds") return { ...entry, query: `${entry.query}&${new URLSearchParams({ utm_term: searchTermFor(r, entry.landing) })}` };
  if (source === "yahoo" && r.chance(0.7)) return { ...entry, referrer: `https://tw.search.yahoo.com/search?${new URLSearchParams({ p: searchTermFor(r, entry.landing) })}` };
  if (source === "bing" && r.chance(0.5)) return { ...entry, referrer: `https://www.bing.com/search?${new URLSearchParams({ q: searchTermFor(r, entry.landing) })}` };
  return entry;
}

// --- who visits ---------------------------------------------------------------------------

const PLACES: readonly (readonly [Geo, number])[] = [
  [{ country: "TW", region: "TW-TPE", city: "Taipei" }, 28],
  [{ country: "TW", region: "TW-NWT", city: "New Taipei" }, 18],
  [{ country: "TW", region: "TW-TXG", city: "Taichung" }, 13],
  [{ country: "TW", region: "TW-KHH", city: "Kaohsiung" }, 10],
  [{ country: "TW", region: "TW-TAO", city: "Taoyuan" }, 9],
  [{ country: "TW", region: "TW-TNN", city: "Tainan" }, 6],
  [{ country: "TW", region: "TW-HSZ", city: "Hsinchu" }, 4],
  [{ country: "TW", region: "TW-CHA", city: "Changhua" }, 2],
  [{ country: "TW", region: "TW-ILA", city: "Yilan" }, 1.5],
  [{ country: "TW", region: "TW-KEE", city: "Keelung" }, 1.5],
  [{ country: "HK", region: "", city: "Hong Kong" }, 2],
  [{ country: "MY", region: "MY-14", city: "Kuala Lumpur" }, 1],
  [{ country: "JP", region: "JP-13", city: "Tokyo" }, 1],
  [{ country: "US", region: "US-CA", city: "Los Angeles" }, 1],
  [{ country: "SG", region: "", city: "Singapore" }, 1],
];

const BROWSERS: Readonly<Record<Device, string>> = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

const IN_APP: Readonly<Record<Exclude<App, null>, (device: Device) => string>> = {
  instagram: (device) => `${BROWSERS[device === "android" ? "android" : "iphone"]} Instagram 356.0.0.30.83`,
  facebook: (device) => `${BROWSERS[device === "android" ? "android" : "iphone"]} [FBAN/FBIOS;FBAV/489.0.0.47.106]`,
  line: (device) => `${BROWSERS[device === "android" ? "android" : "iphone"]} Line/14.19.1`,
};

interface Visitor {
  readonly key: string;
  readonly geo: Geo;
  readonly device: Device;
  readonly loyal: boolean;
}

function visitorOf(key: string): Visitor {
  const r = random(`who:${key}`);
  return {
    key,
    geo: r.weighted(PLACES),
    device: r.weighted<Device>([["iphone", 46], ["android", 26], ["mac", 16], ["windows", 12]]),
    loyal: r.chance(0.2),
  };
}

interface Head {
  readonly source: SourceKey;
  readonly visitorKey: string;
}

/** A visit's source and visitor, cheap to compute on its own, since a returning visit asks for an earlier one's. */
function headAt(minute: number, index: number, depth = 0): Head {
  const r = random(`v:${minute}:${index}`);
  const day = dayOf(localDayOf(minute));
  const source = r.weighted(SOURCE_KEYS.map((key) => [key, SOURCES[key].weight * (day.boost[key] ?? 1)] as const));
  const fresh = `${minute}.${index}`;
  if (depth >= 6 || !r.chance(SOURCES[source].returning)) return { source, visitorKey: fresh };
  const back = Math.min(90, Math.ceil(-Math.log(1 - r()) * 12));
  for (let attempt = 0; attempt < 4; attempt++) {
    const earlier = minute - back * 1440 + Math.round((r() - 0.5) * 720) - attempt * 37;
    const count = visitsIn(earlier);
    if (count > 0) return { source, visitorKey: headAt(earlier, r.int(count), depth + 1).visitorKey };
  }
  return { source, visitorKey: fresh };
}

// --- what a visit does --------------------------------------------------------------------

interface VisitEvent {
  readonly at: number;
  readonly name: string;
  readonly path: string;
  readonly properties?: Readonly<Record<string, string | number | boolean>>;
  readonly revenue?: { readonly order_id: string; readonly amount: number; readonly currency: "TWD" };
}

interface Visit {
  readonly key: string;
  readonly visitor: Visitor;
  readonly userAgent: string;
  readonly sessionId: string;
  readonly distinctId: string;
  readonly entry: { readonly referrer: string; readonly landing: string };
  readonly landingQuery: string;
  readonly events: readonly VisitEvent[];
}

const visits = new Map<string, Visit>();

function visitAt(minute: number, index: number): Visit {
  const key = `${minute}:${index}`;
  const cached = visits.get(key);
  if (cached) return cached;
  const head = headAt(minute, index);
  const visitor = visitorOf(head.visitorKey);
  const day = dayOf(localDayOf(minute));
  const source = SOURCES[head.source];
  const r = random(`plan:${key}`);
  const entry = withSearchTerm(head.source, source.entry(r, day), random(`term:${key}`));
  const start = minute * MINUTE + r.int(MINUTE);
  const returning = head.visitorKey !== `${minute}.${index}`;
  const intent = source.intent * (returning ? 1.6 : 1) * (visitor.loyal ? 1.4 : 1) * (day.campaign === "double11" ? 1.5 : 1);
  const events = planVisit(r, start, entry.landing, intent, key, day);
  const userAgent = entry.app ? IN_APP[entry.app](visitor.device) : BROWSERS[visitor.device];
  const visit: Visit = {
    key,
    visitor,
    userAgent,
    sessionId: uuidv7(start, `session:${key}`),
    distinctId: uuidv7(Number(head.visitorKey.split(".")[0]) * MINUTE, `visitor:${head.visitorKey}`),
    entry: { referrer: entry.referrer, landing: `${entry.landing}${entry.query}` },
    landingQuery: entry.query,
    events,
  };
  if (visits.size > 20_000) visits.clear();
  visits.set(key, visit);
  return visit;
}

function planVisit(r: Random, start: number, landing: string, intent: number, key: string, day: Day): VisitEvent[] {
  const events: VisitEvent[] = [];
  let at = start;
  const view = (path: string) => events.push({ at, name: "$pageview", path });
  const act = (name: string, path: string, properties?: VisitEvent["properties"], revenue?: VisitEvent["revenue"]) =>
    events.push({ at: (at += 1_000 + r.int(4_000)), name, path, ...(properties ? { properties } : {}), ...(revenue ? { revenue } : {}) });
  const advance = (median: number) => (at += dwell(r, median));

  let path = landing;
  view(path);
  const cart: Product[] = [];
  let wantsToBuy = false;
  let browsing = r.chance(0.58) ? 1 + Math.min(14, Math.floor(-Math.log(1 - r()) * 2.6)) : 0;
  while (browsing-- > 0) {
    advance(35_000);
    const product = PRODUCTS.find((candidate) => path === productPath(candidate));
    if (product && !wantsToBuy && r.chance(Math.min(0.5, 0.02 * intent))) {
      wantsToBuy = true;
      cart.push(product);
      act(DEMO_EVENTS.addToCart, path, { product: product.slug, category: product.category, price: product.price });
      if (r.chance(0.3)) {
        const extra = anyProduct(r);
        view((path = productPath(extra)));
        advance(20_000);
        if (extra !== product) {
          cart.push(extra);
          act(DEMO_EVENTS.addToCart, path, { product: extra.slug, category: extra.category, price: extra.price });
        }
      }
      break;
    }
    if (path.startsWith("/journal/") && r.chance(0.04)) act(DEMO_EVENTS.newsletter, path, { placement: "article_footer" });
    path = nextPage(r, path);
    view(path);
  }

  if (!wantsToBuy && r.chance(0.008)) act(DEMO_EVENTS.newsletter, path, { placement: "popup" });
  if (!wantsToBuy && r.chance(0.012 * intent)) {
    advance(15_000);
    view("/account/register");
    advance(40_000);
    act(DEMO_EVENTS.signUp, "/account/register", { method: r.chance(0.6) ? "line" : r.chance(0.6) ? "google" : "email" });
  }
  if (!wantsToBuy) return events;

  advance(12_000);
  view("/cart");
  if (!r.chance(0.6)) return events;
  advance(25_000);
  const total = cart.reduce((sum, product) => sum + product.price, 0);
  act(DEMO_EVENTS.beginCheckout, "/cart", { items: cart.length, value: total });
  view("/checkout");
  if (r.chance(0.3)) {
    advance(30_000);
    view("/account/register");
    advance(30_000);
    act(DEMO_EVENTS.signUp, "/account/register", { method: r.chance(0.7) ? "line" : "email" });
    view("/checkout");
  }
  advance(60_000);
  if (!r.chance(0.64)) return events;
  view("/checkout/payment");
  advance(45_000);
  const discount = day.campaign === "double11" || day.campaign === "double12" ? 0.85 : day.campaign === "member_day" ? 0.9 : 1;
  const amount = Math.round(total * discount) + (total >= 1_500 ? 0 : 80);
  const orderId = `MS${day.date.replace(/-/g, "").slice(2)}${hash32(`order:${key}`).toString(36).toUpperCase().padStart(7, "0").slice(0, 7)}`;
  act(DEMO_EVENTS.purchase, "/checkout/payment", { items: cart.length, payment: r.weighted([["credit_card", 55], ["line_pay", 25], ["atm", 10], ["cod", 10]]) }, { order_id: orderId, amount, currency: "TWD" });
  view("/checkout/complete");
  return events;
}

function nextPage(r: Random, from: string): string {
  if (from === "/" || from.startsWith("/pages/")) return r.weighted([[anyCollection(r), 45], [productPath(anyProduct(r)), 40], [anyJournal(r), 8], [r.pick(INFO_PAGES), 7]]);
  if (from.startsWith("/collections/")) return r.chance(0.85) ? productPath(anyProduct(r)) : anyCollection(r);
  if (from.startsWith("/journal/")) return r.chance(0.7) ? productPath(anyProduct(r)) : r.chance(0.5) ? anyJournal(r) : "/";
  return r.weighted([[productPath(anyProduct(r)), 55], [anyCollection(r), 20], ["/", 12], [r.pick(INFO_PAGES), 8], [anyJournal(r), 5]]);
}

function requestOf(visit: Visit, events: readonly VisitEvent[]): DemoRequest {
  const receivedAt = events[events.length - 1]!.at;
  const first = visit.events[0]!.at;
  return {
    receivedAt: new Date(receivedAt),
    geo: visit.visitor.geo,
    userAgent: visit.userAgent,
    payload: {
      v: 1,
      site: DEMO_PUBLIC_KEY,
      now: receivedAt,
      events: events.map((event) => ({
        id: uuidv7(event.at, `event:${visit.key}:${visit.events.indexOf(event)}`),
        ts: event.at,
        name: event.name,
        url: `https://${DEMO_HOSTNAME}${event.path}${event.at === first && event.name === "$pageview" ? visit.landingQuery : ""}`,
        distinct_id: visit.distinctId,
        session_id: visit.sessionId,
        session_entry: event.at === first,
        entry: visit.entry,
        ...(event.properties ? { properties: event.properties } : {}),
        ...(event.revenue ? { revenue: event.revenue } : {}),
      })),
    },
  };
}
