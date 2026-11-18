import { defineMessages, isLocale, type Locale, LOCALE_PARAM } from "../../../i18n/index.js";

export { defineMessages, type Locale };

/** The website reads in English at the root and in Traditional Chinese under /zh-tw; the app keeps its own default. */
export const SITE_DEFAULT_LOCALE: Locale = "en";
export const CHINESE_PREFIX = "/zh-tw";

/** The page's language, from its route: `/zh-tw/...` is Traditional Chinese, everything else English. */
export function localeOf(astro: { readonly currentLocale?: string | undefined }): Locale {
  return isLocale(astro.currentLocale) ? astro.currentLocale : SITE_DEFAULT_LOCALE;
}

/** A path on the site in `locale`. */
export function localePath(path: string, locale: Locale): string {
  return locale === SITE_DEFAULT_LOCALE ? path : `${CHINESE_PREFIX}${path}`;
}

/** The same page in another language. */
export function translatedPath(pathname: string, to: Locale): string {
  const bare = pathname.replace(new RegExp(`^${CHINESE_PREFIX}(?=/|$)`), "") || "/";
  return localePath(bare, to);
}

/** A link into the app that says which language the visitor was reading, so the app opens in it. */
export function appLink(url: string, locale: Locale): string {
  const link = new URL(url);
  link.searchParams.set(LOCALE_PARAM, locale);
  return link.toString();
}
