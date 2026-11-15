import { cookieLocale, isLocale, type Locale, LOCALE_COOKIE, LOCALE_PARAM, negotiateLocale } from "./index.js";

const ONE_YEAR = 60 * 60 * 24 * 365;

/** On gettallyo.com and its subdomains the cookie is the parent domain's, so the website and the app share it. */
function cookieDomain(hostname: string): string | undefined {
  return hostname === "gettallyo.com" || hostname.endsWith(".gettallyo.com") ? "gettallyo.com" : undefined;
}

export function rememberLocale(locale: Locale): void {
  const domain = cookieDomain(location.hostname);
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${ONE_YEAR}; SameSite=Lax${domain ? `; Domain=${domain}` : ""}${location.protocol === "https:" ? "; Secure" : ""}`;
}

export function rememberedLocale(): Locale | undefined {
  return cookieLocale(document.cookie);
}

/** A link's `?lang=`, then the person's choice, then the browser's languages. */
export function browserLocale(): Locale {
  const fromLink = new URLSearchParams(location.search).get(LOCALE_PARAM);
  if (isLocale(fromLink)) return fromLink;
  return rememberedLocale() ?? negotiateLocale(navigator.languages ?? [navigator.language]);
}
