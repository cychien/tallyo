import type { APIRoute } from "astro";

import { HTML_LANG, LOCALES } from "../../../i18n/index.js";
import { localePath } from "../lib/i18n";

/** Only pages with content, each with its translations; placeholders are noindex until they are written. */
const PAGES = ["/"];

export const GET: APIRoute = ({ site }) => {
  const urls = PAGES.flatMap((path) => {
    const alternates = LOCALES.map((locale) => `    <xhtml:link rel="alternate" hreflang="${HTML_LANG[locale]}" href="${new URL(localePath(path, locale), site)}"/>`).join("\n");
    return LOCALES.map((locale) => `  <url>\n    <loc>${new URL(localePath(path, locale), site)}</loc>\n${alternates}\n  </url>`);
  }).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`, {
    headers: { "Content-Type": "application/xml" },
  });
};
