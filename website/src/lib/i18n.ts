import { defineMessages, isLocale, type Locale, LOCALE_PARAM } from "../../../i18n/index.js";

export { defineMessages, type Locale };

/** The website reads in English at the root, Traditional Chinese under /zh-tw and Simplified under /zh-cn; the app keeps its own default. */
export const SITE_DEFAULT_LOCALE: Locale = "en";
export const LOCALE_PREFIXES: Readonly<Record<Exclude<Locale, "en">, string>> = { "zh-TW": "/zh-tw", "zh-CN": "/zh-cn" };
const PREFIXED = new RegExp(`^(${Object.values(LOCALE_PREFIXES).join("|")})(?=/|$)`);

/** The page's language, from its route: `/zh-tw/...` and `/zh-cn/...` are Chinese, everything else English. */
export function localeOf(astro: { readonly currentLocale?: string | undefined }): Locale {
  return isLocale(astro.currentLocale) ? astro.currentLocale : SITE_DEFAULT_LOCALE;
}

/** A path on the site in `locale`. */
export function localePath(path: string, locale: Locale): string {
  return locale === "en" ? path : `${LOCALE_PREFIXES[locale]}${path}`;
}

/** The same page in another language. */
export function translatedPath(pathname: string, to: Locale): string {
  const bare = pathname.replace(PREFIXED, "") || "/";
  return localePath(bare, to);
}

/** A link into the app that says which language the visitor was reading, so the app opens in it. */
export function appLink(url: string, locale: Locale): string {
  const link = new URL(url);
  link.searchParams.set(LOCALE_PARAM, locale);
  return link.toString();
}
