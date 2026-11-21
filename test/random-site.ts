import type { Channel, ClientStamp, Currency } from "../ingest/index.js";
import type { GoalRecord } from "../analytics/resolve.js";
import type { GoalId } from "../tenancy/index.js";
import type { FxRate, Seed, VisitEvent } from "./analytics-seed.js";

export function prng(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 1103515245 + 12345) % 2 ** 31;
    return state / 2 ** 31;
  };
  return {
    next,
    int: (max: number) => Math.floor(next() * max),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (p: number) => next() < p,
  };
}

export const CHANNELS: readonly { channel: Channel; referrer: string; source: string; medium: string }[] = [
  { channel: "Direct", referrer: "", source: "", medium: "" },
  { channel: "Direct", referrer: "", source: "", medium: "" },
  { channel: "Paid Search", referrer: "google.com", source: "google", medium: "cpc" },
  { channel: "Organic Search", referrer: "google.com.tw", source: "", medium: "" },
  { channel: "Organic Social", referrer: "line.me", source: "", medium: "" },
  { channel: "Paid Social", referrer: "facebook.com", source: "facebook", medium: "paid_social" },
  { channel: "Email", referrer: "", source: "newsletter", medium: "email" },
  { channel: "Referral", referrer: "blog.example.org", source: "", medium: "" },
];
export const GEOS = [
  { country: "TW", region: "TW-TPE", city: "Taipei" },
  { country: "TW", region: "TW-KHH", city: "Kaohsiung" },
  { country: "JP", region: "JP-13", city: "Tokyo" },
  { country: "", region: "", city: "" },
];
export const CLIENTS: readonly ClientStamp[] = [
  { browser: "Chrome", os: "Windows", device: "Desktop" },
  { browser: "Safari", os: "iOS", device: "Mobile" },
  { browser: "Instagram", os: "Android", device: "Mobile" },
  { browser: "Safari", os: "iPadOS", device: "Tablet" },
  { browser: "", os: "", device: "" },
];
export const PAGES = ["/", "/pricing", "/pricing/pro", "/blog/a", "/blog/b", "/checkout"];
export const CAMPAIGNS = ["brand", "generic", "autumn", ""];
export const PLANS = ["pro", "basic", "addon"];
export const CURRENCIES: readonly Currency[] = ["TWD", "TWD", "TWD", "USD", "JPY"];

export const SIGNUP = "goal_signup02" as GoalId;
export const PRICING = "goal_pricing02" as GoalId;
export const PRO = "goal_proplan02" as GoalId;
export const GOALS = new Map<GoalId, GoalRecord>([
  [SIGNUP, { id: SIGNUP, name: "Signup", matcher: { kind: "event", event: "signup", where: [] }, deletedAt: null }],
  [PRICING, { id: PRICING, name: "Pricing", matcher: { kind: "pageview", path: "/pricing*", where: [] }, deletedAt: null }],
  [PRO, { id: PRO, name: "Pro", matcher: { kind: "event", event: "purchase", where: [{ property: "plan", op: "is", values: ["pro"] }] }, deletedAt: null }],
]);
export const FX: FxRate[] = [
  { day: "2026-01-01", currency: "USD", perUsd: 1 },
  { day: "2026-01-01", currency: "TWD", perUsd: 32 },
  { day: "2026-10-10", currency: "TWD", perUsd: 31 },
  { day: "2026-01-01", currency: "JPY", perUsd: 150 },
];

export function generate(seed: Seed, random: ReturnType<typeof prng>): void {
  let order = 0;
  for (let person = 0; person < 70; person++) {
    const devices = random.chance(0.25) ? 2 : 1;
    const user = random.chance(0.4) ? `user-${person}` : undefined;
    const email = random.chance(0.2) ? `em_${person.toString(16).padStart(64, "e")}` : undefined;
    for (let device = 0; device < devices; device++) {
      const anon = `anon-${person}-${device}`;
      const client = random.pick(CLIENTS);
      let identified = false;
      const sessions = 1 + random.int(4);
      for (let s = 0; s < sessions; s++) {
        const day = 1 + random.int(120);
        const start = Date.UTC(2026, 6, 3) + day * 86_400_000 + random.int(86_400_000);
        const source = random.pick(CHANNELS);
        const events: VisitEvent[] = [];
        const count = 1 + random.int(4);
        for (let e = 0; e < count; e++) {
          const roll = random.next();
          const geo = random.chance(0.1) ? random.pick(GEOS) : undefined;
          if (roll < 0.6) events.push({ path: random.pick(PAGES), after: e * 3, geo });
          else if (roll < 0.75) events.push({ name: "signup", after: e * 3, geo, properties: { plan: random.pick(PLANS) } });
          else if (roll < 0.95) {
            order++;
            const orderId = `R${random.chance(0.1) && order > 1 ? order - 1 : order}`;
            events.push({
              name: "purchase",
              after: e * 3,
              geo,
              properties: { plan: random.pick(PLANS) },
              revenue: { orderId, amount: 100 + random.int(5000), currency: random.pick(CURRENCIES) },
              emailKey: email && random.chance(0.5) ? email : undefined,
            });
          } else events.push({ name: "click_cta", after: e * 3, geo, properties: { button: random.pick(["hero", "nav"]), n: random.int(3) } });
        }
        seed.visit({
          who: identified && user ? user : anon,
          anon,
          at: new Date(start).toISOString(),
          channel: source.channel,
          referrer: source.referrer,
          utm: { source: source.source, medium: source.medium, campaign: source.source ? random.pick(CAMPAIGNS) : "" },
          landing: random.pick(PAGES),
          geo: random.pick(GEOS),
          client,
          hostname: random.chance(0.9) ? "shop.example.com" : "blog.example.com",
          events,
        });
        if (user && !identified && random.chance(0.5)) {
          seed.identify(anon, user, new Date(start + 30 * 60_000).toISOString());
          identified = true;
        }
      }
    }
    if (user && random.chance(0.3)) {
      order++;
      const at = Date.UTC(2026, 8, 1) + random.int(60) * 86_400_000;
      seed.serverEvent(user, new Date(at).toISOString(), { name: "purchase", properties: { plan: random.pick(PLANS) }, revenue: { orderId: `S${order}`, amount: 990, currency: "TWD" } });
    }
  }
}

