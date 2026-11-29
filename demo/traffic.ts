import type { BrowserPayload, Currency, EdgeSiteConfig, Geo } from "../ingest/index.js";
import type { Locale } from "../i18n/index.js";
import { COLLECTIONS, type Day, DEMO_EVENTS, type DemoProduct, type DemoStore, type Device, type Entry, JOURNAL, type Pages, type Random } from "./store.js";
import { EN_STORE } from "./stores/en.js";
import { BROWSERS } from "./stores/browsers.js";
import { ZH_CN_STORE } from "./stores/zh-cn.js";
import { ZH_TW_STORE } from "./stores/zh-tw.js";

export { DEMO_EVENTS, type DemoStore };

/**
 * The demo stores' visitors, as the browser script would send them. Pure and deterministic: every
 * visit, id and amount is derived from a hash of the store's seed and the minute it starts in, so
 * any window can be generated again with the same event ids, and writing it twice stores it once.
 *
 * Traffic follows the store's city's day, a week's rhythm, slow growth, and its market's calendar of
 * campaigns; visitors return, carts get abandoned, and a source's intent shapes how often its visits buy.
 */

export const DEMO_STORES: Readonly<Record<Locale, DemoStore>> = { "zh-TW": ZH_TW_STORE, "zh-CN": ZH_CN_STORE, en: EN_STORE };

export function demoEdgeConfig(store: DemoStore): EdgeSiteConfig {
  return { v: 1, chId: store.chId, currency: store.currency, collecting: true, excludedIps: [], excludedHostnames: [], unwantedReferrers: [], ingestSecretHashes: [] };
}

/** One request the script would have made: a payload, when it arrived, and the edge's view of its sender. */
export interface DemoRequest {
  readonly payload: BrowserPayload;
  readonly receivedAt: Date;
  readonly geo: Geo;
  readonly userAgent: string;
}

/** Visits last at most this long, so a window needs the visits that started this much before it. */
export const MAX_VISIT_MS = 45 * 60_000;

