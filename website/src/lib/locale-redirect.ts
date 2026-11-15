import { DEFAULT_LOCALE, requestLocale } from "../../../i18n/index.js";

/**
 * The home page in the visitor's language: someone who chose English, or whose browser asks for it,
 * goes to /en/; everyone else, crawlers included (they send no language), gets the Chinese page.
 * Only the root is negotiated; any other address is served in the language it names.
 */
export function homeRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.pathname !== "/" || request.method !== "GET") return null;
  const locale = requestLocale(request);
  if (locale === DEFAULT_LOCALE) return null;
  return new Response(null, { status: 302, headers: { location: `/en/${url.search}`, vary: VARY, "cache-control": "private, no-store" } });
}

/** The home page's answer depends on these, so no shared cache may hand one visitor's page to another. */
export const VARY = "Accept-Language, Cookie";
