import { PAGE_TITLE_MAX } from "./vocabulary.js";

/** A pageview's title as stored: whitespace collapsed, trimmed and cut to PAGE_TITLE_MAX; none when blank. */
export function pageTitleOf(title: string | undefined): string | undefined {
  const clean = title?.replace(/\s+/g, " ").trim().slice(0, PAGE_TITLE_MAX).trim();
  return clean ? clean : undefined;
}
