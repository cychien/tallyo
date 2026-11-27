import { type CollectionEntry, getCollection } from "astro:content";

import type { Locale } from "../../../i18n/index.js";
import { parseArticleId } from "./blog";

export type Article = CollectionEntry<"blog"> & { readonly locale: Locale; readonly slug: string };

/** Every article, newest first. */
export async function allArticles(): Promise<Article[]> {
  const entries = await getCollection("blog");
  return entries
    .map((entry) => ({ ...entry, ...parseArticleId(entry.id) }))
    .sort((a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime());
}

export async function articlesIn(locale: Locale): Promise<Article[]> {
  return (await allArticles()).filter((article) => article.locale === locale);
}

/** Static paths for one language's article pages. */
export async function articlePaths(locale: Locale) {
  return (await articlesIn(locale)).map((article) => ({ params: { slug: article.slug }, props: { article } }));
}
