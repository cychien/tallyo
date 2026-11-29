import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const article = (section: string) => ({
  loader: glob({ base: `./src/content/${section}`, pattern: "**/*.mdx" }),
  schema: z.object({
    /** The `<title>`: what a search result shows. */
    title: z.string(),
    /** The page's `<h1>`. */
    headline: z.string(),
    description: z.string(),
    publishedAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
  }),
});

/** One MDX file per article and language: `src/content/<section>/<zh-tw|zh-cn|en>/<slug>.mdx`. */
const blog = defineCollection(article("blog"));
const growth = defineCollection(article("growth"));

export const collections = { blog, growth };
