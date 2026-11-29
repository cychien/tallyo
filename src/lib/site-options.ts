import type { Currency } from "../../ingest/index.js";
import type { Locale } from "../../i18n/index.js";
import { locale } from "../i18n/index.js";

/** A site's reporting currencies (the collector's list), with the names people use for them. */
const CURRENCY_NAMES_BY_LOCALE: Readonly<Record<Locale, Readonly<Record<Currency, string>>>> = {
  "zh-TW": {
    TWD: "新台幣",
    USD: "美元",
    JPY: "日圓",
    HKD: "港幣",
    CNY: "人民幣",
    SGD: "新加坡幣",
    MYR: "馬來西亞令吉",
    KRW: "韓元",
    EUR: "歐元",
    GBP: "英鎊",
    AUD: "澳幣",
    CAD: "加幣",
    THB: "泰銖",
  },
  "zh-CN": {
    TWD: "新台币",
    USD: "美元",
    JPY: "日元",
    HKD: "港币",
    CNY: "人民币",
    SGD: "新加坡元",
    MYR: "马来西亚林吉特",
    KRW: "韩元",
    EUR: "欧元",
    GBP: "英镑",
    AUD: "澳元",
    CAD: "加元",
    THB: "泰铢",
  },
  en: {
    TWD: "NT dollar",
    USD: "US dollar",
    JPY: "Yen",
    HKD: "HK dollar",
    CNY: "Yuan",
    SGD: "SG dollar",
    MYR: "Ringgit",
    KRW: "Korean won",
    EUR: "Euro",
    GBP: "Pound",
    AUD: "AU dollar",
    CAD: "CA dollar",
    THB: "Thai baht",
  },
};

export const CURRENCY_NAMES: Readonly<Record<Currency, string>> = CURRENCY_NAMES_BY_LOCALE[locale];

export const CURRENCIES = Object.keys(CURRENCY_NAMES) as Currency[];

/** The timezones offered first; any other IANA zone still works. */
const ZONES = [
  "Asia/Taipei",
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Singapore",
  "Asia/Kuala_Lumpur",
  "Asia/Bangkok",
  "Asia/Ho_Chi_Minh",
  "Asia/Jakarta",
  "Asia/Manila",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "America/Toronto",
  "UTC",
] as const;

/** The zones by the city people know them by; in English, the zone's own city. */
const ZONE_CITIES: Readonly<Record<"zh-TW" | "zh-CN", Readonly<Record<(typeof ZONES)[number], string>>>> = {
  "zh-TW": {
    "Asia/Taipei": "台北",
    "Asia/Hong_Kong": "香港",
    "Asia/Shanghai": "上海",
    "Asia/Tokyo": "東京",
    "Asia/Seoul": "首爾",
    "Asia/Singapore": "新加坡",
    "Asia/Kuala_Lumpur": "吉隆坡",
    "Asia/Bangkok": "曼谷",
    "Asia/Ho_Chi_Minh": "胡志明市",
    "Asia/Jakarta": "雅加達",
    "Asia/Manila": "馬尼拉",
    "Australia/Sydney": "雪梨",
    "Europe/London": "倫敦",
    "Europe/Paris": "巴黎",
    "Europe/Berlin": "柏林",
    "America/New_York": "紐約",
    "America/Chicago": "芝加哥",
    "America/Los_Angeles": "洛杉磯",
    "America/Toronto": "多倫多",
    UTC: "UTC",
  },
  "zh-CN": {
    "Asia/Taipei": "台北",
    "Asia/Hong_Kong": "香港",
    "Asia/Shanghai": "北京",
    "Asia/Tokyo": "东京",
    "Asia/Seoul": "首尔",
    "Asia/Singapore": "新加坡",
    "Asia/Kuala_Lumpur": "吉隆坡",
    "Asia/Bangkok": "曼谷",
    "Asia/Ho_Chi_Minh": "胡志明市",
    "Asia/Jakarta": "雅加达",
    "Asia/Manila": "马尼拉",
    "Australia/Sydney": "悉尼",
    "Europe/London": "伦敦",
    "Europe/Paris": "巴黎",
    "Europe/Berlin": "柏林",
    "America/New_York": "纽约",
    "America/Chicago": "芝加哥",
    "America/Los_Angeles": "洛杉矶",
    "America/Toronto": "多伦多",
    UTC: "UTC",
  },
};

/** The currency a zone's businesses most likely report in, for a new site's default. */
const ZONE_CURRENCIES: Readonly<Record<string, Currency>> = {
  "Asia/Taipei": "TWD",
  "Asia/Hong_Kong": "HKD",
  "Asia/Macau": "HKD",
  "Asia/Shanghai": "CNY",
  "Asia/Urumqi": "CNY",
  "Asia/Tokyo": "JPY",
  "Asia/Seoul": "KRW",
  "Asia/Singapore": "SGD",
  "Asia/Kuala_Lumpur": "MYR",
  "Asia/Bangkok": "THB",
  "Europe/London": "GBP",
};

const DEFAULT_CURRENCY: Readonly<Record<Locale, Currency>> = { "zh-TW": "TWD", "zh-CN": "CNY", en: "USD" };

export interface TimezoneOption {
  readonly value: string;
  readonly city: string;
  /** "GMT+8", now: it moves with daylight saving time. */
  readonly offset: string;
}

export function timezoneOffset(timezone: string, at = new Date()): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "shortOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName");
  return part?.value ?? timezone;
}

export function timezoneCity(timezone: string): string {
  const city = locale === "en" ? undefined : ZONE_CITIES[locale][timezone as (typeof ZONES)[number]];
  return city ?? timezone.split("/").pop()!.replaceAll("_", " ");
}

/** The common zones, plus `current` when a site already uses another one. */
export function timezoneOptions(current?: string): readonly TimezoneOption[] {
  const zones: string[] = [...ZONES];
  if (current && !zones.includes(current)) zones.push(current);
  return zones.map((value) => ({ value, city: timezoneCity(value), offset: timezoneOffset(value) }));
}

/** The browser's own zone, so a new site's day starts where its owner is. */
export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || { "zh-TW": "Asia/Taipei", "zh-CN": "Asia/Shanghai", en: "UTC" }[locale];
}

const CANADA = /^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/;
const EURO_ZONES = new Set(["Europe/Paris", "Europe/Berlin", "Europe/Madrid", "Europe/Rome", "Europe/Amsterdam", "Europe/Brussels", "Europe/Vienna", "Europe/Dublin", "Europe/Lisbon", "Europe/Helsinki", "Europe/Athens", "Europe/Luxembourg", "Europe/Bratislava", "Europe/Ljubljana", "Europe/Tallinn", "Europe/Riga", "Europe/Vilnius", "Europe/Zagreb", "Europe/Malta", "Asia/Nicosia"]);

/** A new site's currency: its zone's, else the one the app's language suggests. */
export function defaultCurrency(timezone: string): Currency {
  const known = ZONE_CURRENCIES[timezone];
  if (known) return known;
  if (CANADA.test(timezone)) return "CAD";
  if (timezone.startsWith("America/")) return "USD";
  if (timezone.startsWith("Australia/")) return "AUD";
  if (EURO_ZONES.has(timezone)) return "EUR";
  return DEFAULT_CURRENCY[locale];
}
