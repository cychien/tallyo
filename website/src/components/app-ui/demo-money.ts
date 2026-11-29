import type { Locale } from "../../lib/i18n";

/** The demo store sells in NT$; the other languages show its numbers scaled to a local currency, so every card still adds up. */
const RATE: Readonly<Record<Locale, number>> = { "zh-TW": 1, "zh-CN": 8 / 35, en: 1 / 35 };
const SYMBOL: Readonly<Record<Locale, string>> = { "zh-TW": "NT$", "zh-CN": "¥", en: "$" };

function scaled(ntd: number, locale: Locale, grouping: boolean): string {
  const value = ntd * RATE[locale];
  return value.toLocaleString("en-US", { useGrouping: grouping, maximumFractionDigits: locale === "zh-TW" || value >= 100 ? 0 : 2 });
}

/** A raw event property value, as the app prints one: 1260, 288, 36. */
export function demoAmount(ntd: number, locale: Locale): string {
  return scaled(ntd, locale, false);
}

export function demoMoney(ntd: number, locale: Locale): string {
  return `${SYMBOL[locale]}${scaled(ntd, locale, true)}`;
}

/** A chart axis label: NT$14 萬, ¥3.2 万, $4K. */
export function demoMoneyAxis(ntd: number, locale: Locale): string {
  const value = ntd * RATE[locale];
  if (value === 0) return `${SYMBOL[locale]}0`;
  if (locale === "en") return `${SYMBOL[locale]}${(value / 1_000).toLocaleString("en-US", { maximumFractionDigits: 1 })}K`;
  return `${SYMBOL[locale]}${(value / 10_000).toLocaleString("en-US", { maximumFractionDigits: 1 })} ${locale === "zh-TW" ? "萬" : "万"}`;
}
