import { defineCollection, type SchemaContext } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const fields = {
  /** The `<title>`: what a search result shows. */
  title: z.string(),
  /** The page's `<h1>`. */
  headline: z.string(),
  description: z.string(),
  publishedAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
};

const loader = (section: string) => glob({ base: `./src/content/${section}`, pattern: "**/*.mdx" });

/** One MDX file per article and language: `src/content/<section>/<zh-tw|zh-cn|en>/<slug>.mdx`. */
const blog = defineCollection({ loader: loader("blog"), schema: z.object(fields) });
const growth = defineCollection({
  loader: loader("growth"),
  /** Every guide has a cover, shown on the Growth 101 hub only: `src/assets/growth/<slug>-cover.jpg`, given by a relative path. */
  schema: ({ image }: SchemaContext) => z.object({ ...fields, cover: image() }),
});

export const collections = { blog, growth };