/** The requests carrying every event of `store` whose time is in `(from, to]`. */
export function demoRequests(store: DemoStore, from: Date, to: Date): DemoRequest[] {
  const traffic = trafficOf(store);
  const start = from.getTime();
  const end = to.getTime();
  const requests: DemoRequest[] = [];
  for (let minute = Math.floor((start - MAX_VISIT_MS) / MINUTE); minute <= Math.floor(end / MINUTE); minute++) {
    const count = traffic.visitsIn(minute);
    for (let index = 0; index < count; index++) {
      const visit = traffic.visitAt(minute, index);
      const events = visit.events.filter((event) => event.at > start && event.at <= end);
      for (let first = 0; first < events.length; first += MAX_EVENTS_PER_REQUEST) {
        requests.push(traffic.requestOf(visit, events.slice(first, first + MAX_EVENTS_PER_REQUEST)));
      }
    }
  }
  return requests;
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const MAX_EVENTS_PER_REQUEST = 20;
const GROWTH_ANCHOR_DAY = Date.UTC(2026, 10, 1) / DAY;
/** Currencies without a minor unit in use, whose amounts are whole. */
const WHOLE_UNIT_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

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

// --- the shape of a day ------------------------------------------------------------------

/** Share of a day's sessions in each local hour, peaking after dinner. */
const HOURLY = [0.55, 0.35, 0.22, 0.15, 0.12, 0.14, 0.25, 0.5, 0.75, 0.9, 0.95, 1, 1.15, 1.05, 0.95, 0.95, 0.95, 1, 1.05, 1.2, 1.45, 1.6, 1.5, 1.05];
const HOURLY_MEAN = HOURLY.reduce((sum, value) => sum + value, 0) / 24;
/** Sunday first. */
const WEEKDAY = [1.06, 1, 1, 0.98, 1.02, 0.95, 0.88];

interface Visitor {
  readonly key: string;
  readonly geo: Geo;
  readonly device: Device;
  readonly loyal: boolean;
}

interface Head {
  readonly source: string;
  readonly visitorKey: string;
}

interface VisitEvent {
  readonly at: number;
  readonly name: string;
  readonly path: string;
  readonly properties?: Readonly<Record<string, string | number | boolean>>;
  readonly revenue?: { readonly order_id: string; readonly amount: number; readonly currency: Currency };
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

interface Traffic {
  visitsIn(minute: number): number;
  visitAt(minute: number, index: number): Visit;
  requestOf(visit: Visit, events: readonly VisitEvent[]): DemoRequest;
}

const traffics = new Map<DemoStore, Traffic>();

function trafficOf(store: DemoStore): Traffic {
  let traffic = traffics.get(store);
  if (!traffic) {
    traffic = storeTraffic(store);
    traffics.set(store, traffic);
  }
  return traffic;
}

/** One store's generator: its days and visits memoized, every random key prefixed with its seed. */
function storeTraffic(store: DemoStore): Traffic {
  const seeded = (key: string) => random(`${store.seed}${key}`);
  const offsetMs = store.utcOffsetHours * 3_600_000;
  const products = store.products;
  const sourceKeys = Object.keys(store.sources);

  const productPath = (product: DemoProduct) => `/products/${product.slug}`;
  const anyProduct = (r: Random) => r.weighted(products.map((product) => [product, product.weight] as const));
  const pages: Pages = {
    product: (r) => productPath(anyProduct(r)),
    collection: (r) => `/collections/${r.weighted(COLLECTIONS.map((name, i) => [name, i === 0 ? 3 : 2] as const))}`,
    journal: (r) => `/journal/${r.pick(JOURNAL)}`,
    campaignOf: (day, fallback) => day.campaign ?? fallback,
    tagged: (params) => `?${new URLSearchParams(params).toString()}`,
    clickId: (r) => Array.from({ length: 22 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"[r.int(64)]).join(""),
  };
  const INFO_PAGES = ["/pages/about", "/pages/faq", "/pages/shipping"] as const;

  const days = new Map<number, Day>();
  function dayOf(localDay: number): Day {
    let day = days.get(localDay);
    if (day) return day;
    const date = new Date(localDay * DAY);
    const iso = date.toISOString().slice(0, 10);
    const month = date.getUTCMonth() + 1;
    const dayOfMonth = date.getUTCDate();
    const r = seeded(`day:${localDay}`);
    let volume = WEEKDAY[date.getUTCDay()]! * (1 + 0.45 * Math.tanh((localDay - GROWTH_ANCHOR_DAY) / 420)) * (0.92 + 0.16 * r());
    const campaign = store.campaign({ month, day: dayOfMonth, weekday: date.getUTCDay(), yyyymm: iso.slice(0, 7).replace("-", "") });
    if (campaign) volume *= campaign.factor;
    for (const season of store.seasons(localDay, { month, day: dayOfMonth })) volume *= season;
    day = { date: iso, volume, campaign: campaign?.name ?? null, boost: campaign?.boost ?? {} };
    if (days.size > 4_000) days.clear();
    days.set(localDay, day);
    return day;
  }

  const localDayOf = (minute: number) => Math.floor((minute * MINUTE + offsetMs) / DAY);

  function visitsIn(minute: number): number {
    const local = minute * MINUTE + offsetMs;
    const hours = (local % DAY) / 3_600_000;
    const hour = Math.floor(hours);
    const blend = hours - hour;
    const shape = (HOURLY[hour]! * (1 - blend) + HOURLY[(hour + 1) % 24]! * blend) / HOURLY_MEAN;
    const lambda = (store.sessionsPerDay / 1440) * shape * dayOf(localDayOf(minute)).volume;
    const r = seeded(`n:${minute}`);
    const limit = Math.exp(-lambda);
    let count = 0;
    for (let product = r(); product > limit; product *= r()) count++;
    return count;
  }

  function searchTermFor(r: Random, landing: string): string {
    const [, section = "", slug = ""] = landing.split("/");
    const terms =
      section === "products" ? products.find((product) => product.slug === slug)?.terms
      : section === "collections" ? store.collectionTerms[slug as keyof DemoStore["collectionTerms"]]
      : section === "journal" ? store.journalTerms[slug as keyof DemoStore["journalTerms"]]
      : undefined;
    return r.pick(terms ?? store.brandTerms);
  }

  function visitorOf(key: string): Visitor {
    const r = seeded(`who:${key}`);
    return { key, geo: r.weighted(store.places), device: r.weighted<Device>(store.devices), loyal: r.chance(0.2) };
  }

  /** A visit's source and visitor, cheap to compute on its own, since a returning visit asks for an earlier one's. */
  function headAt(minute: number, index: number, depth = 0): Head {
    const r = seeded(`v:${minute}:${index}`);
    const day = dayOf(localDayOf(minute));
    const source = r.weighted(sourceKeys.map((key) => [key, store.sources[key]!.weight * (day.boost[key] ?? 1)] as const));
    const fresh = `${minute}.${index}`;
    if (depth >= 6 || !r.chance(store.sources[source]!.returning)) return { source, visitorKey: fresh };
    const back = Math.min(90, Math.ceil(-Math.log(1 - r()) * 12));
    for (let attempt = 0; attempt < 4; attempt++) {
      const earlier = minute - back * 1440 + Math.round((r() - 0.5) * 720) - attempt * 37;
      const count = visitsIn(earlier);
      if (count > 0) return { source, visitorKey: headAt(earlier, r.int(count), depth + 1).visitorKey };
    }
    return { source, visitorKey: fresh };
  }

  const visits = new Map<string, Visit>();
  function visitAt(minute: number, index: number): Visit {
    const key = `${minute}:${index}`;
    const cached = visits.get(key);
    if (cached) return cached;
    const head = headAt(minute, index);
    const visitor = visitorOf(head.visitorKey);
    const day = dayOf(localDayOf(minute));
    const source = store.sources[head.source]!;
    const r = seeded(`plan:${key}`);
    const drawn = source.entry(r, day, pages);
    const termRandom = seeded(`term:${key}`);
    const entry: Entry = source.withTerm ? source.withTerm(drawn, termRandom, () => searchTermFor(termRandom, drawn.landing)) : drawn;
    const start = minute * MINUTE + r.int(MINUTE);
    const returning = head.visitorKey !== `${minute}.${index}`;
    const intent = source.intent * (returning ? 1.6 : 1) * (visitor.loyal ? 1.4 : 1) * (day.campaign !== null && store.keenCampaigns.has(day.campaign) ? 1.5 : 1);
    const events = planVisit(r, start, entry.landing, intent, key, day);
    const inApp = entry.app ? store.inApp[entry.app] : undefined;
    const visit: Visit = {
      key,
      visitor,
      userAgent: inApp ? inApp(visitor.device) : BROWSERS[visitor.device],
      sessionId: uuidv7(start, `${store.seed}session:${key}`),
      distinctId: uuidv7(Number(head.visitorKey.split(".")[0]) * MINUTE, `${store.seed}visitor:${head.visitorKey}`),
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
    const cart: DemoProduct[] = [];
    let wantsToBuy = false;
    let browsing = r.chance(0.58) ? 1 + Math.min(14, Math.floor(-Math.log(1 - r()) * 2.6)) : 0;
    while (browsing-- > 0) {
      advance(35_000);
      const product = products.find((candidate) => path === productPath(candidate));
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
      act(DEMO_EVENTS.signUp, "/account/register", { method: store.signUp(r, "browsing") });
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
      act(DEMO_EVENTS.signUp, "/account/register", { method: store.signUp(r, "checkout") });
      view("/checkout");
    }
    advance(60_000);
    if (!r.chance(0.64)) return events;
    view("/checkout/payment");
    advance(45_000);
    const minor = WHOLE_UNIT_CURRENCIES.has(store.currency) ? 1 : 100;
    const amount = (Math.round(total * store.discount(day.campaign) * minor) + Math.round(store.shipping(total) * minor)) / minor;
    const orderId = `${store.orderPrefix}${day.date.replace(/-/g, "").slice(2)}${hash32(`${store.seed}order:${key}`).toString(36).toUpperCase().padStart(7, "0").slice(0, 7)}`;
    act(DEMO_EVENTS.purchase, "/checkout/payment", { items: cart.length, payment: r.weighted(store.payments) }, { order_id: orderId, amount, currency: store.currency });
    view("/checkout/complete");
    return events;
  }

  function nextPage(r: Random, from: string): string {
    if (from === "/" || from.startsWith("/pages/")) return r.weighted([[pages.collection(r), 45], [pages.product(r), 40], [pages.journal(r), 8], [r.pick(INFO_PAGES), 7]]);
    if (from.startsWith("/collections/")) return r.chance(0.85) ? pages.product(r) : pages.collection(r);
    if (from.startsWith("/journal/")) return r.chance(0.7) ? pages.product(r) : r.chance(0.5) ? pages.journal(r) : "/";
    return r.weighted([[pages.product(r), 55], [pages.collection(r), 20], ["/", 12], [r.pick(INFO_PAGES), 8], [pages.journal(r), 5]]);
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
        site: store.publicKey,
        now: receivedAt,
        events: events.map((event) => ({
          id: uuidv7(event.at, `${store.seed}event:${visit.key}:${visit.events.indexOf(event)}`),
          ts: event.at,
          name: event.name,
          url: `https://${store.hostname}${event.path}${event.at === first && event.name === "$pageview" ? visit.landingQuery : ""}`,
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

  return { visitsIn, visitAt, requestOf };
}
