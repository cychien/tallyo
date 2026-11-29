import { requestLocale } from "../../../i18n/index.js";
import { LOCALE_PREFIXES, SITE_DEFAULT_LOCALE } from "./i18n";

/**
 * The home page in the visitor's language: someone who chose Chinese, or whose browser asks for it,
 * goes to /zh-tw/ or /zh-cn/; everyone else, crawlers included (they send no language), gets the English page.
 * Only the root is negotiated; any other address is served in the language it names.
 */
export function homeRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.pathname !== "/" || request.method !== "GET") return null;
  const locale = requestLocale(request, SITE_DEFAULT_LOCALE);
  if (locale === "en") return null;
  return new Response(null, { status: 302, headers: { location: `${LOCALE_PREFIXES[locale]}/${url.search}`, vary: VARY, "cache-control": "private, no-store" } });
}

/** English pages lived under /en before English became the root; old links land on the same page. */
export function legacyEnglishRedirect(url: URL): Response | null {
  if (!/^\/en(\/|$)/.test(url.pathname)) return null;
  const path = url.pathname.replace(/^\/en/, "") || "/";
  return new Response(null, { status: 301, headers: { location: `${path}${url.search}` } });
}

/** The home page's answer depends on these, so no shared cache may hand one visitor's page to another. */
export const VARY = "Accept-Language, Cookie";
