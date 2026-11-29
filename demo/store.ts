import type { Currency, Geo } from "../ingest/index.js";
import type { DemoIdentity } from "./identity.js";

/** The events every demo store's visitors fire; its goals and funnels are built on them. */
export const DEMO_EVENTS = {
  addToCart: "add_to_cart",
  beginCheckout: "begin_checkout",
  purchase: "purchase",
  signUp: "sign_up",
  newsletter: "newsletter_signup",
} as const;

export type Device = "iphone" | "android" | "mac" | "windows";
export type App = "instagram" | "facebook" | "line" | "wechat" | "tiktok";

/** A deterministic random stream (traffic.ts), so a window generated twice is the same. */
export interface Random {
  (): number;
  int(below: number): number;
  pick<T>(items: readonly T[]): T;
  weighted<T>(items: readonly (readonly [T, number])[]): T;
  chance(p: number): boolean;
}

export interface Day {
  readonly date: string;
  readonly volume: number;
  readonly campaign: string | null;
  readonly boost: Readonly<Record<string, number>>;
}

/** How a visit arrives: the referrer the browser sent, the landing page's query, and the app whose browser it opened in. */
export interface Entry {
  readonly referrer: string;
  readonly query: string;
  readonly landing: string;
  readonly app: App | null;
}

/** The store's pages, drawn the way its visitors reach them. */
export interface Pages {
  product(r: Random): string;
  collection(r: Random): string;
  journal(r: Random): string;
  campaignOf(day: Day, fallback: string): string;
  tagged(params: Record<string, string>): string;
  clickId(r: Random): string;
}

export interface Source {
  readonly weight: number;
  /** How likely a visit from here is to buy, relative to the average. */
  readonly intent: number;
  readonly returning: number;
  readonly entry: (r: Random, day: Day, pages: Pages) => Entry;
  /** The search a visit came from, where it would be known: an ad's keyword in utm_term, or the query a referrer still carries. */
  readonly withTerm?: (entry: Entry, r: Random, term: () => string) => Entry;
}

export interface DemoProduct {
  readonly slug: string;
  readonly category: string;
  readonly price: number;
  readonly weight: number;
  /** What people searched before landing on it. */
  readonly terms: readonly string[];
}

export const COLLECTIONS = ["new-arrivals", "kitchen", "bath", "bedroom", "living", "gifts"] as const;
export const JOURNAL = ["linen-care", "small-apartment-storage", "gift-guide", "morning-tea", "plant-care-101", "cast-iron-seasoning"] as const;
export type Collection = (typeof COLLECTIONS)[number];
export type JournalPost = (typeof JOURNAL)[number];

/** A day's campaign: how much busier it is, its utm_campaign, and which sources it lifts. */
export interface Campaign {
  readonly factor: number;
  readonly name: string;
  readonly boost: Readonly<Record<string, number>>;
}

/**
 * One demo store: who it is in the app, and how its market's visitors behave. Prices are in its
 * currency; times follow its city's day at `utcOffsetHours`.
 */
export interface DemoStore extends DemoIdentity {
  /** Prefixed to every random key, so stores draw independent traffic; zh-TW's is empty, which keeps its stored history's event ids. */
  readonly seed: string;
  readonly publicKey: string;
  readonly hostname: string;
  readonly timezone: string;
  readonly currency: Currency;
  readonly utcOffsetHours: number;
  readonly sessionsPerDay: number;
  readonly orgName: string;
  readonly siteName: string;
  readonly goals: { readonly id: string; readonly name: string; readonly event: string }[];
  readonly pinnedGoals: readonly string[];
  readonly funnels: {
    readonly checkout: { readonly id: string; readonly name: string; readonly browse: string; readonly purchase: string };
    readonly journal: { readonly id: string; readonly name: string; readonly read: string; readonly browse: string; readonly purchase: string };
  };
  readonly products: readonly DemoProduct[];
  readonly brandTerms: readonly string[];
  readonly collectionTerms: Readonly<Record<Collection, readonly string[]>>;
  readonly journalTerms: Readonly<Record<JournalPost, readonly string[]>>;
  readonly sources: Readonly<Record<string, Source>>;
  readonly places: readonly (readonly [Geo, number])[];
  readonly devices: readonly (readonly [Device, number])[];
  readonly inApp: Readonly<Partial<Record<App, (device: Device) => string>>>;
  /** The campaign of a local date, if it has one. */
  readonly campaign: (date: { readonly month: number; readonly day: number; readonly weekday: number; readonly yyyymm: string }) => Campaign | null;
  /** Seasons that scale a day's traffic, applied in order. */
  readonly seasons: (localDay: number, date: { readonly month: number; readonly day: number }) => readonly number[];
  /** Campaigns that make shoppers keener, beyond bringing more of them. */
  readonly keenCampaigns: ReadonlySet<string>;
  readonly discount: (campaign: string | null) => number;
  readonly shipping: (total: number) => number;
  readonly payments: readonly (readonly [string, number])[];
  /** How a visitor signs up, while browsing or at checkout. */
  readonly signUp: (r: Random, at: "browsing" | "checkout") => string;
  readonly orderPrefix: string;
}
