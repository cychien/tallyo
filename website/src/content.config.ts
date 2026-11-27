import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/** One MDX file per article and language: `src/content/blog/<zh-tw|en>/<slug>.mdx`. */
const blog = defineCollection({
  loader: glob({ base: "./src/content/blog", pattern: "**/*.mdx" }),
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

export const collections = { blog };
