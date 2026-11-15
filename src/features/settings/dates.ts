import { intlLocale, locale } from "../../i18n/index.js";

/** "11/21" or "Nov 21" in the reader's timezone. */
export function monthDay(iso: string): string {
  const date = new Date(iso);
  return locale === "zh-TW" ? `${date.getMonth() + 1}/${date.getDate()}` : date.toLocaleDateString(intlLocale, { month: "short", day: "numeric" });
}

/** "16:52". */
export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString(intlLocale, { hour: "2-digit", minute: "2-digit", hour12: false });
}
