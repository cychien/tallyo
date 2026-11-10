import type { Currency } from "../../ingest/index.js";

/** A site's reporting currencies (the collector's list), with the names people use for them. */
export const CURRENCY_NAMES: Readonly<Record<Currency, string>> = {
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
};

export const CURRENCIES = Object.keys(CURRENCY_NAMES) as Currency[];

/** The timezones offered first, by the city people know them by; any other IANA zone still works. */
const TIMEZONE_CITIES: Readonly<Record<string, string>> = {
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
};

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
  return TIMEZONE_CITIES[timezone] ?? timezone.split("/").pop()!.replaceAll("_", " ");
}

/** The common zones, plus `current` when a site already uses another one. */
export function timezoneOptions(current?: string): readonly TimezoneOption[] {
  const zones = Object.keys(TIMEZONE_CITIES);
  if (current && !zones.includes(current)) zones.push(current);
  return zones.map((value) => ({ value, city: timezoneCity(value), offset: timezoneOffset(value) }));
}
