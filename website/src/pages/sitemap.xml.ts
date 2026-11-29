import type { APIRoute } from "astro";

import { HTML_LANG, LOCALES } from "../../../i18n/index.js";
import { allArticles } from "../lib/articles";
import { articlePath, GROWTH_LOCALES, sectionPath } from "../lib/blog";
import { localePath } from "../lib/i18n";
import { LIVE_PAGE_PATHS } from "../lib/links";

interface SitemapPage {
  /** The page's path in each language it is written in. */
  readonly paths: readonly (readonly [locale: (typeof LOCALES)[number], path: string])[];
  readonly lastModified?: Date;
}

/** Only pages with content, each with its translations; placeholders are noindex until they are written. */
async function sitemapPages(): Promise<SitemapPage[]> {
  const everyLanguage = (path: string) => LOCALES.map((locale) => [locale, localePath(path, locale)] as const);
  const articles = await allArticles();
  const pages = [...new Map(articles.map((article) => [`${article.section}/${article.slug}`, article])).values()];
  return [
    { paths: everyLanguage("/") },
    ...LIVE_PAGE_PATHS.map((path) => ({ paths: everyLanguage(path) })),
    ...(GROWTH_LOCALES.length > 0 ? [{ paths: GROWTH_LOCALES.map((locale) => [locale, sectionPath("growth", locale)] as const) }] : []),
    ...pages.map(({ section, slug }) => {
      const translations = articles.filter((article) => article.section === section && article.slug === slug);
      return {
        paths: translations.map((article) => [article.locale, articlePath(slug, article.locale, section)] as const),
        lastModified: new Date(Math.max(...translations.map((article) => article.data.updatedAt.getTime()))),
      };
    }),
  ];
}

export const GET: APIRoute = async ({ site }) => {
  const urls = (await sitemapPages()).flatMap(({ paths, lastModified }) => {
    const alternates = paths.map(([locale, path]) => `    <xhtml:link rel="alternate" hreflang="${HTML_LANG[locale]}" href="${new URL(path, site)}"/>`).join("\n");
    const lastmod = lastModified ? `\n    <lastmod>${lastModified.toISOString().slice(0, 10)}</lastmod>` : "";
    return paths.map(([, path]) => `  <url>\n    <loc>${new URL(path, site)}</loc>${lastmod}\n${alternates}\n  </url>`);
  }).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`, {
    headers: { "Content-Type": "application/xml" },
  });
};
