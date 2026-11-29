import { LOCALES, type Locale } from "../../../i18n/index.js";
import { localePath } from "./i18n";

/** With the trailing slash the static host serves each page at, so links and the sitemap never redirect. */
export const BLOG_PATH = "/blog/";

/** Each language's folder under `src/content/blog`, named like its URL prefix. */
export const BLOG_FOLDERS: Readonly<Record<Locale, string>> = { "zh-TW": "zh-tw", "zh-CN": "zh-cn", en: "en" };

/** An entry's id is `<folder>/<slug>`. */
export function parseArticleId(id: string): { readonly locale: Locale; readonly slug: string } {
  const [folder, ...rest] = id.split("/");
  const locale = LOCALES.find((candidate) => BLOG_FOLDERS[candidate] === folder);
  if (!locale || rest.length !== 1) throw new Error(`Article ${id} is not at <${Object.values(BLOG_FOLDERS).join("|")}>/<slug>.mdx`);
  return { locale, slug: rest[0]! };
}

export function articlePath(slug: string, locale: Locale): string {
  return localePath(`${BLOG_PATH}${slug}/`, locale);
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
