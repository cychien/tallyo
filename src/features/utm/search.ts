import type { LinkSummary } from "../../../actions/links.js";
import { UTM_FIELDS } from "../../../links/utm.js";

/** What a search can be narrowed by, as typed: `campaign:winter_sale`, `tag:"雙 11"`. */
export const SEARCH_KEYS = [...UTM_FIELDS, "tag"] as const;
export type SearchKey = (typeof SEARCH_KEYS)[number];

export interface SearchToken {
  /** Null for free text, matched anywhere in the link. */
  readonly key: SearchKey | null;
  readonly value: string;
}

function isKey(text: string): text is SearchKey {
  return (SEARCH_KEYS as readonly string[]).includes(text);
}

/** The query as tokens; `key:` with a key it does not know is free text. */
export function parseSearch(query: string): readonly SearchToken[] {
  const tokens: SearchToken[] = [];
  for (const word of splitWords(query)) {
    const colon = word.indexOf(":");
    const key = colon > 0 ? word.slice(0, colon) : "";
    if (isKey(key)) tokens.push({ key, value: unquote(word.slice(colon + 1)) });
    else tokens.push({ key: null, value: unquote(word) });
  }
  return tokens.filter((token) => token.key !== null || token.value !== "");
}

/** Words separated by spaces, a quoted part kept whole: `tag:"雙 11" mia` is two words. */
function splitWords(query: string): string[] {
  const words: string[] = [];
  let current = "";
  let quoted = false;
  for (const char of query) {
    if (char === '"') quoted = !quoted;
    if (/\s/.test(char) && !quoted) {
      if (current) words.push(current);
      current = "";
    } else current += char;
  }
  if (current) words.push(current);
  return words;
}

function unquote(text: string): string {
  return text.replace(/^"|"$/g, "");
}

/** Whether a link passes every token: a keyed one matches that field exactly (any case), free text appears anywhere. */
export function matchesSearch(link: LinkSummary, tokens: readonly SearchToken[]): boolean {
  return tokens.every((token) => {
    const wanted = token.value.toLowerCase();
    if (token.key === "tag") return wanted === "" || link.tags.some((tag) => tag.toLowerCase() === wanted);
    if (token.key !== null) return wanted === "" || (link.utm[token.key] ?? "").toLowerCase() === wanted;
    const haystack = [link.url, link.shortUrl ?? "", link.name ?? "", ...link.tags].join(" ").toLowerCase();
    return haystack.includes(wanted);
  });
}

export type SearchSuggestion =
  | { readonly kind: "key"; readonly key: SearchKey; readonly query: string }
  | { readonly kind: "value"; readonly key: SearchKey; readonly value: string; readonly query: string };

/**
 * What to offer under the search box for the word being typed (the last one): a key's values once
 * it reads `key` or `key:`, else the keys that start with it. Each suggestion carries the whole
 * query it makes, the word replaced.
 */
export function suggestionsFor(query: string, values: { readonly [K in SearchKey]: readonly string[] }): readonly SearchSuggestion[] {
  const start = lastWordStart(query);
  const before = query.slice(0, start);
  const word = query.slice(start);
  const colon = word.indexOf(":");
  if (colon > 0 && isKey(word.slice(0, colon))) {
    const key = word.slice(0, colon) as SearchKey;
    const typed = unquote(word.slice(colon + 1)).toLowerCase();
    return values[key]
      .filter((value) => value.toLowerCase().includes(typed) && value.toLowerCase() !== typed)
      .slice(0, 8)
      .map((value) => ({ kind: "value", key, value, query: `${before}${key}:${quoteIfNeeded(value)} ` }));
  }
  if (isKey(word.toLowerCase())) return suggestionsFor(`${before}${word.toLowerCase()}:`, values);
  if (word.includes(":") || word.includes('"')) return [];
  return SEARCH_KEYS.filter((key) => key.startsWith(word.toLowerCase()) && values[key].length > 0).map((key) => ({ kind: "key", key, query: `${before}${key}:` }));
}

function lastWordStart(query: string): number {
  let quoted = false;
  let start = 0;
  for (let index = 0; index < query.length; index += 1) {
    const char = query[index]!;
    if (char === '"') quoted = !quoted;
    if (/\s/.test(char) && !quoted) start = index + 1;
  }
  return start;
}

function quoteIfNeeded(value: string): string {
  return /\s/.test(value) ? `"${value}"` : value;
}
