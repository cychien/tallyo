import { type CollectionEntry, getCollection } from "astro:content";

import { LOCALES, type Locale } from "../../../i18n/index.js";
import { articlePath, parseArticleId, type Section, SECTIONS } from "./blog";
import type { Translations } from "./i18n";

export type Article = CollectionEntry<Section> & { readonly section: Section; readonly locale: Locale; readonly slug: string };

/** Every article of every section, newest first. */
export async function allArticles(): Promise<Article[]> {
  const sections = await Promise.all(SECTIONS.map(async (section) => (await getCollection(section)).map((entry) => ({ ...entry, section, ...parseArticleId(entry.id) }))));
  return sections.flat().sort((a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime());
}

export async function articlesIn(section: Section, locale: Locale): Promise<Article[]> {
  return (await allArticles()).filter((article) => article.section === section && article.locale === locale);
}

/** The languages one article is written in, each with its address. */
export function translationsOf(article: Article, articles: readonly Article[]): Translations {
  return Object.fromEntries(
    LOCALES.filter((locale) => articles.some((other) => other.section === article.section && other.slug === article.slug && other.locale === locale)).map((locale) => [locale, articlePath(article.slug, locale, article.section)]),
  );
}

/** Static paths for one section's article pages in one language. */
export async function articlePaths(section: Section, locale: Locale) {
  const articles = await allArticles();
  return articles
    .filter((article) => article.section === section && article.locale === locale)
    .map((article) => ({ params: { slug: article.slug }, props: { article, translations: translationsOf(article, articles) } }));
}
