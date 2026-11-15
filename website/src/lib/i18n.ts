import { DEFAULT_LOCALE, defineMessages, isLocale, type Locale, LOCALE_PARAM } from "../../../i18n/index.js";

export { defineMessages, type Locale };

/** The page's language, from its route: `/en/...` is English, everything else Traditional Chinese. */
export function localeOf(astro: { readonly currentLocale?: string | undefined }): Locale {
  return isLocale(astro.currentLocale) ? astro.currentLocale : DEFAULT_LOCALE;
}

/** A path on the site in `locale`: Chinese pages sit at the root, English ones under /en. */
export function localePath(path: string, locale: Locale): string {
  return locale === DEFAULT_LOCALE ? path : `/en${path}`;
}

/** The same page in another language. */
export function translatedPath(pathname: string, to: Locale): string {
  const bare = pathname.replace(/^\/en(?=\/|$)/, "") || "/";
  return localePath(bare, to);
}

/** A link into the app that says which language the visitor was reading, so the app opens in it. */
export function appLink(url: string, locale: Locale): string {
  const link = new URL(url);
  link.searchParams.set(LOCALE_PARAM, locale);
  return link.toString();
}
