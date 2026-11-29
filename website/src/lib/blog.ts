import { LOCALES, type Locale } from "../../../i18n/index.js";
import { localePath } from "./i18n";

/** The site's article collections: the blog's posts and Growth 101's tutorials, each at `<section path><slug>/`. */
export const SECTIONS = ["blog", "growth"] as const;
export type Section = (typeof SECTIONS)[number];

/** With the trailing slash the static host serves each page at, so links and the sitemap never redirect. */
export const SECTION_PATHS: Readonly<Record<Section, string>> = { blog: "/blog/", growth: "/growth/" };
export const BLOG_PATH = SECTION_PATHS.blog;
export const GROWTH_PATH = SECTION_PATHS.growth;

/** Each language's folder under `src/content/<section>`, named like its URL prefix. */
export const BLOG_FOLDERS: Readonly<Record<Locale, string>> = { "zh-TW": "zh-tw", "zh-CN": "zh-cn", en: "en" };

/** An entry's id is `<folder>/<slug>`. */
export function parseArticleId(id: string): { readonly locale: Locale; readonly slug: string } {
  const [folder, ...rest] = id.split("/");
  const locale = LOCALES.find((candidate) => BLOG_FOLDERS[candidate] === folder);
  if (!locale || rest.length !== 1) throw new Error(`Article ${id} is not at <${Object.values(BLOG_FOLDERS).join("|")}>/<slug>.mdx`);
  return { locale, slug: rest[0]! };
}

export function sectionPath(section: Section, locale: Locale): string {
  return localePath(SECTION_PATHS[section], locale);
}

/** An article's own share image, rendered by `scripts/og-images.ts` into `public/og/`. */
export function ogImagePath(section: Section, slug: string, locale: Locale): string {
  return `/og/${section}/${BLOG_FOLDERS[locale]}/${slug}.jpg`;
}

export function articlePath(slug: string, locale: Locale, section: Section = "blog"): string {
  return localePath(`${SECTION_PATHS[section]}${slug}/`, locale);
}

const GROWTH_FILES = Object.keys(import.meta.glob("../content/growth/*/*.mdx"));

/** The languages Growth 101 is written in: only these have its hub, its menu link and its sitemap entry. */
export const GROWTH_LOCALES: readonly Locale[] = LOCALES.filter((locale) => GROWTH_FILES.some((file) => file.startsWith(`../content/growth/${BLOG_FOLDERS[locale]}/`)));

/** A Growth 101 guide's address in `locale`, when it is written in that language. */
export function growthGuidePath(slug: string, locale: Locale): string | undefined {
  return GROWTH_FILES.includes(`../content/growth/${BLOG_FOLDERS[locale]}/${slug}.mdx`) ? articlePath(slug, locale, "growth") : undefined;
}

/** Chinese reads about 400 characters a minute; English about 230 words. */
export function readingMinutes(body: string, locale: Locale): number {
  const prose = body
    .replace(/^import .*$/gm, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#>*|`_[\]()-]/g, " ");
  const units = locale !== "en" ? (prose.match(/[\p{Script=Han}]/gu)?.length ?? 0) + (prose.match(/[A-Za-z0-9]+/g)?.length ?? 0) / 2 : (prose.match(/\S+/g)?.length ?? 0);
  return Math.max(1, Math.round(units / (locale !== "en" ? 400 : 230)));
}
